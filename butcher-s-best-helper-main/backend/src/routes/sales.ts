import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { CreateSaleSchema, SalesQuerySchema } from '../schemas/index.js'
import { InventoryService } from '../services/inventory.js'
import { LoyaltyService } from '../services/loyalty.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { generateSaleNumber } from '../lib/utils.js'

export const salesRoutes = new Hono<AppContext>()
salesRoutes.use('*', requireAuth)

// ── GET /sales ────────────────────────────────────────────────────────────
salesRoutes.get('/', zValidator('query', SalesQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to, payment_method, customer_id, cashier_id } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = []
  if (from) filters.push(db`s.created_at >= ${from}`)
  if (to) filters.push(db`s.created_at <= ${to}`)
  if (payment_method) filters.push(db`s.payment_method = ${payment_method}`)
  if (customer_id) filters.push(db`s.customer_id = ${customer_id}::uuid`)
  if (cashier_id) filters.push(db`s.cashier_id = ${cashier_id}::uuid`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT
      s.*,
      json_build_object('id', c.id, 'full_name', c.full_name, 'phone', c.phone) AS customers,
      COALESCE(
        json_agg(
          json_build_object('id', si.id, 'product_name', si.product_name, 'quantity', si.quantity, 'unit_price', si.unit_price, 'subtotal', si.subtotal, 'lot_id', si.lot_id)
        ) FILTER (WHERE si.id IS NOT NULL), '[]'
      ) AS sale_items,
      COUNT(*) OVER() AS _total
    FROM sales s
    LEFT JOIN customers c ON c.id = s.customer_id
    LEFT JOIN sale_items si ON si.sale_id = s.id
    ${where}
    GROUP BY s.id, c.id
    ORDER BY s.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /sales/summary/daily ──────────────────────────────────────────────
salesRoutes.get('/summary/daily', async (c) => {
  const db = c.get('db')
  const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10)
  const from = `${date}T00:00:00`
  const to = `${date}T23:59:59`

  const sales = await db`
    SELECT total, discount, payment_method, points_earned, points_used
    FROM sales
    WHERE created_at >= ${from} AND created_at <= ${to}
  `

  const byPayment: Record<string, number> = {}
  let totalRevenue = 0, totalDiscount = 0, totalPointsAwarded = 0, totalPointsRedeemed = 0

  for (const s of sales) {
    totalRevenue += Number(s.total)
    totalDiscount += Number(s.discount)
    totalPointsAwarded += Number(s.points_earned)
    totalPointsRedeemed += Number(s.points_used)
    byPayment[s.payment_method as string] = (byPayment[s.payment_method as string] ?? 0) + Number(s.total)
  }

  return c.json({
    date,
    transaction_count: sales.length,
    total_revenue: totalRevenue,
    total_discount: totalDiscount,
    total_points_awarded: totalPointsAwarded,
    total_points_redeemed: totalPointsRedeemed,
    by_payment_method: byPayment,
  })
})

// ── GET /sales/:id ────────────────────────────────────────────────────────
salesRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [sale] = await db`
    SELECT s.*,
      json_build_object('id', cu.id, 'full_name', cu.full_name, 'phone', cu.phone, 'loyalty_points', cu.loyalty_points) AS customers,
      COALESCE(
        json_agg(
          json_build_object(
            'id', si.id, 'product_name', si.product_name, 'quantity', si.quantity,
            'unit_price', si.unit_price, 'subtotal', si.subtotal, 'lot_id', si.lot_id,
            'unit', p.unit
          )
        ) FILTER (WHERE si.id IS NOT NULL), '[]'
      ) AS sale_items
    FROM sales s
    LEFT JOIN customers cu ON cu.id = s.customer_id
    LEFT JOIN sale_items si ON si.sale_id = s.id
    LEFT JOIN products p ON p.id = si.product_id
    WHERE s.id = ${c.req.param('id')}
    GROUP BY s.id, cu.id
  `
  if (!sale) throw Errors.notFound('Vente')
  return c.json(sale)
})

// ── POST /sales ───────────────────────────────────────────────────────────
salesRoutes.post('/', zValidator('json', CreateSaleSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const [settings] = await db`SELECT * FROM shop_settings LIMIT 1`
  if (!settings) throw Errors.internal('Paramètres boutique introuvables')

  const inventory = new InventoryService(db)
  const loyalty = new LoyaltyService(db, settings as any)

  const productMap = await inventory.validateStock(body.items)

  let loyaltyDiscount = 0
  if (body.points_used > 0) {
    if (!body.customer_id) throw Errors.badRequest('Client requis pour utiliser des points')
    const currentPoints = await loyalty.getCustomerPoints(body.customer_id)
    if (currentPoints < body.points_used) throw Errors.insufficientPoints()
    loyaltyDiscount = loyalty.calculatePointsValue(body.points_used)
  }

  const subtotal = body.items.reduce((s, i) => s + i.quantity * i.unit_price, 0)
  const totalDiscount = body.discount + loyaltyDiscount
  const total = Math.max(0, subtotal - totalDiscount)

  // Tout dans une transaction — si quoi que ce soit échoue, aucune donnée n'est persistée
  const { sale, saleItems, customer, pointsEarned } = await db.begin(async (tx) => {
    const txInventory = new InventoryService(tx as any)
    const txLoyalty = new LoyaltyService(tx as any, settings as any)

    const [sale] = await tx`
      INSERT INTO sales (cashier_id, customer_id, total, discount, payment_method, points_used, points_earned)
      VALUES (${user.id}, ${body.customer_id ?? null}, ${total}, ${totalDiscount}, ${body.payment_method}, ${body.points_used}, 0)
      RETURNING *
    `
    if (!sale) throw Errors.internal('Erreur enregistrement vente')

    const saleItems = body.items.map((item) => ({
      sale_id: sale.id,
      product_id: item.product_id,
      product_name: productMap.get(item.product_id)!.name,
      quantity: item.quantity,
      unit_price: item.unit_price,
      subtotal: item.quantity * item.unit_price,
      lot_id: item.lot_id ?? null,
    }))

    await tx`INSERT INTO sale_items ${tx(saleItems)}`
    await txInventory.deductStock(body.items, sale.id as string, user.id)

    const pointsEarned = body.customer_id ? txLoyalty.calculatePointsEarned(total) : 0
    if (body.customer_id) {
      if (body.points_used > 0) await txLoyalty.redeemPoints(body.customer_id, body.points_used)
      if (pointsEarned > 0) await txLoyalty.awardPoints(body.customer_id, sale.id as string, pointsEarned)
      await tx`
        UPDATE customers
        SET total_spent = total_spent + ${total}, visits_count = visits_count + 1, last_visit_at = NOW()
        WHERE id = ${body.customer_id}
      `
    }

    await tx`UPDATE sales SET points_earned = ${pointsEarned} WHERE id = ${sale.id}`

    let customer = null
    if (body.customer_id) {
      const [c] = await tx`SELECT id, full_name, phone, loyalty_points FROM customers WHERE id = ${body.customer_id}`
      customer = c
    }

    return { sale, saleItems, customer, pointsEarned }
  })

  const createdAt = sale.created_at instanceof Date ? sale.created_at.toISOString() : String(sale.created_at)

  return c.json(
    {
      sale: { ...sale, points_earned: pointsEarned, items: saleItems },
      customer,
      loyalty_earned: pointsEarned,
      receipt: {
        sale_id: sale.id,
        sale_number: generateSaleNumber(createdAt, sale.id as string),
        shop: {
          shop_name: settings.shop_name,
          phone: settings.phone,
          address: settings.address,
          whatsapp: settings.whatsapp,
        },
        items: saleItems.map((si) => ({
          name: si.product_name,
          quantity: si.quantity,
          unit: productMap.get(si.product_id)?.unit ?? '',
          unit_price: si.unit_price,
          subtotal: si.subtotal,
        })),
        subtotal,
        discount: body.discount,
        loyalty_discount: loyaltyDiscount,
        total,
        payment_method: body.payment_method,
        points_used: body.points_used,
        points_earned: pointsEarned,
        customer_name: (customer as any)?.full_name ?? null,
        customer_points_after: (customer as any)?.loyalty_points ?? null,
        created_at: createdAt,
      },
    },
    201,
  )
})

// ── DELETE /sales/:id ─────────────────────────────────────────────────────
salesRoutes.delete('/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const saleId = c.req.param('id')

  const [sale] = await db`
    SELECT s.*, COALESCE(json_agg(json_build_object('product_id', si.product_id, 'quantity', si.quantity)) FILTER (WHERE si.id IS NOT NULL), '[]') AS sale_items
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    WHERE s.id = ${saleId}
    GROUP BY s.id
  `
  if (!sale) throw Errors.notFound('Vente')

  const inventory = new InventoryService(db)
  await inventory.restoreStock(sale.sale_items as Array<{ product_id: string; quantity: number }>, saleId, user.id)

  if (sale.customer_id && (sale.points_earned as number) > 0) {
    await db`SELECT decrement_loyalty_points(${sale.customer_id}::uuid, ${sale.points_earned}::integer)`
    await db`
      INSERT INTO loyalty_transactions (customer_id, sale_id, points, reason)
      VALUES (${sale.customer_id}, ${saleId}, ${-(sale.points_earned as number)}, 'Annulation vente')
    `
  }

  await db`DELETE FROM sales WHERE id = ${saleId}`
  return c.json({ success: true, message: 'Vente annulée et stock restauré' })
})
