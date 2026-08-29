import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { periodRange } from '../lib/utils.js'
import {
  PaginationSchema, DateRangeSchema,
  CreateAlimEntrySchema, UpdateAlimEntrySchema,
  AlimEntriesQuerySchema, AlimEntryStatsQuerySchema,
} from '../schemas/index.js'

const CategorySchema = z.object({
  name: z.string().min(1).max(100),
  sort_order: z.number().int().default(0),
})

const ProductSchema = z.object({
  category_id: z.string().uuid().nullish(),
  name: z.string().min(1).max(200),
  price: z.number().nonnegative(),
  purchase_price: z.number().nonnegative().default(0),
  available: z.boolean().default(true),
})

const CheckoutSchema = z.object({
  items: z.array(z.object({
    product_id: z.string().uuid(),
    name: z.string(),
    quantity: z.number().int().positive(),
    unit_price: z.number().nonnegative(),
  })).min(1),
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money', 'card', 'transfer']).default('cash'),
})

export const alimentationRoutes = new Hono<AppContext>()
alimentationRoutes.use('*', requireAuth)

// ── GET /alimentation/categories ──────────────────────────────────────────────
alimentationRoutes.get('/categories', async (c) => {
  const db = c.get('db')
  const cats = await db`SELECT * FROM alimentation_categories ORDER BY sort_order, name`
  return c.json(cats)
})

// ── POST /alimentation/categories ─────────────────────────────────────────────
alimentationRoutes.post('/categories', requireRole('admin', 'manager', 'employee'), zValidator('json', CategorySchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [cat] = await db`INSERT INTO alimentation_categories ${db(body)} RETURNING *`
  return c.json(cat, 201)
})

// ── PUT /alimentation/categories/:id ──────────────────────────────────────────
alimentationRoutes.put('/categories/:id', requireRole('admin', 'manager', 'employee'), zValidator('json', CategorySchema.partial()), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [cat] = await db`UPDATE alimentation_categories SET ${db(body)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!cat) throw Errors.notFound('Catégorie')
  return c.json(cat)
})

// ── DELETE /alimentation/categories/:id ───────────────────────────────────────
alimentationRoutes.delete('/categories/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const [cat] = await db`DELETE FROM alimentation_categories WHERE id = ${c.req.param('id')} RETURNING id`
  if (!cat) throw Errors.notFound('Catégorie')
  return c.json({ success: true })
})

// ── GET /alimentation/products ────────────────────────────────────────────────
alimentationRoutes.get('/products', async (c) => {
  const db = c.get('db')
  const prods = await db`
    SELECT p.*, c.name AS category_name, c.sort_order AS category_sort
    FROM alimentation_products p
    LEFT JOIN alimentation_categories c ON c.id = p.category_id
    ORDER BY c.sort_order NULLS LAST, c.name NULLS LAST, p.name
  `
  return c.json(prods)
})

// ── POST /alimentation/products ───────────────────────────────────────────────
alimentationRoutes.post('/products', requireRole('admin', 'manager', 'employee'), zValidator('json', ProductSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [prod] = await db`INSERT INTO alimentation_products ${db(body)} RETURNING *`
  return c.json(prod, 201)
})

// ── PUT /alimentation/products/:id ────────────────────────────────────────────
alimentationRoutes.put('/products/:id', requireRole('admin', 'manager', 'employee'), zValidator('json', ProductSchema.partial()), async (c) => {
  const db = c.get('db')
  const body = { ...c.req.valid('json'), updated_at: new Date() }
  const [prod] = await db`UPDATE alimentation_products SET ${db(body)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!prod) throw Errors.notFound('Produit')
  return c.json(prod)
})

// ── DELETE /alimentation/products/:id ─────────────────────────────────────────
alimentationRoutes.delete('/products/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const [prod] = await db`DELETE FROM alimentation_products WHERE id = ${c.req.param('id')} RETURNING id`
  if (!prod) throw Errors.notFound('Produit')
  return c.json({ success: true })
})

// ── GET /alimentation/stats ───────────────────────────────────────────────────
const StatsQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'year', 'custom']).default('month'),
  from: z.string().optional(),
  to: z.string().optional(),
})

alimentationRoutes.get('/stats', zValidator('query', StatsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)
  const dateFrom = range.from.slice(0, 10)
  const dateTo   = range.to.slice(0, 10)

  const [salesRow, chargesRows, topProducts] = await Promise.all([
    db`
      SELECT COUNT(*)::int AS tickets, COALESCE(SUM(total),0) AS ca, COALESCE(SUM(discount),0) AS remises
      FROM sales
      WHERE source = 'alimentation'
        AND created_at >= ${range.from}
        AND created_at <= ${range.to}
    `,
    db`
      SELECT category, COALESCE(SUM(amount),0) AS total, COUNT(*)::int AS nb
      FROM operating_expenses
      WHERE module = 'alimentation'
        AND date_recorded >= ${dateFrom}
        AND date_recorded <= ${dateTo}
      GROUP BY category
    `,
    db`
      SELECT si.product_name AS name, SUM(si.quantity) AS qty, COALESCE(SUM(si.subtotal),0) AS ca
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      WHERE s.source = 'alimentation'
        AND s.created_at >= ${range.from}
        AND s.created_at <= ${range.to}
      GROUP BY si.product_name
      ORDER BY ca DESC
      LIMIT 10
    `,
  ])

  const ca         = Number(salesRow[0]?.ca ?? 0)
  const totalCharges = chargesRows.reduce((s: number, r: any) => s + Number(r.total), 0)
  const profit     = ca - totalCharges
  const margin     = ca > 0 ? (profit / ca) * 100 : 0

  return c.json({
    range,
    sales: {
      tickets: Number(salesRow[0]?.tickets ?? 0),
      ca,
      remises: Number(salesRow[0]?.remises ?? 0),
    },
    charges: {
      total: totalCharges,
      by_category: chargesRows.reduce((acc: any, r: any) => ({
        ...acc,
        [r.category]: { total: Number(r.total), nb: Number(r.nb) },
      }), {}),
    },
    profit,
    margin,
    top_products: topProducts.map((p: any) => ({
      name: p.name,
      qty: Number(p.qty),
      ca: Number(p.ca),
    })),
  })
})

// ── GET /alimentation/ventes ──────────────────────────────────────────────────
alimentationRoutes.get('/ventes', zValidator('query', PaginationSchema.merge(DateRangeSchema)), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = [db`s.source = 'alimentation'`]
  if (from) filters.push(db`s.created_at >= ${from}`)
  if (to)   filters.push(db`s.created_at <= ${to}`)
  const where = db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`

  const rows = await db`
    SELECT s.id, s.total, s.discount, s.payment_method, s.created_at,
      s.modified_count, s.flagged, s.flag_reason,
      COUNT(*) OVER() AS _total,
      COALESCE(
        json_agg(
          json_build_object(
            'name', si.product_name,
            'quantity', si.quantity,
            'unit_price', si.unit_price,
            'subtotal', si.subtotal
          )
        ) FILTER (WHERE si.id IS NOT NULL), '[]'
      ) AS items
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    ${where}
    GROUP BY s.id
    ORDER BY s.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number((rows[0] as any)._total) : 0
  return c.json({
    data: rows.map(({ _total: _, ...r }: any) => r),
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  })
})

// ── GET /alimentation/entries/stats ───────────────────────────────────────────
alimentationRoutes.get('/entries/stats', zValidator('query', AlimEntryStatsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)
  const dateFrom = range.from.slice(0, 10)
  const dateTo   = range.to.slice(0, 10)

  const [entryStats, topProducts, salesRow] = await Promise.all([
    db`
      SELECT
        COUNT(*)::int AS count,
        COALESCE(SUM(total_cost), 0) AS total_cost,
        COALESCE(AVG(total_cost), 0) AS avg_cost,
        COUNT(DISTINCT supplier_id) AS supplier_count
      FROM alimentation_entries
      WHERE entry_date >= ${dateFrom} AND entry_date <= ${dateTo}
    `,
    db`
      SELECT
        aei.product_name AS name,
        SUM(aei.quantity)::float AS total_qty,
        COALESCE(SUM(aei.line_total), 0) AS total_cost,
        MAX(aei.unit) AS unit
      FROM alimentation_entry_items aei
      JOIN alimentation_entries ae ON ae.id = aei.entry_id
      WHERE ae.entry_date >= ${dateFrom} AND ae.entry_date <= ${dateTo}
      GROUP BY aei.product_name
      ORDER BY total_cost DESC
      LIMIT 10
    `,
    db`
      SELECT COALESCE(SUM(total), 0) AS ca
      FROM sales
      WHERE source = 'alimentation'
        AND created_at >= ${range.from}
        AND created_at <= ${range.to}
        AND flagged = false
    `,
  ])

  const totalCost   = Number(entryStats[0]?.total_cost ?? 0)
  const ca          = Number(salesRow[0]?.ca ?? 0)
  const grossProfit = ca - totalCost
  const grossMargin = ca > 0 ? (grossProfit / ca) * 100 : 0

  return c.json({
    range,
    entries: {
      count:          Number(entryStats[0]?.count ?? 0),
      total_cost:     totalCost,
      avg_cost:       Number(entryStats[0]?.avg_cost ?? 0),
      supplier_count: Number(entryStats[0]?.supplier_count ?? 0),
    },
    ca,
    gross_profit:  grossProfit,
    gross_margin:  grossMargin,
    top_products:  topProducts.map((p: any) => ({
      name:       p.name,
      unit:       p.unit,
      total_qty:  Number(p.total_qty),
      total_cost: Number(p.total_cost),
    })),
  })
})

// ── GET /alimentation/entries ─────────────────────────────────────────────────
alimentationRoutes.get('/entries', zValidator('query', AlimEntriesQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to, status } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters: any[] = []
  if (from)   filters.push(db`ae.entry_date >= ${from}`)
  if (to)     filters.push(db`ae.entry_date <= ${to}`)
  if (status) filters.push(db`ae.status = ${status}`)
  const where = filters.length
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT
      ae.*,
      s.name AS supplier_name,
      COUNT(*) OVER() AS _total,
      COALESCE(
        json_agg(
          json_build_object(
            'id',                     aei.id,
            'product_id',             aei.product_id,
            'product_name',           aei.product_name,
            'quantity',               aei.quantity,
            'unit',                   aei.unit,
            'purchase_price_per_unit',aei.purchase_price_per_unit,
            'line_total',             aei.line_total,
            'expiry_date',            aei.expiry_date
          ) ORDER BY aei.created_at
        ) FILTER (WHERE aei.id IS NOT NULL), '[]'
      ) AS items
    FROM alimentation_entries ae
    LEFT JOIN suppliers s ON s.id = ae.supplier_id
    LEFT JOIN alimentation_entry_items aei ON aei.entry_id = ae.id
    ${where}
    GROUP BY ae.id, s.name
    ORDER BY ae.entry_date DESC, ae.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number((rows[0] as any)._total) : 0
  return c.json({
    data: rows.map(({ _total: _, ...r }: any) => r),
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  })
})

// ── POST /alimentation/entries ────────────────────────────────────────────────
alimentationRoutes.post('/entries', requireRole('admin', 'manager', 'employee'), zValidator('json', CreateAlimEntrySchema), async (c) => {
  const db = c.get('db')
  const { entry_code, entry_date, supplier_id, notes, items } = c.req.valid('json')

  const [existing] = await db`SELECT id FROM alimentation_entries WHERE entry_code = ${entry_code}`
  if (existing) throw Errors.conflict('Code d\'entrée déjà utilisé')

  const total_cost = items.reduce((s, i) => s + i.quantity * i.purchase_price_per_unit, 0)

  const entry = await db.begin(async (tx) => {
    const [ent] = await tx`
      INSERT INTO alimentation_entries (entry_code, entry_date, supplier_id, notes, total_cost)
      VALUES (${entry_code}, ${entry_date}, ${supplier_id ?? null}, ${notes ?? null}, ${total_cost})
      RETURNING *
    `
    const rows = items.map(i => ({
      entry_id:                ent.id,
      product_id:              i.product_id ?? null,
      product_name:            i.product_name,
      quantity:                i.quantity,
      unit:                    i.unit ?? 'unité',
      purchase_price_per_unit: i.purchase_price_per_unit,
      line_total:              i.quantity * i.purchase_price_per_unit,
      expiry_date:             i.expiry_date ?? null,
    }))
    await tx`INSERT INTO alimentation_entry_items ${tx(rows)}`

    // Auto-lier product_id pour les items sans ID dont le nom match le catalogue (case-insensitive)
    await tx`
      UPDATE alimentation_entry_items aei
      SET product_id = p.id
      FROM alimentation_products p
      WHERE aei.entry_id = ${ent.id}
        AND aei.product_id IS NULL
        AND LOWER(TRIM(aei.product_name)) = LOWER(TRIM(p.name))
    `

    // Update stock + sync purchase_price pour les produits liés
    const linkedItems = await tx`
      SELECT product_id, quantity FROM alimentation_entry_items
      WHERE entry_id = ${ent.id} AND product_id IS NOT NULL
    `
    for (const row of linkedItems) {
      await tx`
        UPDATE alimentation_products
        SET stock_quantity = stock_quantity + ${row.quantity}
        WHERE id = ${row.product_id}
      `
    }

    // Sync purchase_price catalogue = dernier prix d'achat réel
    await tx`
      UPDATE alimentation_products ap
      SET purchase_price = ec.last_price
      FROM (
        SELECT DISTINCT ON (aei.product_id)
          aei.product_id,
          aei.purchase_price_per_unit AS last_price
        FROM alimentation_entry_items aei
        JOIN alimentation_entries ae2 ON ae2.id = aei.entry_id
        WHERE aei.product_id = ANY(
          SELECT DISTINCT product_id FROM alimentation_entry_items
          WHERE entry_id = ${ent.id} AND product_id IS NOT NULL
        )
        ORDER BY aei.product_id, ae2.entry_date DESC, ae2.created_at DESC, aei.created_at DESC
      ) ec
      WHERE ap.id = ec.product_id
    `
    return ent
  })

  return c.json(entry, 201)
})

// ── PUT /alimentation/entries/:id ─────────────────────────────────────────────
alimentationRoutes.put('/entries/:id', requireRole('admin', 'manager'), zValidator('json', UpdateAlimEntrySchema), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')
  const { items: newItems, ...headerFields } = c.req.valid('json')

  const updatedEntry = await db.begin(async (tx) => {
    let totalCost: number | undefined

    if (newItems && newItems.length > 0) {
      // Restore stock for old product-linked items
      const oldItems = await tx`
        SELECT product_id, quantity FROM alimentation_entry_items
        WHERE entry_id = ${id} AND product_id IS NOT NULL
      `
      for (const row of oldItems) {
        await tx`
          UPDATE alimentation_products
          SET stock_quantity = GREATEST(0, stock_quantity - ${row.quantity})
          WHERE id = ${row.product_id}
        `
      }

      await tx`DELETE FROM alimentation_entry_items WHERE entry_id = ${id}`

      const rows = newItems.map(i => ({
        entry_id: id,
        product_id: i.product_id ?? null,
        product_name: i.product_name,
        quantity: i.quantity,
        unit: i.unit ?? 'unité',
        purchase_price_per_unit: i.purchase_price_per_unit,
        line_total: i.quantity * i.purchase_price_per_unit,
        expiry_date: i.expiry_date ?? null,
      }))
      await tx`INSERT INTO alimentation_entry_items ${tx(rows)}`

      // Auto-lier product_id pour les items sans ID dont le nom match le catalogue
      await tx`
        UPDATE alimentation_entry_items aei
        SET product_id = p.id
        FROM alimentation_products p
        WHERE aei.entry_id = ${id}
          AND aei.product_id IS NULL
          AND LOWER(TRIM(aei.product_name)) = LOWER(TRIM(p.name))
      `

      // Recharger les items avec product_id résolu pour mettre à jour les stocks
      const linkedItems = await tx`
        SELECT product_id, quantity FROM alimentation_entry_items
        WHERE entry_id = ${id} AND product_id IS NOT NULL
      `
      for (const row of linkedItems) {
        await tx`
          UPDATE alimentation_products
          SET stock_quantity = stock_quantity + ${row.quantity}
          WHERE id = ${row.product_id}
        `
      }

      totalCost = newItems.reduce((s, i) => s + i.quantity * i.purchase_price_per_unit, 0)
    }

    const updateBody: Record<string, unknown> = { ...headerFields, updated_at: new Date() }
    if (totalCost !== undefined) updateBody.total_cost = totalCost

    const [entry] = await tx`UPDATE alimentation_entries SET ${tx(updateBody)} WHERE id = ${id} RETURNING *`
    if (!entry) throw Errors.notFound('Entrée')
    return entry
  })

  return c.json(updatedEntry)
})

// ── DELETE /alimentation/entries/:id ──────────────────────────────────────────
alimentationRoutes.delete('/entries/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')

  await db.begin(async (tx) => {
    const itemsToRestore = await tx`
      SELECT product_id, quantity FROM alimentation_entry_items
      WHERE entry_id = ${id} AND product_id IS NOT NULL
    `
    for (const row of itemsToRestore) {
      await tx`
        UPDATE alimentation_products
        SET stock_quantity = GREATEST(0, stock_quantity - ${row.quantity})
        WHERE id = ${row.product_id}
      `
    }
    const [deleted] = await tx`DELETE FROM alimentation_entries WHERE id = ${id} RETURNING id`
    if (!deleted) throw Errors.notFound('Entrée')
  })

  return c.json({ success: true })
})

// ── GET /alimentation/stock ───────────────────────────────────────────────────
alimentationRoutes.get('/stock', async (c) => {
  const db = c.get('db')
  const prods = await db`
    SELECT p.id, p.name, p.stock_quantity, p.available,
           c.name AS category_name
    FROM alimentation_products p
    LEFT JOIN alimentation_categories c ON c.id = p.category_id
    WHERE p.available = true
    ORDER BY c.sort_order NULLS LAST, c.name NULLS LAST, p.name
  `
  return c.json(prods)
})

// ── GET /alimentation/product-profitability ───────────────────────────────────
const ProfitabilityQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'year', 'custom']).default('month'),
  from: z.string().optional(),
  to: z.string().optional(),
})

alimentationRoutes.get('/product-profitability', zValidator('query', ProfitabilityQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)

  const rows = await db`
    WITH rev AS (
      -- Ventes agrégées par produit catalogue via matching flou du nom
      -- Ceci résout les cas où le nom en caisse diffère du catalogue (ex: "MALTA" vs "MALTA vanpur")
      SELECT
        p_match.id                    AS product_id,
        SUM(si.quantity)::numeric     AS qty_sold,
        COALESCE(SUM(si.subtotal), 0) AS ca
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN alimentation_products p_match ON (
        LOWER(TRIM(si.product_name)) = LOWER(TRIM(p_match.name))
        OR LOWER(TRIM(p_match.name)) LIKE '%' || LOWER(TRIM(si.product_name)) || '%'
        OR LOWER(TRIM(si.product_name)) LIKE '%' || LOWER(TRIM(p_match.name)) || '%'
      )
      WHERE s.source = 'alimentation'
        AND s.created_at >= ${range.from}
        AND s.created_at <= ${range.to}
        AND s.flagged = false
      GROUP BY p_match.id
    ),
    costs AS (
      -- Prix d'achat le plus récent par produit
      SELECT DISTINCT ON (aei.product_id)
        aei.product_id,
        aei.purchase_price_per_unit AS avg_unit_cost
      FROM alimentation_entry_items aei
      JOIN alimentation_entries ae ON ae.id = aei.entry_id
      WHERE aei.product_id IS NOT NULL
      ORDER BY aei.product_id, ae.entry_date DESC, ae.created_at DESC, aei.created_at DESC
    )
    SELECT
      p.id,
      p.name,
      p.price           AS sale_price,
      p.purchase_price,
      p.available,
      c.name            AS category_name,
      COALESCE(r.qty_sold, 0)  AS qty_sold,
      COALESCE(r.ca, 0)        AS ca,
      COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0)) AS avg_unit_cost,
      COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0), 0) * COALESCE(r.qty_sold, 0) AS total_cost,
      COALESCE(r.ca, 0) - COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0), 0) * COALESCE(r.qty_sold, 0) AS gross_profit,
      CASE
        WHEN COALESCE(r.ca, 0) > 0
        THEN ROUND(
          ((COALESCE(r.ca, 0) - COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0), 0) * COALESCE(r.qty_sold, 0))
           / COALESCE(r.ca, 0)) * 100, 1)
        WHEN p.price > 0
          AND COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0)) IS NOT NULL
          AND r.qty_sold IS NULL
        THEN ROUND(
          ((p.price - COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0))) / p.price) * 100, 1)
        ELSE NULL
      END AS margin_pct
    FROM alimentation_products p
    LEFT JOIN alimentation_categories c ON c.id = p.category_id
    LEFT JOIN rev   r  ON r.product_id  = p.id
    LEFT JOIN costs ec ON ec.product_id = p.id
    ORDER BY c.sort_order NULLS LAST, c.name NULLS LAST, p.name
  `

  const products = rows.map((r: any) => ({
    id:             r.id,
    name:           r.name,
    sale_price:     Number(r.sale_price),
    purchase_price: Number(r.purchase_price),
    avg_unit_cost:  r.avg_unit_cost !== null ? Number(r.avg_unit_cost) : null,
    available:      r.available,
    category_name:  r.category_name,
    qty_sold:       Number(r.qty_sold),
    ca:             Number(r.ca),
    total_cost:     Number(r.total_cost),
    gross_profit:   Number(r.gross_profit),
    margin_pct:     r.margin_pct !== null ? Number(r.margin_pct) : null,
  }))

  const totCA     = products.reduce((s: number, r: any) => s + r.ca, 0)
  const totCost   = products.reduce((s: number, r: any) => s + r.total_cost, 0)
  const totProfit = products.reduce((s: number, r: any) => s + r.gross_profit, 0)
  const totQty    = products.reduce((s: number, r: any) => s + r.qty_sold, 0)

  return c.json({
    range,
    products,
    totals: {
      ca:             totCA,
      total_cost:     totCost,
      gross_profit:   totProfit,
      qty_sold:       totQty,
      overall_margin: totCA > 0 ? Math.round((totProfit / totCA) * 100 * 10) / 10 : 0,
    },
  })
})

// ── POST /alimentation/checkout ───────────────────────────────────────────────
alimentationRoutes.post('/checkout', zValidator('json', CheckoutSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const { items, payment_method } = c.req.valid('json')

  const total = items.reduce((s, i) => s + i.quantity * i.unit_price, 0)

  const sale = await db.begin(async (tx) => {
    const [sale] = await tx`
      INSERT INTO sales (cashier_id, total, discount, payment_method, points_used, points_earned, source)
      VALUES (${user.id}, ${total}, 0, ${payment_method}, 0, 0, 'alimentation')
      RETURNING *
    `
    const saleItems = items.map((item) => ({
      sale_id: sale.id,
      product_id: null,
      product_name: item.name,
      quantity: item.quantity,
      unit_price: item.unit_price,
      subtotal: item.quantity * item.unit_price,
    }))
    await tx`INSERT INTO sale_items ${tx(saleItems)}`
    return sale
  })

  return c.json({ sale_id: sale.id, total, success: true }, 201)
})
