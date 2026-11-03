import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { ReportsQuerySchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { buildCsv, periodRange } from '../lib/utils.js'
import { paymentBreakdown } from '../services/payments.js'

export const reportsRoutes = new Hono<AppContext>()
reportsRoutes.use('*', requireAuth)

// ── GET /reports/dashboard ────────────────────────────────────────────────
reportsRoutes.get('/dashboard', async (c) => {
  const db = c.get('db')
  const now = new Date()
  // Cameroun = WAT = UTC+1 : on utilise le décalage pour avoir minuit heure locale
  const todayWAT = new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10)
  const todayStart = `${todayWAT}T00:00:00+01:00`
  const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString()
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString()
  const expiringCutoff = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)

  const [salesToday, salesWeek, salesMonth, products, lots, ordersCount, recentSales] = await Promise.all([
    db`SELECT total, payment_method FROM sales WHERE created_at >= ${todayStart} AND flagged = false`,
    db`SELECT total FROM sales WHERE created_at >= ${weekAgo} AND flagged = false`,
    db`SELECT total FROM sales WHERE created_at >= ${monthAgo} AND flagged = false`,
    db`SELECT stock_quantity, low_stock_threshold FROM products WHERE active = true`,
    db`SELECT id, expiry_date FROM meat_lots WHERE status = 'active' AND expiry_date IS NOT NULL`,
    db`SELECT COUNT(*) AS cnt FROM customer_orders WHERE status IN ('pending', 'confirmed', 'ready')`,
    db`
      SELECT s.id, s.total, s.payment_method, s.created_at, c.full_name AS customer_name
      FROM sales s
      LEFT JOIN customers c ON c.id = s.customer_id
      ORDER BY s.created_at DESC
      LIMIT 10
    `,
  ])

  const todayRevenue = salesToday.reduce((s: number, v: any) => s + Number(v.total), 0)
  const weekRevenue = salesWeek.reduce((s: number, v: any) => s + Number(v.total), 0)
  const monthRevenue = salesMonth.reduce((s: number, v: any) => s + Number(v.total), 0)

  const byPayment: Record<string, number> = {}
  for (const s of salesToday) byPayment[(s as any).payment_method] = (byPayment[(s as any).payment_method] ?? 0) + Number((s as any).total)

  const lowStock = products.filter((p: any) => Number(p.stock_quantity) <= Number(p.low_stock_threshold)).length
  const expiringLots = lots.filter((l: any) => l.expiry_date <= expiringCutoff).length

  return c.json({
    revenue_today: todayRevenue,
    revenue_week: weekRevenue,
    revenue_month: monthRevenue,
    transactions_today: salesToday.length,
    low_stock_count: lowStock,
    expiring_lots_count: expiringLots,
    pending_orders_count: Number((ordersCount[0] as any)?.cnt ?? 0),
    revenue_by_payment: byPayment,
    recent_sales: recentSales.map((s: any) => ({
      id: s.id,
      total: s.total,
      payment_method: s.payment_method,
      created_at: s.created_at,
      customer_name: s.customer_name ?? null,
    })),
  })
})

// ── GET /reports/sales-payment-breakdown ──────────────────────────────────
// Décomposition réelle des encaissements par mode de paiement et par source
// depuis sale_payments (pour correctement décomposer les paiements 'mixte')
reportsRoutes.get('/sales-payment-breakdown', async (c) => {
  const db = c.get('db')
  const fromRaw = c.req.query('from')
  const toRaw   = c.req.query('to')

  const filters = [db`s.flagged = false`]
  if (fromRaw) filters.push(db`s.created_at >= ${fromRaw}`)
  if (toRaw)   filters.push(db`s.created_at <= ${toRaw}`)
  const where = db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`

  const rows = await paymentBreakdown(db, where)
  return c.json(rows)
})

// ── GET /reports/z-report ─────────────────────────────────────────────────
// Rapport de clôture de caisse en une seule requête agrégée (rapide)
reportsRoutes.get('/z-report', async (c) => {
  const db = c.get('db')
  const fromRaw = c.req.query('from')
  const toRaw   = c.req.query('to')

  const filters = [db`s.flagged = false`]
  if (fromRaw) filters.push(db`s.created_at >= ${fromRaw}`)
  if (toRaw)   filters.push(db`s.created_at <= ${toRaw}`)
  const where = db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`

  // Totaux par source
  const [totals, byMethod] = await Promise.all([
    db`
      SELECT source, COUNT(*)::int AS cnt, SUM(total)::numeric AS total
      FROM sales s
      ${where}
      GROUP BY source
    `,
    paymentBreakdown(db, where),
  ])

  // Grand total
  const grandTotal = totals.reduce((s: number, r: any) => s + Number(r.total), 0)
  const grandCount = totals.reduce((s: number, r: any) => s + Number(r.cnt), 0)

  const makeSection = (src: string) => {
    const t = totals.find((r: any) => r.source === src)
    const methods: Record<string, { count: number; total: number }> = {}
    for (const r of byMethod) {
      if ((r as any).source !== src) continue
      const m = (r as any).payment_method ?? 'cash'
      methods[m] = { count: Number((r as any).cnt), total: Number((r as any).total) }
    }
    return { count: Number(t?.cnt ?? 0), total: Number(t?.total ?? 0), byMethod: methods }
  }

  return c.json({
    count: grandCount,
    total: grandTotal,
    pos: makeSection('pos'),
    shawarma: makeSection('shawarma'),
    alimentation: makeSection('alimentation'),
  })
})

// ── GET /reports/sales ────────────────────────────────────────────────────
reportsRoutes.get('/sales', zValidator('query', ReportsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to, source } = c.req.valid('query')
  const range = periodRange(period, from, to)

  const sourceClause = source && source !== 'all'
    ? db`AND s.source = ${source}`
    : db``

  const [sales, topProducts] = await Promise.all([
    db`
      SELECT s.id, s.total, s.discount, s.payment_method, s.points_earned, s.source, s.created_at,
        c.full_name AS customer_name
      FROM sales s
      LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.created_at >= ${range.from} AND s.created_at <= ${range.to}
      ${sourceClause}
      ORDER BY s.created_at DESC
    `,
    db`
      SELECT si.product_id, si.product_name, SUM(si.quantity) AS quantity, SUM(si.subtotal) AS subtotal
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      WHERE s.created_at >= ${range.from} AND s.created_at <= ${range.to}
      ${sourceClause}
      GROUP BY si.product_id, si.product_name
      ORDER BY subtotal DESC
      LIMIT 10
    `,
  ])

  const totalRevenue = sales.reduce((s: number, v: any) => s + Number(v.total), 0)
  const totalDiscount = sales.reduce((s: number, v: any) => s + Number(v.discount), 0)
  const totalPoints = sales.reduce((s: number, v: any) => s + Number(v.points_earned), 0)

  const byPayment: Record<string, { count: number; total: number }> = {}
  for (const s of sales) {
    const pm = byPayment[(s as any).payment_method] ?? { count: 0, total: 0 }
    pm.count++
    pm.total += Number((s as any).total)
    byPayment[(s as any).payment_method] = pm
  }

  return c.json({
    period,
    range,
    summary: {
      total_revenue: totalRevenue,
      total_discount: totalDiscount,
      transaction_count: sales.length,
      average_ticket: sales.length > 0 ? totalRevenue / sales.length : 0,
      total_points_awarded: totalPoints,
    },
    by_payment_method: byPayment,
    top_products: topProducts,
    sales,
  })
})

// ── GET /reports/export/csv ───────────────────────────────────────────────
reportsRoutes.get('/export/csv', zValidator('query', ReportsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to, source } = c.req.valid('query')
  const range = periodRange(period, from, to)

  const sourceClause = source && source !== 'all'
    ? db`AND s.source = ${source}`
    : db``

  const sales = await db`
    SELECT s.id, s.total, s.discount, s.payment_method, s.points_used, s.points_earned, s.source, s.created_at,
      c.full_name AS customer_name, c.phone AS customer_phone
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE s.created_at >= ${range.from} AND s.created_at <= ${range.to}
    ${sourceClause}
    ORDER BY s.created_at ASC
  `

  const SOURCE_NAME: Record<string, string> = { pos: 'Boucherie', shawarma: 'Shawarma', alimentation: 'Alimentation' }
  const headers = ['ID', 'Date', 'Heure', 'Client', 'Module', 'Total (FCFA)', 'Remise (FCFA)', 'Moyen de paiement', 'Points gagnés', 'Points utilisés']
  const rows = sales.map((s: any) => {
    const d = new Date(s.created_at)
    return [
      s.id.slice(-8).toUpperCase(),
      d.toLocaleDateString('fr-FR'),
      d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      s.customer_name ?? 'Client anonyme',
      SOURCE_NAME[s.source as string] ?? s.source,
      String(s.total),
      String(s.discount),
      s.payment_method,
      String(s.points_earned),
      String(s.points_used),
    ]
  })

  const csv = buildCsv(headers, rows)
  const filename = `ventes_${period}_${new Date().toISOString().slice(0, 10)}.csv`

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
})

// ── GET /reports/profitability ────────────────────────────────────────────
reportsRoutes.get('/profitability', async (c) => {
  const db = c.get('db')
  const fromRaw = c.req.query('from')
  const toRaw   = c.req.query('to')

  const now      = new Date()
  const fromDate = fromRaw ?? new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)
  const toDate   = toRaw   ?? now.toISOString().slice(0, 10)
  const fromTs   = `${fromDate}T00:00:00+01:00`
  const toTs     = `${toDate}T23:59:59.999+01:00`

  const [salesRows, flaggedRows, expensePaidRows, expenseAllRows, allExpenseRows, lotCostRows, paymentRows, shawarmaEntryRows] = await Promise.all([
    // CA — tickets NON signalés uniquement
    db`
      SELECT source, SUM(total) AS total, COUNT(*) AS cnt
      FROM sales
      WHERE created_at >= ${fromTs} AND created_at <= ${toTs}
        AND flagged = false
      GROUP BY source
    `,
    // Tickets signalés (pour info)
    db`
      SELECT COUNT(*)::int AS cnt, COALESCE(SUM(total), 0) AS total
      FROM sales
      WHERE created_at >= ${fromTs} AND created_at <= ${toTs}
        AND flagged = true
    `,
    // Charges PAYÉES uniquement (status='paid')
    db`
      SELECT module, SUM(amount) AS total, COUNT(*) AS cnt
      FROM operating_expenses
      WHERE date_recorded >= ${fromDate}::date AND date_recorded <= ${toDate}::date
        AND status = 'paid'
      GROUP BY module
    `,
    // Charges NON payées (pending + overdue) — pour info
    db`
      SELECT module, SUM(amount) AS total, COUNT(*) AS cnt
      FROM operating_expenses
      WHERE date_recorded >= ${fromDate}::date AND date_recorded <= ${toDate}::date
        AND status != 'paid'
      GROUP BY module
    `,
    db`
      SELECT id, category, module, description, amount, date_recorded, status
      FROM operating_expenses
      WHERE date_recorded >= ${fromDate}::date AND date_recorded <= ${toDate}::date
      ORDER BY date_recorded DESC
    `,
    // Entrées animales : coût d'achat des lots (boucherie)
    db`
      SELECT COALESCE(SUM(purchase_price_per_kg * carcass_weight), 0) AS total,
             COUNT(*) AS cnt
      FROM meat_lots
      WHERE created_at::date >= ${fromDate}::date AND created_at::date <= ${toDate}::date
        AND purchase_price_per_kg > 0 AND carcass_weight > 0
    `,
    // Décomposition réelle des encaissements par mode de paiement (via sale_payments)
    paymentBreakdown(db, db`WHERE s.created_at >= ${fromTs} AND s.created_at <= ${toTs} AND s.flagged = false`),
    // Coûts d'achats ingrédients shawarma
    db`
      SELECT COALESCE(SUM(total_cost), 0) AS total
      FROM shawarma_entries
      WHERE entry_date >= ${fromDate}::date AND entry_date <= ${toDate}::date
    `,
  ])

  const ca: Record<string, number> = { boucherie: 0, shawarma: 0, alimentation: 0 }
  for (const row of salesRows) {
    const src = (row as any).source as string
    const key = src === 'pos' ? 'boucherie' : src
    if (key in ca) ca[key] += Number((row as any).total)
    else ca['boucherie'] += Number((row as any).total)
  }
  const totalCA = Object.values(ca).reduce((s, v) => s + v, 0)

  // Charges payées seulement
  const charges: Record<string, number> = { boucherie: 0, shawarma: 0, alimentation: 0, general: 0 }
  for (const row of expensePaidRows) {
    const key = (row as any).module as string
    if (key in charges) charges[key] = Number((row as any).total)
  }
  const totalChargesPaid = Object.values(charges).reduce((s, v) => s + v, 0)

  // Charges non-payées (pour info comptable)
  const chargesPending: Record<string, number> = { boucherie: 0, shawarma: 0, alimentation: 0, general: 0 }
  for (const row of expenseAllRows) {
    const key = (row as any).module as string
    if (key in chargesPending) chargesPending[key] = Number((row as any).total)
  }
  const totalChargesPending = Object.values(chargesPending).reduce((s, v) => s + v, 0)

  const achatLots        = Number((lotCostRows[0] as any)?.total ?? 0)
  const achatLotsCnt     = Number((lotCostRows[0] as any)?.cnt   ?? 0)
  const shawarmaEntryCost = Number((shawarmaEntryRows[0] as any)?.total ?? 0)

  const flaggedCnt   = Number((flaggedRows[0] as any)?.cnt   ?? 0)
  const flaggedTotal = Number((flaggedRows[0] as any)?.total ?? 0)

  // Répartition réelle des encaissements (depuis sale_payments)
  const encaissements: Record<string, { total: number; cnt: number }> = {}
  for (const row of paymentRows) {
    const e = encaissements[row.payment_method] ?? { total: 0, cnt: 0 }
    e.total += row.total
    e.cnt   += row.cnt
    encaissements[row.payment_method] = e
  }
  const totalEncaisse = Object.values(encaissements).reduce((s, v) => s + v.total, 0)

  return c.json({
    range: { from: fromDate, to: toDate },
    ca: { boucherie: ca.boucherie, shawarma: ca.shawarma, alimentation: ca.alimentation, total: totalCA },
    achats: {
      lots:             achatLots,
      lots_cnt:         achatLotsCnt,
      shawarma_entries: shawarmaEntryCost,
      total:            achatLots + shawarmaEntryCost,
    },
    // charges = uniquement les charges PAYÉES
    charges: { boucherie: charges.boucherie, shawarma: charges.shawarma, alimentation: charges.alimentation, general: charges.general, total: totalChargesPaid },
    // charges_pending = charges enregistrées mais non encore payées
    charges_pending: { boucherie: chargesPending.boucherie, shawarma: chargesPending.shawarma, alimentation: chargesPending.alimentation, general: chargesPending.general, total: totalChargesPending },
    profit: {
      boucherie:    ca.boucherie    - charges.boucherie    - achatLots,
      shawarma:     ca.shawarma     - charges.shawarma     - shawarmaEntryCost,
      alimentation: ca.alimentation - charges.alimentation,
      total:        totalCA - totalChargesPaid - achatLots - shawarmaEntryCost,
    },
    // Tickets signalés exclus du CA (pour traçabilité)
    flagged: { cnt: flaggedCnt, total: flaggedTotal },
    // Encaissements réels décomposés par mode de paiement (depuis sale_payments)
    encaissements,
    total_encaisse: totalEncaisse,
    expenses: allExpenseRows,
  })
})

// ── GET /reports/stock-value ──────────────────────────────────────────────
reportsRoutes.get('/stock-value', async (c) => {
  const db = c.get('db')
  const products = await db`
    SELECT name, category, stock_quantity, purchase_price, sale_price, unit
    FROM products WHERE active = true ORDER BY category
  `

  const totalCost = products.reduce((s: number, p: any) => s + Number(p.stock_quantity) * Number(p.purchase_price), 0)
  const totalSaleValue = products.reduce((s: number, p: any) => s + Number(p.stock_quantity) * Number(p.sale_price), 0)

  const byCategory: Record<string, { count: number; sale_value: number; cost_value: number }> = {}
  for (const p of products) {
    const cat = byCategory[(p as any).category] ?? { count: 0, sale_value: 0, cost_value: 0 }
    cat.count++
    cat.sale_value += Number((p as any).stock_quantity) * Number((p as any).sale_price)
    cat.cost_value += Number((p as any).stock_quantity) * Number((p as any).purchase_price)
    byCategory[(p as any).category] = cat
  }

  return c.json({
    total_cost_value: totalCost,
    total_sale_value: totalSaleValue,
    potential_margin: totalSaleValue - totalCost,
    by_category: byCategory,
    products: products.map((p: any) => ({
      ...p,
      cost_value: Number(p.stock_quantity) * Number(p.purchase_price),
      sale_value: Number(p.stock_quantity) * Number(p.sale_price),
    })),
  })
})

// ── GET /reports/lot-costs ─────────────────────────────────────────────────
reportsRoutes.get('/lot-costs', async (c) => {
  const db = c.get('db')
  const fromRaw = c.req.query('from')
  const toRaw   = c.req.query('to')
  const now = new Date()
  const oneYearAgo = new Date(now)
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1)
  const fromDate = fromRaw ?? oneYearAgo.toISOString().slice(0, 10)
  const toDate   = toRaw   ?? now.toISOString().slice(0, 10)

  const rows = await db`
    SELECT
      date_trunc('week', created_at)::date AS week_start,
      COALESCE(SUM(purchase_price_per_kg * carcass_weight), 0) AS total_cost,
      COUNT(*) AS lot_count,
      COALESCE(SUM(carcass_weight), 0) AS total_weight
    FROM meat_lots
    WHERE created_at::date >= ${fromDate}::date
      AND created_at::date <= ${toDate}::date
      AND purchase_price_per_kg > 0
      AND carcass_weight > 0
    GROUP BY date_trunc('week', created_at)
    ORDER BY week_start ASC
  `

  const totalCost = rows.reduce((s: number, r: any) => s + Number(r.total_cost), 0)
  const totalCnt  = rows.reduce((s: number, r: any) => s + Number(r.lot_count), 0)

  return c.json({
    from: fromDate,
    to:   toDate,
    total_cost:  totalCost,
    lot_count:   totalCnt,
    weeks: rows.map((r: any) => ({
      week_start:   String(r.week_start).slice(0, 10),
      total_cost:   Number(r.total_cost),
      lot_count:    Number(r.lot_count),
      total_weight: Number(r.total_weight),
    })),
  })
})

// ── GET /reports/profitability-timeline ────────────────────────────────────
reportsRoutes.get('/profitability-timeline', async (c) => {
  const db = c.get('db')
  const fromRaw    = c.req.query('from')
  const toRaw      = c.req.query('to')
  const intervalRaw = c.req.query('interval') ?? 'week'
  const interval   = intervalRaw === 'month' ? 'month' : 'week'

  const now = new Date()
  const defaultFrom = new Date(now.getTime() - 56 * 24 * 3600 * 1000).toISOString().slice(0, 10) // 8 semaines
  const fromDate = fromRaw ?? defaultFrom
  const toDate   = toRaw   ?? now.toISOString().slice(0, 10)

  const [salesRows, expenseRows, lotRows] = await Promise.all([
    db`
      SELECT
        date_trunc(${interval}, created_at::date)::date AS period_start,
        COALESCE(SUM(total), 0) AS ca,
        COUNT(*) AS cnt
      FROM sales
      WHERE created_at::date >= ${fromDate}::date
        AND created_at::date <= ${toDate}::date
        AND flagged = false
      GROUP BY date_trunc(${interval}, created_at::date)
    `,
    db`
      SELECT
        date_trunc(${interval}, date_recorded)::date AS period_start,
        COALESCE(SUM(amount), 0) AS charges
      FROM operating_expenses
      WHERE date_recorded >= ${fromDate}::date
        AND date_recorded <= ${toDate}::date
      GROUP BY date_trunc(${interval}, date_recorded)
    `,
    db`
      SELECT
        date_trunc(${interval}, created_at)::date AS period_start,
        COALESCE(SUM(purchase_price_per_kg * carcass_weight), 0) AS achats
      FROM meat_lots
      WHERE created_at::date >= ${fromDate}::date
        AND created_at::date <= ${toDate}::date
        AND purchase_price_per_kg > 0 AND carcass_weight > 0
      GROUP BY date_trunc(${interval}, created_at)
    `,
  ])

  const periods = new Set<string>()
  salesRows.forEach((r: any)   => periods.add(String(r.period_start).slice(0, 10)))
  expenseRows.forEach((r: any) => periods.add(String(r.period_start).slice(0, 10)))
  lotRows.forEach((r: any)     => periods.add(String(r.period_start).slice(0, 10)))

  const salesMap   = Object.fromEntries(salesRows.map((r: any)   => [String(r.period_start).slice(0, 10), Number(r.ca)]))
  const expenseMap = Object.fromEntries(expenseRows.map((r: any) => [String(r.period_start).slice(0, 10), Number(r.charges)]))
  const lotMap     = Object.fromEntries(lotRows.map((r: any)     => [String(r.period_start).slice(0, 10), Number(r.achats)]))

  const timeline = Array.from(periods).sort().map((p) => {
    const ca      = salesMap[p]   ?? 0
    const charges = expenseMap[p] ?? 0
    const achats  = lotMap[p]     ?? 0
    return { period: p, ca, charges, achats, profit: ca - charges - achats }
  })

  return c.json({ from: fromDate, to: toDate, interval, timeline })
})
