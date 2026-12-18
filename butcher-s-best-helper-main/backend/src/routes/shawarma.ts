import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'
import { nowWAT, parseSaleDate } from '../lib/utils.js'
import { requireAuth } from '../middleware/auth.js'
import {
  CreateShawarmaEntrySchema,
  UpdateShawarmaEntrySchema,
  ShawarmaEntriesQuerySchema,
  ShawarmaEntryStatsQuerySchema,
} from '../schemas/index.js'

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
  sale_date: z.string().optional(),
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
  const fromQ = c.req.query('from')
  const toQ   = c.req.query('to')
  const date  = c.req.query('date') ?? nowWAT().slice(0, 10)
  const from  = fromQ ?? `${date}T00:00:00+01:00`
  const to    = toQ   ?? `${date}T23:59:59.999+01:00`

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
  // Saisie différée : la date est mémorisée et reprise à l'encaissement (stand ou caisse)
  const saleDate = body.sale_date ? parseSaleDate(body.sale_date) : null

  const [{ next_num }] = await db`
    SELECT COALESCE(MAX(order_number), 0) + 1 AS next_num
    FROM shawarma_orders
    WHERE created_at >= CURRENT_DATE
  `

  const [order] = await db`
    INSERT INTO shawarma_orders (order_number, customer_name, total, payment_method, note, created_by, sale_date)
    VALUES (${next_num}, ${body.customer_name ?? null}, ${total}, ${body.payment_method}, ${body.note ?? null}, ${user.id}, ${saleDate})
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
  const user = c.get('user')
  const orderId = c.req.param('id')
  const { status, payment_method } = c.req.valid('json')

  const [current] = await db`SELECT * FROM shawarma_orders WHERE id = ${orderId}`
  if (!current) throw Errors.notFound('Commande')

  const order = await db.begin(async (tx) => {
    const updates: Record<string, unknown> = { status }
    if (payment_method) updates.payment_method = payment_method
    const [order] = await tx`UPDATE shawarma_orders SET ${tx(updates)} WHERE id = ${orderId} RETURNING *`

    // Commande déjà encaissée : la vente (lue par la clôture de caisse) doit suivre
    const pmChanged = payment_method && payment_method !== current.payment_method
    if (current.status === 'delivered' && pmChanged) {
      const saleId = await findOrderSale(tx, current)
      if (saleId) {
        const [sale] = await tx`SELECT total, payment_method FROM sales WHERE id = ${saleId}`
        await tx`UPDATE sales SET payment_method = ${payment_method}, modified_count = modified_count + 1 WHERE id = ${saleId}`
        await tx`DELETE FROM sale_payments WHERE sale_id = ${saleId}`
        await tx`INSERT INTO sale_payments (sale_id, payment_method, amount) VALUES (${saleId}, ${payment_method}, ${Number(sale.total)})`
        await tx`
          INSERT INTO sale_modifications
            (sale_id, modified_by, reason, old_total, new_total, old_payment_method, new_payment_method, old_items, new_items)
          VALUES (
            ${saleId}, ${user.id}, ${'Changement mode de paiement — commande shawarma #' + current.order_number},
            ${Number(sale.total)}, ${Number(sale.total)}, ${String(sale.payment_method)}, ${payment_method},
            ${tx.json([])}, ${tx.json([])}
          )
        `
      }
    }
    return order
  })
  return c.json(order)
})

// Vente liée à une commande shawarma encaissée. Les commandes encaissées avant
// l'ajout de sale_id sont retrouvées par montant + mode + date la plus proche, puis liées.
async function findOrderSale(tx: any, order: any): Promise<string | null> {
  if (order.sale_id) return order.sale_id as string
  const [match] = await tx`
    SELECT s.id FROM sales s
    WHERE s.source = 'shawarma'
      AND s.total = ${Number(order.total)}
      AND s.payment_method = ${order.payment_method}
      AND s.created_at BETWEEN ${order.created_at}::timestamptz - INTERVAL '2 days' AND ${order.created_at}::timestamptz + INTERVAL '2 days'
      AND NOT EXISTS (SELECT 1 FROM shawarma_orders o WHERE o.sale_id = s.id)
    ORDER BY ABS(EXTRACT(EPOCH FROM (s.created_at - ${order.created_at}::timestamptz)))
    LIMIT 1
  `
  if (!match) return null
  await tx`UPDATE shawarma_orders SET sale_id = ${match.id} WHERE id = ${order.id}`
  return match.id as string
}

// ── POST /shawarma/orders/:id/checkout ───────────────────────────────────
// Encaisse la commande : crée un vrai sale + déstock les produits liés
shawarmaRoutes.post('/orders/:id/checkout', zValidator('json', z.object({
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money']).optional(),
  sale_date: z.string().optional(),
})), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const orderId = c.req.param('id')
  const { payment_method, sale_date } = c.req.valid('json')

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

  // Date choisie à l'encaissement, sinon celle saisie avec la commande
  const effectiveDate = sale_date ?? (order.sale_date ? new Date(order.sale_date as string).toISOString() : undefined)
  const saleDate = parseSaleDate(effectiveDate)
  const sale = await db.begin(async (tx) => {
    // Créer la vente dans la table principale (source = 'shawarma' pour la séparation en traçabilité)
    const [sale] = await tx`
      INSERT INTO sales (cashier_id, total, discount, payment_method, points_used, points_earned, source, created_at)
      VALUES (${user.id}, ${Number(order.total)}, 0, ${pm}, 0, 0, 'shawarma', ${saleDate})
      RETURNING *
    `

    // Enregistrer le moyen de paiement (nécessaire pour la clôture de caisse)
    await tx`
      INSERT INTO sale_payments (sale_id, payment_method, amount)
      VALUES (${sale.id}, ${pm}, ${Number(order.total)})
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
    // Saisie différée : la commande prend aussi la date de la vente (historique du stand cohérent)
    await tx`
      UPDATE shawarma_orders
      SET status = 'delivered', payment_method = ${pm}, sale_id = ${sale.id}
          ${effectiveDate ? tx`, created_at = ${saleDate}` : tx``}
      WHERE id = ${orderId}
    `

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

// ── GET /shawarma/entries/stats ───────────────────────────────────────────
shawarmaRoutes.get('/entries/stats', zValidator('query', ShawarmaEntryStatsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from: fromQ, to: toQ } = c.req.valid('query')
  const now   = new Date()
  const today = now.toISOString().slice(0, 10)

  let fromDate: string
  const toDate = toQ ?? today
  if (fromQ) {
    fromDate = fromQ
  } else {
    switch (period) {
      case 'today': fromDate = today; break
      case 'week':  fromDate = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10); break
      case 'year':  fromDate = `${now.getFullYear()}-01-01`; break
      default:      fromDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
    }
  }

  const [totals, salesRow] = await Promise.all([
    db`
      SELECT COUNT(*)::int AS cnt, COALESCE(SUM(total_cost), 0) AS total_cost
      FROM shawarma_entries
      WHERE entry_date >= ${fromDate}::date AND entry_date <= ${toDate}::date
    `,
    db`
      SELECT COALESCE(SUM(total), 0) AS total
      FROM sales
      WHERE source = 'shawarma'
        AND created_at::date >= ${fromDate}::date AND created_at::date <= ${toDate}::date
        AND flagged = false
    `,
  ])

  const totalCost   = Number((totals[0] as any)?.total_cost ?? 0)
  const totalCA     = Number((salesRow[0] as any)?.total ?? 0)
  const grossProfit = totalCA - totalCost
  const margin      = totalCA > 0 ? (grossProfit / totalCA) * 100 : 0

  return c.json({
    range:        { from: fromDate, to: toDate },
    cnt:          Number((totals[0] as any)?.cnt ?? 0),
    total_cost:   totalCost,
    total_ca:     totalCA,
    gross_profit: grossProfit,
    margin:       Math.round(margin * 10) / 10,
  })
})

// ── GET /shawarma/entries ─────────────────────────────────────────────────
shawarmaRoutes.get('/entries', zValidator('query', ShawarmaEntriesQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to, status } = c.req.valid('query')
  const offset = (page - 1) * limit
  const now    = new Date()
  const today  = now.toISOString().slice(0, 10)
  const fromDate = from ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  const toDate   = to ?? today

  const rows = await db`
    SELECT e.*,
      s.name AS supplier_name,
      COALESCE(
        json_agg(
          json_build_object(
            'id', ei.id,
            'product_name', ei.product_name,
            'quantity', ei.quantity,
            'unit', ei.unit,
            'purchase_price_per_unit', ei.purchase_price_per_unit,
            'line_total', ei.line_total,
            'expiry_date', ei.expiry_date
          ) ORDER BY ei.created_at
        ) FILTER (WHERE ei.id IS NOT NULL), '[]'
      ) AS items
    FROM shawarma_entries e
    LEFT JOIN suppliers s ON s.id = e.supplier_id
    LEFT JOIN shawarma_entry_items ei ON ei.entry_id = e.id
    WHERE e.entry_date >= ${fromDate}::date AND e.entry_date <= ${toDate}::date
      ${status ? db`AND e.status = ${status}` : db``}
    GROUP BY e.id, s.name
    ORDER BY e.entry_date DESC, e.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const [countRow] = await db`
    SELECT COUNT(*)::int AS total
    FROM shawarma_entries e
    WHERE e.entry_date >= ${fromDate}::date AND e.entry_date <= ${toDate}::date
      ${status ? db`AND e.status = ${status}` : db``}
  `

  return c.json({ data: rows, total: Number((countRow as any)?.total ?? 0), page, limit })
})

// ── POST /shawarma/entries ────────────────────────────────────────────────
shawarmaRoutes.post('/entries', zValidator('json', CreateShawarmaEntrySchema), async (c) => {
  const db   = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const totalCost = body.items.reduce((s, i) => s + i.quantity * i.purchase_price_per_unit, 0)

  const entry = await db.begin(async (tx) => {
    const [e] = await tx`
      INSERT INTO shawarma_entries (entry_code, entry_date, supplier_id, notes, total_cost, created_by)
      VALUES (${body.entry_code}, ${body.entry_date}, ${body.supplier_id ?? null}, ${body.notes ?? null}, ${totalCost}, ${user.id})
      RETURNING *
    `
    const items = body.items.map((item) => ({
      entry_id: e.id,
      product_name: item.product_name,
      quantity: item.quantity,
      unit: item.unit,
      purchase_price_per_unit: item.purchase_price_per_unit,
      line_total: item.quantity * item.purchase_price_per_unit,
      expiry_date: item.expiry_date ?? null,
    }))
    const insertedItems = await tx`INSERT INTO shawarma_entry_items ${tx(items)} RETURNING *`
    return { ...e, items: insertedItems }
  })

  return c.json(entry, 201)
})

// ── PUT /shawarma/entries/:id ─────────────────────────────────────────────
shawarmaRoutes.put('/entries/:id', zValidator('json', UpdateShawarmaEntrySchema), async (c) => {
  const db   = c.get('db')
  const id   = c.req.param('id')
  const body = c.req.valid('json')

  const [existing] = await db`SELECT id FROM shawarma_entries WHERE id = ${id}`
  if (!existing) throw Errors.notFound('Entrée')

  const entry = await db.begin(async (tx) => {
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (body.entry_code  !== undefined) updates.entry_code  = body.entry_code
    if (body.entry_date  !== undefined) updates.entry_date  = body.entry_date
    if (body.supplier_id !== undefined) updates.supplier_id = body.supplier_id
    if (body.status      !== undefined) updates.status      = body.status
    if (body.notes       !== undefined) updates.notes       = body.notes
    if (body.items !== undefined) {
      updates.total_cost = body.items.reduce((s, i) => s + i.quantity * i.purchase_price_per_unit, 0)
    }

    const [e] = await tx`UPDATE shawarma_entries SET ${tx(updates)} WHERE id = ${id} RETURNING *`

    let finalItems: unknown[]
    if (body.items !== undefined) {
      await tx`DELETE FROM shawarma_entry_items WHERE entry_id = ${id}`
      const items = body.items.map((item) => ({
        entry_id: id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit: item.unit,
        purchase_price_per_unit: item.purchase_price_per_unit,
        line_total: item.quantity * item.purchase_price_per_unit,
        expiry_date: item.expiry_date ?? null,
      }))
      finalItems = await tx`INSERT INTO shawarma_entry_items ${tx(items)} RETURNING *`
    } else {
      finalItems = await tx`SELECT * FROM shawarma_entry_items WHERE entry_id = ${id} ORDER BY created_at`
    }

    return { ...e, items: finalItems }
  })

  return c.json(entry)
})

// ── DELETE /shawarma/entries/:id ──────────────────────────────────────────
shawarmaRoutes.delete('/entries/:id', async (c) => {
  const db = c.get('db')
  const [e] = await db`DELETE FROM shawarma_entries WHERE id = ${c.req.param('id')} RETURNING id`
  if (!e) throw Errors.notFound('Entrée')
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
