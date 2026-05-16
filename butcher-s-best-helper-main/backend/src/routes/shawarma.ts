import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'

const CreateMenuItemSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  category: z.enum(['shawarma', 'assiette', 'boisson', 'autre']).default('shawarma'),
  price: z.number().positive(),
  available: z.boolean().default(true),
  product_id: z.string().uuid().nullish(),
})

const UpdateMenuItemSchema = CreateMenuItemSchema.partial()

const CreateOrderSchema = z.object({
  customer_name: z.string().optional(),
  items: z.array(z.object({
    menu_item_id: z.string().uuid(),
    name: z.string(),
    quantity: z.number().int().positive(),
    unit_price: z.number().positive(),
  })).min(1),
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money']).default('cash'),
  note: z.string().optional(),
})

const UpdateOrderSchema = z.object({
  status: z.enum(['pending', 'preparing', 'ready', 'delivered', 'cancelled']),
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money']).optional(),
})

export const shawarmaRoutes = new Hono<AppContext>()
shawarmaRoutes.use('*', requireAuth)

// ── GET /shawarma/menu ────────────────────────────────────────────────────
shawarmaRoutes.get('/menu', async (c) => {
  const db = c.get('db')
  const data = await db`
    SELECT m.*, p.name AS product_name
    FROM shawarma_menu m
    LEFT JOIN products p ON p.id = m.product_id
    ORDER BY m.category, m.name
  `
  return c.json(data)
})

// ── POST /shawarma/menu ───────────────────────────────────────────────────
shawarmaRoutes.post('/menu', zValidator('json', CreateMenuItemSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [item] = await db`INSERT INTO shawarma_menu ${db(body)} RETURNING *`
  return c.json(item, 201)
})

// ── PUT /shawarma/menu/:id ────────────────────────────────────────────────
shawarmaRoutes.put('/menu/:id', zValidator('json', UpdateMenuItemSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [item] = await db`UPDATE shawarma_menu SET ${db(body)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!item) throw Errors.notFound('Article menu')
  return c.json(item)
})

// ── DELETE /shawarma/menu/:id ─────────────────────────────────────────────
shawarmaRoutes.delete('/menu/:id', async (c) => {
  const db = c.get('db')
  const [item] = await db`DELETE FROM shawarma_menu WHERE id = ${c.req.param('id')} RETURNING id`
  if (!item) throw Errors.notFound('Article menu')
  return c.json({ success: true })
})

// ── GET /shawarma/orders ──────────────────────────────────────────────────
shawarmaRoutes.get('/orders', async (c) => {
  const db = c.get('db')
  const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10)
  const from = `${date}T00:00:00`
  const to = `${date}T23:59:59`

  const orders = await db`
    SELECT o.*,
      COALESCE(
        json_agg(json_build_object(
          'id', oi.id, 'name', oi.name, 'quantity', oi.quantity,
          'unit_price', oi.unit_price, 'subtotal', oi.subtotal
        )) FILTER (WHERE oi.id IS NOT NULL), '[]'
      ) AS items
    FROM shawarma_orders o
    LEFT JOIN shawarma_order_items oi ON oi.order_id = o.id
    WHERE o.created_at >= ${from} AND o.created_at <= ${to}
    GROUP BY o.id
    ORDER BY o.created_at DESC
  `
  return c.json(orders)
})

// ── POST /shawarma/orders ─────────────────────────────────────────────────
shawarmaRoutes.post('/orders', zValidator('json', CreateOrderSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const total = body.items.reduce((s, i) => s + i.quantity * i.unit_price, 0)

  const [{ next_num }] = await db`
    SELECT COALESCE(MAX(order_number), 0) + 1 AS next_num
    FROM shawarma_orders
    WHERE created_at >= CURRENT_DATE
  `

  const [order] = await db`
    INSERT INTO shawarma_orders (order_number, customer_name, total, payment_method, note, created_by)
    VALUES (${next_num}, ${body.customer_name ?? null}, ${total}, ${body.payment_method}, ${body.note ?? null}, ${user.id})
    RETURNING *
  `

  const orderItems = body.items.map((item) => ({
    order_id: order.id,
    menu_item_id: item.menu_item_id,
    name: item.name,
    quantity: item.quantity,
    unit_price: item.unit_price,
    subtotal: item.quantity * item.unit_price,
  }))

  await db`INSERT INTO shawarma_order_items ${db(orderItems)}`
  return c.json({ ...order, items: orderItems }, 201)
})

// ── PUT /shawarma/orders/:id ──────────────────────────────────────────────
shawarmaRoutes.put('/orders/:id', zValidator('json', UpdateOrderSchema), async (c) => {
  const db = c.get('db')
  const { status, payment_method } = c.req.valid('json')
  const updates: Record<string, unknown> = { status }
  if (payment_method) updates.payment_method = payment_method
  const [order] = await db`UPDATE shawarma_orders SET ${db(updates)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!order) throw Errors.notFound('Commande')
  return c.json(order)
})

// ── POST /shawarma/orders/:id/checkout ───────────────────────────────────
// Encaisse la commande : crée un vrai sale + déstock les produits liés
shawarmaRoutes.post('/orders/:id/checkout', zValidator('json', z.object({
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money']).optional(),
})), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const orderId = c.req.param('id')
  const { payment_method } = c.req.valid('json')

  const [order] = await db`
    SELECT o.*,
      COALESCE(json_agg(json_build_object(
        'menu_item_id', oi.menu_item_id,
        'name', oi.name,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'subtotal', oi.subtotal
      )) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
    FROM shawarma_orders o
    LEFT JOIN shawarma_order_items oi ON oi.order_id = o.id
    WHERE o.id = ${orderId}
    GROUP BY o.id
  `
  if (!order) throw Errors.notFound('Commande')
  if (order.status === 'delivered') throw Errors.badRequest('Commande déjà encaissée')
  if (order.status === 'cancelled') throw Errors.badRequest('Commande annulée')

  const pm = payment_method ?? (order.payment_method as string)
  const items = order.items as Array<{ menu_item_id: string; name: string; quantity: number; unit_price: number; subtotal: number }>

  // Récupérer les produits liés aux articles du menu
  const menuItemIds = items.map((i) => i.menu_item_id)
  const menuLinks = menuItemIds.length > 0
    ? await db`SELECT id, product_id FROM shawarma_menu WHERE id = ANY(${menuItemIds})`
    : []
  const productMap = new Map((menuLinks as any[]).map((m) => [m.id, m.product_id]))

  const sale = await db.begin(async (tx) => {
    // Créer la vente dans la table principale
    const [sale] = await tx`
      INSERT INTO sales (cashier_id, total, discount, payment_method, points_used, points_earned)
      VALUES (${user.id}, ${Number(order.total)}, 0, ${pm}, 0, 0)
      RETURNING *
    `

    // Créer les sale_items
    const saleItems = items.map((item) => ({
      sale_id: sale.id,
      product_id: productMap.get(item.menu_item_id) ?? null,
      product_name: item.name,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      subtotal: Number(item.subtotal),
    }))
    await tx`INSERT INTO sale_items ${tx(saleItems)}`

    // Déduire le stock des produits liés
    for (const item of items) {
      const productId = productMap.get(item.menu_item_id)
      if (!productId) continue
      await tx`UPDATE products SET stock_quantity = stock_quantity - ${Number(item.quantity)}, updated_at = NOW() WHERE id = ${productId}`
      await tx`
        INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
        VALUES (${productId}, 'sale', ${Number(item.quantity)}, ${'Vente shawarma #' + order.order_number}, ${user.id})
      `
    }

    // Marquer la commande comme livrée
    await tx`UPDATE shawarma_orders SET status = 'delivered', payment_method = ${pm} WHERE id = ${orderId}`

    return sale
  })

  return c.json({ sale_id: sale.id, success: true })
})

// ── DELETE /shawarma/orders/:id ───────────────────────────────────────────
shawarmaRoutes.delete('/orders/:id', async (c) => {
  const db = c.get('db')
  const [order] = await db`DELETE FROM shawarma_orders WHERE id = ${c.req.param('id')} RETURNING id`
  if (!order) throw Errors.notFound('Commande')
  return c.json({ success: true })
})

// ── GET /shawarma/summary ─────────────────────────────────────────────────
shawarmaRoutes.get('/summary', async (c) => {
  const db = c.get('db')
  const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10)
  const from = `${date}T00:00:00`
  const to = `${date}T23:59:59`

  const orders = await db`
    SELECT total, payment_method, status FROM shawarma_orders
    WHERE created_at >= ${from} AND created_at <= ${to}
  `

  const active = orders.filter((o: any) => o.status !== 'cancelled')
  const totalRevenue = active.reduce((s: number, o: any) => s + Number(o.total), 0)
  const byPayment: Record<string, number> = {}
  for (const o of active) {
    byPayment[(o as any).payment_method] = (byPayment[(o as any).payment_method] ?? 0) + Number((o as any).total)
  }

  return c.json({ date, total_orders: active.length, total_revenue: totalRevenue, by_payment_method: byPayment })
})
