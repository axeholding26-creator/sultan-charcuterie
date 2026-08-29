import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { StockAdjustmentSchema, StockQuerySchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const stockRoutes = new Hono<AppContext>()
stockRoutes.use('*', requireAuth)

// ── GET /stock/movements ──────────────────────────────────────────────────
stockRoutes.get('/movements', zValidator('query', StockQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to, product_id, movement_type } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = []
  if (from) filters.push(db`sm.created_at >= ${from}`)
  if (to) filters.push(db`sm.created_at <= ${to}`)
  if (product_id) filters.push(db`sm.product_id = ${product_id}::uuid`)
  if (movement_type) filters.push(db`sm.movement_type = ${movement_type}`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT sm.*,
      json_build_object('id', p.id, 'name', p.name, 'unit', p.unit) AS products,
      COUNT(*) OVER() AS _total
    FROM stock_movements sm
    LEFT JOIN products p ON p.id = sm.product_id
    ${where}
    ORDER BY sm.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /stock/overview ───────────────────────────────────────────────────
stockRoutes.get('/overview', async (c) => {
  const db = c.get('db')
  const products = await db`
    SELECT id, name, category, unit, stock_quantity, low_stock_threshold, sale_price
    FROM products
    WHERE active = true
    ORDER BY name
  `

  const all = products
  const low = all.filter((p: any) => p.stock_quantity <= p.low_stock_threshold)
  const outOfStock = all.filter((p: any) => p.stock_quantity === 0)
  const totalValue = all.reduce((s: number, p: any) => s + p.stock_quantity * p.sale_price, 0)

  return c.json({
    products: all,
    summary: {
      total_products: all.length,
      low_stock_count: low.length,
      out_of_stock_count: outOfStock.length,
      total_stock_value: totalValue,
      low_stock_products: low,
    },
  })
})

// ── GET /stock/daily-coherence ────────────────────────────────────────────
// Retourne pour une journée : lots reçus, découpes (brut+agrégé), ventes, stock actuel
stockRoutes.get('/daily-coherence', async (c) => {
  const db = c.get('db')
  const dateStr = c.req.query('date') ?? new Date().toISOString().slice(0, 10)

  const [lotsReceived, cuttingsRaw, cuttingsAgg, salesToday, currentStock] = await Promise.all([
    // Lots créés ce jour avec totaux découpe/perte calculés sur tout l'historique du lot
    db`
      SELECT ml.id, ml.lot_code, ml.animal_type, ml.carcass_weight, ml.created_at,
        COALESCE((
          SELECT SUM(co2.quantity_produced)::numeric
          FROM cutting_operations co2 WHERE co2.lot_id = ml.id
        ), 0) AS total_cut,
        COALESCE((
          SELECT SUM(co2.loss)::numeric
          FROM cutting_operations co2 WHERE co2.lot_id = ml.id
        ), 0) AS total_loss
      FROM meat_lots ml
      WHERE ml.created_at::date = ${dateStr}::date
      ORDER BY ml.created_at
    `,
    // Opérations de découpe individuelles du jour
    db`
      SELECT co.*, ml.animal_type, ml.lot_code,
        json_build_object('name', p.name, 'unit', p.unit) AS products
      FROM cutting_operations co
      JOIN meat_lots ml ON ml.id = co.lot_id
      JOIN products p ON p.id = co.product_id
      WHERE co.performed_at::date = ${dateStr}::date
      ORDER BY co.performed_at DESC
    `,
    // Découpes agrégées par produit pour la journée
    db`
      SELECT co.product_id, p.name AS product_name, p.category, p.unit, ml.animal_type,
        SUM(co.quantity_produced)::numeric AS total_produced,
        SUM(co.loss)::numeric AS total_loss
      FROM cutting_operations co
      JOIN meat_lots ml ON ml.id = co.lot_id
      JOIN products p ON p.id = co.product_id
      WHERE co.performed_at::date = ${dateStr}::date
      GROUP BY co.product_id, p.name, p.category, p.unit, ml.animal_type
    `,
    // Ventes agrégées par produit pour la journée
    db`
      SELECT si.product_id, p.name AS product_name, p.category, p.unit,
        SUM(si.quantity)::numeric AS total_sold
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE s.created_at::date = ${dateStr}::date
      GROUP BY si.product_id, p.name, p.category, p.unit
    `,
    // Stock actuel de tous les produits actifs
    db`
      SELECT id, name, category, unit, stock_quantity
      FROM products WHERE active = true ORDER BY category, name
    `,
  ])

  return c.json({
    date: dateStr,
    lots_received: lotsReceived,
    cuttings_raw: cuttingsRaw,
    cuttings: cuttingsAgg,
    sales: salesToday,
    current_stock: currentStock,
  })
})

// ── GET /stock/weekly-profitability ──────────────────────────────────────
stockRoutes.get('/weekly-profitability', async (c) => {
  const db = c.get('db')

  const fromRaw    = c.req.query('from')
  const toRaw      = c.req.query('to')
  const intervalRaw = c.req.query('interval') ?? 'week'
  const interval   = intervalRaw === 'month' ? 'month' : 'week'

  const now = new Date()
  const defaultFrom = new Date(now.getTime() - 56 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const fromDate = fromRaw ?? defaultFrom
  const toDate   = toRaw   ?? now.toISOString().slice(0, 10)

  // generate_series garantit une ligne par période même avec zéro données
  const step = interval === 'month' ? db`'1 month'::interval` : db`'1 week'::interval`

  const [rows, byCatRows] = await Promise.all([
    db`
      WITH period_series AS (
        SELECT date_trunc(${interval}, gs::timestamp)::date AS period_start
        FROM generate_series(${fromDate}::date, ${toDate}::date, ${step}) AS gs
        GROUP BY 1
      ),
      sales_agg AS (
        SELECT date_trunc(${interval}, created_at)::date AS period_start,
               COALESCE(SUM(total), 0)::numeric AS total_revenue
        FROM sales
        WHERE created_at::date BETWEEN ${fromDate}::date AND ${toDate}::date
        GROUP BY 1
      ),
      lots_agg AS (
        SELECT date_trunc(${interval}, created_at)::date AS period_start,
               COALESCE(SUM(carcass_weight * purchase_price_per_kg), 0)::numeric AS total_cost,
               COALESCE(SUM(carcass_weight), 0)::numeric AS total_kg
        FROM meat_lots
        WHERE created_at::date BETWEEN ${fromDate}::date AND ${toDate}::date
          AND purchase_price_per_kg > 0
        GROUP BY 1
      ),
      exp_agg AS (
        SELECT date_trunc(${interval}, date_recorded::timestamp)::date AS period_start,
               COALESCE(SUM(amount), 0)::numeric AS charges
        FROM operating_expenses
        WHERE date_recorded BETWEEN ${fromDate}::date AND ${toDate}::date
        GROUP BY 1
      )
      SELECT
        ps.period_start                                                        AS week_start,
        COALESCE(s.total_revenue, 0)                                           AS total_revenue,
        COALESCE(l.total_cost, 0)                                              AS total_cost,
        COALESCE(l.total_kg, 0)                                                AS total_kg,
        COALESCE(e.charges, 0)                                                 AS charges,
        COALESCE(s.total_revenue, 0) - COALESCE(l.total_cost, 0)              AS profit,
        COALESCE(s.total_revenue, 0) - COALESCE(l.total_cost, 0) - COALESCE(e.charges, 0) AS net_profit
      FROM period_series ps
      LEFT JOIN sales_agg s ON s.period_start = ps.period_start
      LEFT JOIN lots_agg  l ON l.period_start  = ps.period_start
      LEFT JOIN exp_agg   e ON e.period_start  = ps.period_start
      ORDER BY ps.period_start
    `,
    db`
      SELECT animal_type,
             COALESCE(SUM(carcass_weight * purchase_price_per_kg), 0)::numeric AS cost,
             COALESCE(SUM(carcass_weight), 0)::numeric AS kg
      FROM meat_lots
      WHERE created_at::date BETWEEN ${fromDate}::date AND ${toDate}::date
        AND purchase_price_per_kg > 0
      GROUP BY animal_type
      ORDER BY cost DESC
    `,
  ])

  const totalRevenue  = rows.reduce((s: number, w: any) => s + Number(w.total_revenue), 0)
  const totalCost     = rows.reduce((s: number, w: any) => s + Number(w.total_cost), 0)
  const totalCharges  = rows.reduce((s: number, w: any) => s + Number(w.charges), 0)
  const grossProfit   = totalRevenue - totalCost
  const netProfit     = grossProfit - totalCharges

  return c.json({
    weeks:          rows,
    by_category:    byCatRows,
    all_charges:    totalCharges,
    period_charges: totalCharges,
    gross_profit:   grossProfit,
    net_profit:     netProfit,
    from: fromDate,
    to:   toDate,
    interval,
  })
})

// ── DELETE /stock/movements/:id ──────────────────────────────────────────
stockRoutes.delete('/movements/:id', requireRole('admin', 'manager', 'employee'), async (c) => {
  const db = c.get('db')
  const [mvt] = await db`SELECT * FROM stock_movements WHERE id = ${c.req.param('id')}`
  if (!mvt) throw Errors.notFound('Mouvement de stock')

  // Inverser le mouvement sur le stock du produit
  const qty = Number(mvt.quantity)
  if (qty > 0) {
    await db`SELECT decrement_stock(${mvt.product_id}::uuid, ${qty}::numeric)`
  } else if (qty < 0) {
    await db`SELECT increment_stock(${mvt.product_id}::uuid, ${Math.abs(qty)}::numeric)`
  }

  await db`DELETE FROM stock_movements WHERE id = ${c.req.param('id')}`
  return c.json({ success: true })
})

// ── POST /stock/adjustment ────────────────────────────────────────────────
stockRoutes.post('/adjustment', requireRole('admin', 'manager', 'employee'), zValidator('json', StockAdjustmentSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const { product_id, movement_type, quantity, note } = c.req.valid('json')

  const [product] = await db`SELECT id, name, stock_quantity FROM products WHERE id = ${product_id}`
  if (!product) throw Errors.notFound('Produit')

  const isDeduction = ['out', 'loss'].includes(movement_type)
  if (isDeduction && (product.stock_quantity as number) < quantity) {
    throw Errors.insufficientStock(product.name as string)
  }

  if (isDeduction) {
    await db`SELECT decrement_stock(${product_id}::uuid, ${quantity}::numeric)`
  } else {
    await db`SELECT increment_stock(${product_id}::uuid, ${quantity}::numeric)`
  }

  const signedQty = isDeduction ? -quantity : quantity
  const [movement] = await db`
    INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
    VALUES (${product_id}, ${movement_type}, ${signedQty}, ${note ?? null}, ${user.id})
    RETURNING *
  `

  const [updatedProduct] = await db`SELECT id, name, stock_quantity FROM products WHERE id = ${product_id}`
  return c.json({ movement, product: updatedProduct }, 201)
})
