import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import {
  CreatePurchaseOrderSchema,
  UpdatePurchaseOrderSchema,
  ReceivePurchaseOrderSchema,
  PaginationSchema,
} from '../schemas/index.js'
import { InventoryService } from '../services/inventory.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const purchaseOrdersRoutes = new Hono<AppContext>()
purchaseOrdersRoutes.use('*', requireAuth)

// ── GET /purchase-orders ──────────────────────────────────────────────────
purchaseOrdersRoutes.get('/', zValidator('query', PaginationSchema), async (c) => {
  const db = c.get('db')
  const { page, limit } = c.req.valid('query')
  const offset = (page - 1) * limit
  const status = c.req.query('status')
  const supplier_id = c.req.query('supplier_id')

  const filters = []
  if (status) filters.push(db`po.status = ${status}`)
  if (supplier_id) filters.push(db`po.supplier_id = ${supplier_id}::uuid`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT po.*, json_build_object('id', s.id, 'name', s.name) AS suppliers,
      COUNT(*) OVER() AS _total
    FROM purchase_orders po
    LEFT JOIN suppliers s ON s.id = po.supplier_id
    ${where}
    ORDER BY po.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /purchase-orders/:id ──────────────────────────────────────────────
purchaseOrdersRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [po] = await db`SELECT * FROM purchase_orders WHERE id = ${c.req.param('id')}`
  if (!po) throw Errors.notFound('Bon de commande')

  const [supplier, items] = await Promise.all([
    db`SELECT * FROM suppliers WHERE id = ${po.supplier_id}`,
    db`SELECT * FROM purchase_order_items WHERE purchase_order_id = ${po.id}`,
  ])

  return c.json({ ...po, suppliers: supplier[0] ?? null, purchase_order_items: items })
})

// ── POST /purchase-orders ─────────────────────────────────────────────────
purchaseOrdersRoutes.post('/', requireRole('admin', 'manager'), zValidator('json', CreatePurchaseOrderSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')
  const total = body.items.reduce((s, i) => s + i.quantity * i.unit_price, 0)

  const [po] = await db`
    INSERT INTO purchase_orders (supplier_id, reference, status, total, expected_at, note, created_by)
    VALUES (${body.supplier_id}, ${body.reference ?? null}, 'draft', ${total}, ${body.expected_at ?? null}, ${body.note ?? null}, ${user.id})
    RETURNING *
  `
  if (!po) throw Errors.internal('Erreur création bon de commande')

  const items = body.items.map((item) => ({
    purchase_order_id: po.id,
    product_id: item.product_id,
    product_name: item.product_name,
    quantity: item.quantity,
    received_quantity: 0,
    unit_price: item.unit_price,
    subtotal: item.quantity * item.unit_price,
    unit: item.unit,
  }))

  try {
    await db`INSERT INTO purchase_order_items ${db(items)}`
  } catch {
    await db`DELETE FROM purchase_orders WHERE id = ${po.id}`
    throw Errors.internal('Erreur création articles BC')
  }

  return c.json({ ...po, items }, 201)
})

// ── PUT /purchase-orders/:id ──────────────────────────────────────────────
purchaseOrdersRoutes.put('/:id', requireRole('admin', 'manager'), zValidator('json', UpdatePurchaseOrderSchema), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')
  const body = c.req.valid('json')

  const [current] = await db`SELECT status FROM purchase_orders WHERE id = ${id}`
  if (!current) throw Errors.notFound('Bon de commande')
  if (body.status === 'received') throw Errors.badRequest('Utilisez POST /receive pour réceptionner un BC')

  const update: Record<string, unknown> = { ...body }
  if (body.status === 'ordered') update.ordered_at = new Date().toISOString()

  const [data] = await db`UPDATE purchase_orders SET ${db(update)} WHERE id = ${id} RETURNING *`
  return c.json(data)
})

// ── POST /purchase-orders/:id/receive ─────────────────────────────────────
purchaseOrdersRoutes.post('/:id/receive', requireRole('admin', 'manager'), zValidator('json', ReceivePurchaseOrderSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const id = c.req.param('id')
  const body = c.req.valid('json')

  const [po] = await db`SELECT * FROM purchase_orders WHERE id = ${id}`
  if (!po) throw Errors.notFound('Bon de commande')
  if (po.status === 'received') throw Errors.conflict('Ce bon de commande est déjà réceptionné')
  if (po.status === 'cancelled') throw Errors.conflict('Bon de commande annulé')

  const existingItems = await db`SELECT * FROM purchase_order_items WHERE purchase_order_id = ${id}`

  for (const recv of body.items) {
    await db`UPDATE purchase_order_items SET received_quantity = ${recv.received_quantity} WHERE id = ${recv.id}`
  }

  const inventory = new InventoryService(db)
  const stockItems = body.items.map((recv) => {
    const item = existingItems.find((i: any) => i.id === recv.id)
    return {
      product_id: (item as any)?.product_id ?? '',
      product_name: (item as any)?.product_name ?? '',
      quantity: recv.received_quantity,
    }
  }).filter((i) => i.product_id && i.quantity > 0)

  await inventory.receiveStock(stockItems, id, user.id)

  const [data] = await db`
    UPDATE purchase_orders SET status = 'received', received_at = NOW()
    WHERE id = ${id}
    RETURNING *
  `
  return c.json({ success: true, purchase_order: data })
})
