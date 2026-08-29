import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { CreateOperatingExpenseSchema, UpdateOperatingExpenseSchema, OperatingExpensesQuerySchema, UuidSchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const operatingExpensesRoutes = new Hono<AppContext>()
operatingExpensesRoutes.use('*', requireAuth)

// ── GET /operating-expenses/summary ────────────────────────────────────────
operatingExpensesRoutes.get('/summary', async (c) => {
  const db = c.get('db')
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  const [summary] = await db`
    SELECT
      COALESCE((SELECT SUM(amount) FROM operating_expenses
        WHERE status = 'paid'
          AND EXTRACT(year FROM date_recorded) = ${year}
          AND EXTRACT(month FROM date_recorded) = ${month}
      ), 0) AS month_paid,
      COALESCE((SELECT SUM(amount) FROM operating_expenses
        WHERE status = 'pending'
          AND EXTRACT(year FROM date_recorded) = ${year}
          AND EXTRACT(month FROM date_recorded) = ${month}
      ), 0) AS month_pending,
      COALESCE((SELECT SUM(amount) FROM operating_expenses WHERE status = 'overdue'), 0) AS overdue_total,
      (SELECT COALESCE(json_object_agg(category, total), '{}') FROM (
        SELECT category, SUM(amount) AS total
        FROM operating_expenses
        WHERE status = 'paid' AND EXTRACT(year FROM date_recorded) = ${year}
        GROUP BY category
      ) t) AS by_category
  `

  return c.json({
    month_paid: Number(summary.month_paid),
    month_pending: Number(summary.month_pending),
    overdue_total: Number(summary.overdue_total),
    by_category: summary.by_category ?? {},
  })
})

// ── GET /operating-expenses ────────────────────────────────────────────────
operatingExpensesRoutes.get('/', zValidator('query', OperatingExpensesQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, category, module: mod, status, from, to } = c.req.valid('query')
  const offset = (page - 1) * limit

  const conditions = []
  if (category) conditions.push(db`category = ${category}`)
  if (mod) conditions.push(db`module = ${mod}`)
  if (status) conditions.push(db`status = ${status}`)
  if (from) conditions.push(db`date_recorded >= ${from}::date`)
  if (to) conditions.push(db`date_recorded <= ${to}::date`)

  const whereClause = conditions.length > 0
    ? db`WHERE ${conditions.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT *, COUNT(*) OVER() AS _total
    FROM operating_expenses
    ${whereClause}
    ORDER BY date_recorded DESC, created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── POST /operating-expenses ───────────────────────────────────────────────
operatingExpensesRoutes.post('/', requireRole('admin', 'manager', 'employee'), zValidator('json', CreateOperatingExpenseSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const [data] = await db`
    INSERT INTO operating_expenses (
      category, module, description, amount, currency, frequency,
      date_recorded, due_date, status, provider, reference, notes, created_by
    )
    VALUES (
      ${body.category}, ${body.module ?? 'general'}, ${body.description}, ${body.amount}, ${body.currency ?? 'XAF'}, ${body.frequency ?? 'once'},
      ${body.date_recorded ?? new Date().toISOString().slice(0, 10)},
      ${body.due_date ?? null}, ${body.status ?? 'pending'},
      ${body.provider ?? null}, ${body.reference ?? null}, ${body.notes ?? null}, ${user.id}
    )
    RETURNING *
  `
  return c.json(data, 201)
})

// ── GET /operating-expenses/:id ────────────────────────────────────────────
operatingExpensesRoutes.get('/:id', zValidator('param', z.object({ id: UuidSchema })), async (c) => {
  const db = c.get('db')
  const { id } = c.req.valid('param')

  const [data] = await db`SELECT * FROM operating_expenses WHERE id = ${id}`
  if (!data) throw Errors.notFound('Charge d\'exploitation')
  return c.json(data)
})

// ── PUT /operating-expenses/:id ────────────────────────────────────────────
operatingExpensesRoutes.put('/:id', requireRole('admin', 'manager', 'employee'), zValidator('param', z.object({ id: UuidSchema })), zValidator('json', UpdateOperatingExpenseSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const { id } = c.req.valid('param')
  const body = c.req.valid('json')

  const [existing] = await db`SELECT id FROM operating_expenses WHERE id = ${id}`
  if (!existing) throw Errors.notFound('Charge d\'exploitation')

  const sets = []
  if (body.category !== undefined) sets.push(db`category = ${body.category}`)
  if (body.module !== undefined) sets.push(db`module = ${body.module}`)
  if (body.description !== undefined) sets.push(db`description = ${body.description}`)
  if (body.amount !== undefined) sets.push(db`amount = ${body.amount}`)
  if (body.currency !== undefined) sets.push(db`currency = ${body.currency}`)
  if (body.frequency !== undefined) sets.push(db`frequency = ${body.frequency}`)
  if (body.date_recorded !== undefined) sets.push(db`date_recorded = ${body.date_recorded}::date`)
  if (body.due_date !== undefined) sets.push(db`due_date = ${body.due_date}`)
  if (body.status !== undefined) sets.push(db`status = ${body.status}`)
  if (body.provider !== undefined) sets.push(db`provider = ${body.provider}`)
  if (body.reference !== undefined) sets.push(db`reference = ${body.reference}`)
  if (body.notes !== undefined) sets.push(db`notes = ${body.notes}`)
  sets.push(db`updated_by = ${user.id}`, db`updated_at = NOW()`)

  const [data] = await db`
    UPDATE operating_expenses SET ${sets.reduce((a, b) => db`${a}, ${b}`)} WHERE id = ${id} RETURNING *
  `
  return c.json(data)
})

// ── DELETE /operating-expenses/:id ────────────────────────────────────────
operatingExpensesRoutes.delete('/:id', requireRole('admin', 'manager', 'employee'), zValidator('param', z.object({ id: UuidSchema })), async (c) => {
  const db = c.get('db')
  const { id } = c.req.valid('param')

  const [existing] = await db`SELECT id FROM operating_expenses WHERE id = ${id}`
  if (!existing) throw Errors.notFound('Charge d\'exploitation')

  await db`DELETE FROM operating_expenses WHERE id = ${id}`
  return c.json({ success: true })
})

// ── PATCH /operating-expenses/:id/status ──────────────────────────────────
operatingExpensesRoutes.patch('/:id/status', requireRole('admin', 'manager', 'employee'),
  zValidator('param', z.object({ id: UuidSchema })),
  zValidator('json', z.object({ status: z.enum(['pending', 'paid', 'overdue']) })),
  async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const { id } = c.req.valid('param')
    const { status } = c.req.valid('json')

    const [existing] = await db`SELECT id FROM operating_expenses WHERE id = ${id}`
    if (!existing) throw Errors.notFound('Charge d\'exploitation')

    const [data] = await db`
      UPDATE operating_expenses
      SET status = ${status}, updated_by = ${user.id}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `
    return c.json(data)
  }
)
