import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import {
  CreateCustomerSchema,
  UpdateCustomerSchema,
  CustomersQuerySchema,
  LoyaltyAdjustmentSchema,
  PaginationSchema,
} from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const customersRoutes = new Hono<AppContext>()
customersRoutes.use('*', requireAuth)

// ── GET /customers ────────────────────────────────────────────────────────
customersRoutes.get('/', zValidator('query', CustomersQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, search, segment } = c.req.valid('query')
  const offset = (page - 1) * limit
  const today = new Date()

  const filters = []
  if (search) filters.push(db`(full_name ILIKE ${'%' + search + '%'} OR phone ILIKE ${'%' + search + '%'})`)

  if (segment && segment !== 'all') {
    switch (segment) {
      case 'vip':
        filters.push(db`total_spent >= 50000`)
        break
      case 'inactive': {
        const cutoff = new Date(today)
        cutoff.setDate(cutoff.getDate() - 30)
        filters.push(db`last_visit_at < ${cutoff.toISOString()}`)
        break
      }
      case 'birthday': {
        const mm = String(today.getMonth() + 1).padStart(2, '0')
        filters.push(db`TO_CHAR(birthday, 'MM') = ${mm}`)
        break
      }
      case 'high_points':
        filters.push(db`loyalty_points >= 100`)
        break
    }
  }

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT *, COUNT(*) OVER() AS _total
    FROM (
      SELECT
        c.id, c.full_name, c.phone, c.whatsapp, c.email,
        c.address, c.notes, c.birthday, c.loyalty_points, c.tags,
        c.created_at, c.updated_at,
        COALESCE(sa.real_spent,      0)::numeric AS total_spent,
        COALESCE(sa.real_visits,     0)::int     AS visits_count,
        COALESCE(sa.real_last_visit, c.last_visit_at) AS last_visit_at
      FROM customers c
      LEFT JOIN (
        SELECT customer_id,
               SUM(total)      AS real_spent,
               COUNT(*)        AS real_visits,
               MAX(created_at) AS real_last_visit
        FROM sales
        WHERE customer_id IS NOT NULL
        GROUP BY customer_id
      ) sa ON sa.customer_id = c.id
    ) computed
    ${where}
    ORDER BY full_name ASC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)

  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /customers/:id ────────────────────────────────────────────────────
customersRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [data] = await db`
    SELECT
      c.id, c.full_name, c.phone, c.whatsapp, c.email,
      c.address, c.notes, c.birthday, c.loyalty_points, c.tags,
      c.created_at, c.updated_at,
      COALESCE(sa.real_spent,      0)::numeric AS total_spent,
      COALESCE(sa.real_visits,     0)::int     AS visits_count,
      COALESCE(sa.real_last_visit, c.last_visit_at) AS last_visit_at
    FROM customers c
    LEFT JOIN (
      SELECT customer_id,
             SUM(total)      AS real_spent,
             COUNT(*)        AS real_visits,
             MAX(created_at) AS real_last_visit
      FROM sales
      WHERE customer_id IS NOT NULL
      GROUP BY customer_id
    ) sa ON sa.customer_id = c.id
    WHERE c.id = ${c.req.param('id')}
  `
  if (!data) throw Errors.notFound('Client')
  return c.json(data)
})

// ── GET /customers/:id/loyalty ────────────────────────────────────────────
customersRoutes.get('/:id/loyalty', zValidator('query', PaginationSchema), async (c) => {
  const db = c.get('db')
  const { page, limit } = c.req.valid('query')
  const offset = (page - 1) * limit
  const id = c.req.param('id')

  const [[customer], rows] = await Promise.all([
    db`
      SELECT c.id, c.full_name, c.loyalty_points,
             COALESCE(sa.real_spent, 0)::numeric AS total_spent
      FROM customers c
      LEFT JOIN (
        SELECT customer_id, SUM(total) AS real_spent
        FROM sales WHERE customer_id IS NOT NULL GROUP BY customer_id
      ) sa ON sa.customer_id = c.id
      WHERE c.id = ${id}
    `,
    db`
      SELECT *, COUNT(*) OVER() AS _total
      FROM loyalty_transactions
      WHERE customer_id = ${id}
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `,
  ])

  if (!customer) throw Errors.notFound('Client')
  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const transactions = rows.map(({ _total: _, ...r }) => r)

  return c.json({ customer, transactions, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /customers/:id/sales ──────────────────────────────────────────────
customersRoutes.get('/:id/sales', zValidator('query', PaginationSchema), async (c) => {
  const db = c.get('db')
  const { page, limit } = c.req.valid('query')
  const offset = (page - 1) * limit
  const id = c.req.param('id')

  const rows = await db`
    SELECT s.id, s.total, s.discount, s.payment_method, s.points_earned, s.created_at,
           json_agg(json_build_object('product_name', si.product_name, 'quantity', si.quantity)) AS sale_items,
           COUNT(*) OVER() AS _total
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    WHERE s.customer_id = ${id}
    GROUP BY s.id
    ORDER BY s.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── POST /customers ───────────────────────────────────────────────────────
customersRoutes.post('/', zValidator('json', CreateCustomerSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')

  if (body.phone) {
    const [existing] = await db`SELECT id FROM customers WHERE phone = ${body.phone}`
    if (existing) throw Errors.conflict('Un client avec ce numéro de téléphone existe déjà')
  }

  const [data] = await db`INSERT INTO customers ${db(body)} RETURNING *`
  return c.json(data, 201)
})

// ── PUT /customers/:id ────────────────────────────────────────────────────
customersRoutes.put('/:id', zValidator('json', UpdateCustomerSchema), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')
  const body = c.req.valid('json')

  const [data] = await db`
    UPDATE customers SET ${db(body)}, updated_at = NOW()
    WHERE id = ${id}
    RETURNING *
  `
  if (!data) throw Errors.notFound('Client')
  return c.json(data)
})

// ── POST /customers/:id/loyalty/adjust ───────────────────────────────────
customersRoutes.post(
  '/:id/loyalty/adjust',
  requireRole('admin', 'manager'),
  zValidator('json', LoyaltyAdjustmentSchema),
  async (c) => {
    const db = c.get('db')
    const id = c.req.param('id')
    const { points, reason, note } = c.req.valid('json')

    const [customer] = await db`SELECT id, loyalty_points FROM customers WHERE id = ${id}`
    if (!customer) throw Errors.notFound('Client')

    if (points < 0 && (customer.loyalty_points as number) < Math.abs(points)) {
      throw Errors.insufficientPoints()
    }

    await db`
      UPDATE customers
      SET loyalty_points = loyalty_points + ${points}
      WHERE id = ${id}
    `
    await db`
      INSERT INTO loyalty_transactions (customer_id, sale_id, points, reason, note)
      VALUES (${id}, NULL, ${points}, ${reason}, ${note ?? null})
    `

    const [updated] = await db`SELECT id, full_name, loyalty_points FROM customers WHERE id = ${id}`
    return c.json({ success: true, customer: updated })
  },
)

// ── DELETE /customers/:id ─────────────────────────────────────────────────
customersRoutes.delete('/:id', requireRole('admin'), async (c) => {
  const db = c.get('db')
  await db`DELETE FROM customers WHERE id = ${c.req.param('id')}`
  return c.json({ success: true })
})
