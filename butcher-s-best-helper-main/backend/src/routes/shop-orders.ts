import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'
import { parseSaleDate } from '../lib/utils.js'
import { requireAuth } from '../middleware/auth.js'

const CreateOrderSchema = z.object({
  customer_name: z.string().optional(),
  customer_phone: z.string().optional(),
  customer_id: z.string().uuid().nullish(),
  note: z.string().optional(),
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money', 'card', 'transfer']).default('cash'),
  sale_date: z.string().optional(),
  items: z.array(z.object({
    product_id: z.string().uuid().nullish(),
    product_name: z.string().min(1),
    unit: z.string().default('kg'),
    quantity: z.number().positive(),
    unit_price: z.number().positive(),
  })).min(1),
})

export const shopOrdersRoutes = new Hono<AppContext>()
shopOrdersRoutes.use('*', requireAuth)

// ── GET /shop-orders ──────────────────────────────────────────────────────────
shopOrdersRoutes.get('/', async (c) => {
  const db = c.get('db')
  const status = c.req.query('status') ?? 'pending'

  const orders = await db`
    SELECT o.*,
      COALESCE(
        json_agg(json_build_object(
          'id', oi.id,
          'product_id', oi.product_id,
          'product_name', oi.product_name,
          'unit', oi.unit,
          'quantity', oi.quantity,
          'unit_price', oi.unit_price,
          'subtotal', oi.subtotal
        )) FILTER (WHERE oi.id IS NOT NULL), '[]'
      ) AS items
    FROM shop_orders o
    LEFT JOIN shop_order_items oi ON oi.order_id = o.id
    WHERE o.status = ${status}
    GROUP BY o.id
    ORDER BY o.created_at DESC
  `
  return c.json(orders)
})

// ── POST /shop-orders ─────────────────────────────────────────────────────────
shopOrdersRoutes.post('/', zValidator('json', CreateOrderSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const total = body.items.reduce((s, i) => s + i.quantity * i.unit_price, 0)

  // Trouver ou créer le client si un nom est fourni
  let customerId: string | null = body.customer_id ?? null
  let customerName: string | null = body.customer_name ?? null
  if (!customerId && customerName) {
    // Chercher par téléphone d'abord, puis par nom exact
    const [existing] = body.customer_phone
      ? await db`SELECT id, full_name FROM customers WHERE phone = ${body.customer_phone} OR whatsapp = ${body.customer_phone} LIMIT 1`
      : await db`SELECT id, full_name FROM customers WHERE full_name ILIKE ${customerName} LIMIT 1`

    if (existing) {
      customerId = existing.id as string
      customerName = existing.full_name as string
    } else {
      // Créer un nouveau client
      const [newCustomer] = await db`
        INSERT INTO customers (full_name, phone, whatsapp)
        VALUES (${customerName}, ${body.customer_phone ?? null}, ${body.customer_phone ?? null})
        RETURNING id, full_name
      `
      customerId = newCustomer.id as string
      customerName = newCustomer.full_name as string
    }
  }

  const [{ next_num }] = await db`
    SELECT COALESCE(MAX(order_number), 0) + 1 AS next_num
    FROM shop_orders
    WHERE created_at >= CURRENT_DATE
  `

  const [order] = await db`
    INSERT INTO shop_orders (order_number, customer_name, customer_phone, customer_id, note, total, payment_method, created_by, sale_date)
    VALUES (${next_num}, ${customerName}, ${body.customer_phone ?? null}, ${customerId}, ${body.note ?? null}, ${total}, ${body.payment_method}, ${user.id},
            ${body.sale_date ? parseSaleDate(body.sale_date) : null})
    RETURNING *
  `

  const items = body.items.map((item) => ({
    order_id: order.id,
    product_id: item.product_id ?? null,
    product_name: item.product_name,
    unit: item.unit ?? 'kg',
    quantity: item.quantity,
    unit_price: item.unit_price,
    subtotal: item.quantity * item.unit_price,
  }))

  await db`INSERT INTO shop_order_items ${db(items)}`
  return c.json({ ...order, items }, 201)
})

// ── DELETE /shop-orders/:id ───────────────────────────────────────────────────
shopOrdersRoutes.delete('/:id', async (c) => {
  const db = c.get('db')
  const [order] = await db`DELETE FROM shop_orders WHERE id = ${c.req.param('id')} AND status = 'pending' RETURNING id`
  if (!order) throw Errors.notFound('Commande')
  return c.json({ success: true })
})

// ── POST /shop-orders/:id/checkout ────────────────────────────────────────────
shopOrdersRoutes.post('/:id/checkout', zValidator('json', z.object({
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money', 'card', 'transfer']).optional(),
  sale_date: z.string().optional(),
})), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const orderId = c.req.param('id')
  const { payment_method, sale_date } = c.req.valid('json')

  const [order] = await db`
    SELECT o.*,
      COALESCE(json_agg(json_build_object(
        'product_id', oi.product_id,
        'product_name', oi.product_name,
        'unit', oi.unit,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'subtotal', oi.subtotal
      )) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
    FROM shop_orders o
    LEFT JOIN shop_order_items oi ON oi.order_id = o.id
    WHERE o.id = ${orderId}
    GROUP BY o.id
  `
  if (!order) throw Errors.notFound('Commande')
  if (order.status === 'paid') throw Errors.badRequest('Commande déjà encaissée')
  if (order.status === 'cancelled') throw Errors.badRequest('Commande annulée')

  const pm = payment_method ?? (order.payment_method as string)
  // Date choisie à l'encaissement, sinon celle saisie avec la commande (coupure de courant)
  const saleDate = parseSaleDate(sale_date ?? (order.sale_date ? new Date(order.sale_date as string).toISOString() : undefined))
  const items = order.items as Array<{
    product_id: string | null
    product_name: string
    unit: string
    quantity: number
    unit_price: number
    subtotal: number
  }>

  // Si la commande vient du module shawarma (note commence par '🥙 Shawarma'), on la tag 'shawarma'
  const saleSource = (order.note as string | null)?.startsWith('🥙 Shawarma') ? 'shawarma' : 'pos'

  const sale = await db.begin(async (tx) => {
    const [sale] = await tx`
      INSERT INTO sales (cashier_id, total, discount, payment_method, points_used, points_earned, source, created_at)
      VALUES (${user.id}, ${Number(order.total)}, 0, ${pm}, 0, 0, ${saleSource}, ${saleDate})
      RETURNING *
    `
    if (Number(order.total) > 0) {
      await tx`INSERT INTO sale_payments (sale_id, payment_method, amount) VALUES (${sale.id}, ${pm}, ${Number(order.total)})`
    }

    const saleItems = items.map((item) => ({
      sale_id: sale.id,
      product_id: item.product_id ?? null,
      product_name: item.product_name,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      subtotal: Number(item.subtotal),
    }))
    await tx`INSERT INTO sale_items ${tx(saleItems)}`

    for (const item of items) {
      if (!item.product_id) continue
      await tx`
        UPDATE products SET stock_quantity = stock_quantity - ${Number(item.quantity)}, updated_at = NOW()
        WHERE id = ${item.product_id}
      `
      await tx`
        INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
        VALUES (${item.product_id}, 'sale', ${Number(item.quantity)}, ${'Commande gérant #' + order.order_number}, ${user.id})
      `
    }

    await tx`
      UPDATE shop_orders SET status = 'paid', payment_method = ${pm}, sale_id = ${sale.id}, updated_at = NOW()
      WHERE id = ${orderId}
    `
    return sale
  })

  return c.json({ sale_id: sale.id, order_number: order.order_number, success: true })
})
