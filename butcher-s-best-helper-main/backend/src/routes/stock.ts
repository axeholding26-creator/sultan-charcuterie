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

// ── POST /stock/adjustment ────────────────────────────────────────────────
stockRoutes.post('/adjustment', requireRole('admin', 'manager'), zValidator('json', StockAdjustmentSchema), async (c) => {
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
