import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { CreateCustomerOrderSchema, UpdateCustomerOrderSchema, CustomerOrdersQuerySchema } from '../schemas/index.js'
import { WhatsAppService } from '../services/whatsapp.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { generateOrderReference } from '../lib/utils.js'

export const customerOrdersRoutes = new Hono<AppContext>()
customerOrdersRoutes.use('*', requireAuth)

// ── GET /customer-orders ──────────────────────────────────────────────────
customerOrdersRoutes.get('/', zValidator('query', CustomerOrdersQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, status, event_type, from, to } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = []
  if (status) filters.push(db`co.status = ${status}`)
  if (event_type) filters.push(db`co.event_type = ${event_type}`)
  if (from) filters.push(db`co.pickup_date >= ${from}`)
  if (to) filters.push(db`co.pickup_date <= ${to}`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT co.*,
      json_build_object('id', c.id, 'full_name', c.full_name, 'phone', c.phone) AS customers,
      COUNT(*) OVER() AS _total
    FROM customer_orders co
    LEFT JOIN customers c ON c.id = co.customer_id
    ${where}
    ORDER BY co.pickup_date ASC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /customer-orders/upcoming ─────────────────────────────────────────
customerOrdersRoutes.get('/upcoming', async (c) => {
  const db = c.get('db')
  const today = new Date().toISOString().slice(0, 10)
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() + 7)

  const data = await db`
    SELECT co.*,
      json_build_object('full_name', c.full_name, 'phone', c.phone, 'whatsapp', c.whatsapp) AS customers
    FROM customer_orders co
    LEFT JOIN customers c ON c.id = co.customer_id
    WHERE co.status IN ('pending', 'confirmed', 'ready')
      AND co.pickup_date >= ${today}
      AND co.pickup_date <= ${cutoff.toISOString().slice(0, 10)}
    ORDER BY co.pickup_date ASC
  `
  return c.json(data)
})

// ── GET /customer-orders/:id ──────────────────────────────────────────────
customerOrdersRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [co] = await db`
    SELECT co.*, row_to_json(c.*) AS customers
    FROM customer_orders co
    LEFT JOIN customers c ON c.id = co.customer_id
    WHERE co.id = ${c.req.param('id')}
  `
  if (!co) throw Errors.notFound('Commande')
  return c.json(co)
})

// ── POST /customer-orders ─────────────────────────────────────────────────
customerOrdersRoutes.post('/', zValidator('json', CreateCustomerOrderSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')

  const [data] = await db`
    INSERT INTO customer_orders ${db({ ...body, reference: generateOrderReference(), status: 'pending' })}
    RETURNING *
  `
  return c.json(data, 201)
})

// ── PUT /customer-orders/:id ──────────────────────────────────────────────
customerOrdersRoutes.put('/:id', zValidator('json', UpdateCustomerOrderSchema), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')
  const body = c.req.valid('json')

  const [current] = await db`SELECT status, customer_phone, customer_name, event_type FROM customer_orders WHERE id = ${id}`
  if (!current) throw Errors.notFound('Commande')

  const [data] = await db`UPDATE customer_orders SET ${db(body)} WHERE id = ${id} RETURNING *`
  if (!data) throw Errors.internal()

  if (body.status === 'ready' && current.customer_phone) {
    const wa = new WhatsAppService()
    if (wa.isConfigured()) {
      const eventLabels: Record<string, string> = {
        tabaski: 'Tabaski', aid: 'Aïd', mariage: 'mariage',
        bapteme: 'baptême', funerailles: 'funérailles', autre: 'événement',
      }
      const label = eventLabels[current.event_type as string] ?? current.event_type
      const msg = `Bonjour ${current.customer_name} 👋\n\nVotre commande pour votre ${label} est prête ! 🥩\n\nMerci de passer la récupérer à la boucherie.\n\n— Boucherie Delba`
      await wa.sendText(current.customer_phone as string, msg).catch((e: unknown) =>
        console.error('[WA] Notification commande prête:', e),
      )
    }
  }

  return c.json(data)
})

// ── DELETE /customer-orders/:id ───────────────────────────────────────────
customerOrdersRoutes.delete('/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  await db`DELETE FROM customer_orders WHERE id = ${c.req.param('id')}`
  return c.json({ success: true })
})
