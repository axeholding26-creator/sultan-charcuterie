import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { ReportsQuerySchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { buildCsv, periodRange } from '../lib/utils.js'

export const reportsRoutes = new Hono<AppContext>()
reportsRoutes.use('*', requireAuth)

// ── GET /reports/dashboard ────────────────────────────────────────────────
reportsRoutes.get('/dashboard', async (c) => {
  const db = c.get('db')
  const now = new Date()
  const todayStart = `${now.toISOString().slice(0, 10)}T00:00:00`
  const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString()
  const monthAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString()
  const expiringCutoff = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)

  const [salesToday, salesWeek, salesMonth, products, lots, ordersCount, recentSales] = await Promise.all([
    db`SELECT total, payment_method FROM sales WHERE created_at >= ${todayStart}`,
    db`SELECT total FROM sales WHERE created_at >= ${weekAgo}`,
    db`SELECT total FROM sales WHERE created_at >= ${monthAgo}`,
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

// ── GET /reports/sales ────────────────────────────────────────────────────
reportsRoutes.get('/sales', zValidator('query', ReportsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)

  const [sales, topProducts] = await Promise.all([
    db`
      SELECT s.id, s.total, s.discount, s.payment_method, s.points_earned, s.created_at,
        c.full_name AS customer_name
      FROM sales s
      LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.created_at >= ${range.from} AND s.created_at <= ${range.to}
      ORDER BY s.created_at DESC
    `,
    db`
      SELECT product_id, product_name, SUM(quantity) AS quantity, SUM(subtotal) AS subtotal
      FROM sale_items
      WHERE created_at >= ${range.from} AND created_at <= ${range.to}
      GROUP BY product_id, product_name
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
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)

  const sales = await db`
    SELECT s.id, s.total, s.discount, s.payment_method, s.points_used, s.points_earned, s.created_at,
      c.full_name AS customer_name, c.phone AS customer_phone
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE s.created_at >= ${range.from} AND s.created_at <= ${range.to}
    ORDER BY s.created_at ASC
  `

  const headers = ['ID', 'Date', 'Heure', 'Client', 'Total (FCFA)', 'Remise (FCFA)', 'Moyen de paiement', 'Points gagnés', 'Points utilisés']
  const rows = sales.map((s: any) => {
    const d = new Date(s.created_at)
    return [
      s.id.slice(-8).toUpperCase(),
      d.toLocaleDateString('fr-FR'),
      d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      s.customer_name ?? 'Client anonyme',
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
