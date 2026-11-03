import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { CreateInvestmentSchema, UpdateInvestmentSchema, InvestmentsQuerySchema, UuidSchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const investmentsRoutes = new Hono<AppContext>()
investmentsRoutes.use('*', requireAuth)
investmentsRoutes.use('*', requireRole('admin'))

// ── GET /investments/summary ───────────────────────────────────────────────
investmentsRoutes.get('/summary', async (c) => {
  const db = c.get('db')
  const [summary] = await db`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'received' THEN amount ELSE 0 END), 0)  AS total_received,
      COALESCE(SUM(CASE WHEN status = 'expected' THEN amount ELSE 0 END), 0)  AS total_expected,
      COALESCE(SUM(CASE WHEN status = 'returned' THEN return_amount ELSE 0 END), 0) AS total_returned,
      COUNT(*) AS total_count,
      COUNT(CASE WHEN status = 'received' THEN 1 END) AS received_count,
      COUNT(CASE WHEN status = 'expected' THEN 1 END) AS expected_count
    FROM investments
  `
  return c.json({
    total_received: Number(summary.total_received),
    total_expected: Number(summary.total_expected),
    total_returned: Number(summary.total_returned),
    total_count:    Number(summary.total_count),
    received_count: Number(summary.received_count),
    expected_count: Number(summary.expected_count),
  })
})

// ── GET /investments ───────────────────────────────────────────────────────
investmentsRoutes.get('/', zValidator('query', InvestmentsQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, type, status, from, to } = c.req.valid('query')
  const offset = (page - 1) * limit

  const conditions = []
  if (type)   conditions.push(db`type = ${type}`)
  if (status) conditions.push(db`status = ${status}`)
  if (from)   conditions.push(db`date_expected >= ${from}::date OR date_received >= ${from}::date`)
  if (to)     conditions.push(db`date_expected <= ${to}::date OR date_received <= ${to}::date`)

  const whereClause = conditions.length > 0
    ? db`WHERE ${conditions.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT *, COUNT(*) OVER() AS _total
    FROM investments
    ${whereClause}
    ORDER BY created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── POST /investments ──────────────────────────────────────────────────────
investmentsRoutes.post('/', requireRole('admin', 'manager'), zValidator('json', CreateInvestmentSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const [data] = await db`
    INSERT INTO investments (
      investor_name, amount, currency, type, status,
      date_expected, date_received, date_return, return_amount,
      description, notes, contact_email, contact_phone, created_by
    ) VALUES (
      ${body.investor_name}, ${body.amount}, ${body.currency ?? 'XAF'}, ${body.type ?? 'equity'}, ${body.status ?? 'expected'},
      ${body.date_expected ?? null}, ${body.date_received ?? null}, ${body.date_return ?? null}, ${body.return_amount ?? null},
      ${body.description ?? null}, ${body.notes ?? null}, ${body.contact_email ?? null}, ${body.contact_phone ?? null}, ${user.id}
    )
    RETURNING *
  `
  return c.json(data, 201)
})

// ── GET /investments/:id ───────────────────────────────────────────────────
investmentsRoutes.get('/:id', zValidator('param', z.object({ id: UuidSchema })), async (c) => {
  const db = c.get('db')
  const { id } = c.req.valid('param')
  const [data] = await db`SELECT * FROM investments WHERE id = ${id}`
  if (!data) throw Errors.notFound('Investissement')
  return c.json(data)
})

// ── PUT /investments/:id ───────────────────────────────────────────────────
investmentsRoutes.put('/:id', requireRole('admin', 'manager'),
  zValidator('param', z.object({ id: UuidSchema })),
  zValidator('json', UpdateInvestmentSchema),
  async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const { id } = c.req.valid('param')
    const body = c.req.valid('json')

    const [existing] = await db`SELECT id FROM investments WHERE id = ${id}`
    if (!existing) throw Errors.notFound('Investissement')

    const sets = []
    if (body.investor_name !== undefined) sets.push(db`investor_name = ${body.investor_name}`)
    if (body.amount !== undefined)        sets.push(db`amount = ${body.amount}`)
    if (body.currency !== undefined)      sets.push(db`currency = ${body.currency}`)
    if (body.type !== undefined)          sets.push(db`type = ${body.type}`)
    if (body.status !== undefined)        sets.push(db`status = ${body.status}`)
    if (body.date_expected !== undefined) sets.push(db`date_expected = ${body.date_expected ?? null}`)
    if (body.date_received !== undefined) sets.push(db`date_received = ${body.date_received ?? null}`)
    if (body.date_return !== undefined)   sets.push(db`date_return = ${body.date_return ?? null}`)
    if (body.return_amount !== undefined) sets.push(db`return_amount = ${body.return_amount ?? null}`)
    if (body.description !== undefined)   sets.push(db`description = ${body.description ?? null}`)
    if (body.notes !== undefined)         sets.push(db`notes = ${body.notes ?? null}`)
    if (body.contact_email !== undefined) sets.push(db`contact_email = ${body.contact_email ?? null}`)
    if (body.contact_phone !== undefined) sets.push(db`contact_phone = ${body.contact_phone ?? null}`)
    sets.push(db`updated_by = ${user.id}`, db`updated_at = NOW()`)

    const [data] = await db`
      UPDATE investments SET ${sets.reduce((a, b) => db`${a}, ${b}`)} WHERE id = ${id} RETURNING *
    `
    return c.json(data)
  }
)

// ── PATCH /investments/:id/status ─────────────────────────────────────────
investmentsRoutes.patch('/:id/status', requireRole('admin', 'manager'),
  zValidator('param', z.object({ id: UuidSchema })),
  zValidator('json', z.object({
    status: z.enum(['expected', 'received', 'returned', 'cancelled']),
    date_received: z.string().optional(),
    date_return: z.string().optional(),
    return_amount: z.number().nonnegative().optional(),
  })),
  async (c) => {
    const db = c.get('db')
    const user = c.get('user')
    const { id } = c.req.valid('param')
    const { status, date_received, date_return, return_amount } = c.req.valid('json')

    const [existing] = await db`SELECT id FROM investments WHERE id = ${id}`
    if (!existing) throw Errors.notFound('Investissement')

    const sets = [
      db`status = ${status}`,
      db`updated_by = ${user.id}`,
      db`updated_at = NOW()`,
    ]
    if (date_received) sets.push(db`date_received = ${date_received}::date`)
    if (date_return)   sets.push(db`date_return = ${date_return}::date`)
    if (return_amount !== undefined) sets.push(db`return_amount = ${return_amount}`)

    const [data] = await db`
      UPDATE investments SET ${sets.reduce((a, b) => db`${a}, ${b}`)} WHERE id = ${id} RETURNING *
    `
    return c.json(data)
  }
)

// ── DELETE /investments/:id ────────────────────────────────────────────────
investmentsRoutes.delete('/:id', requireRole('admin', 'manager'),
  zValidator('param', z.object({ id: UuidSchema })),
  async (c) => {
    const db = c.get('db')
    const { id } = c.req.valid('param')
    const [existing] = await db`SELECT id FROM investments WHERE id = ${id}`
    if (!existing) throw Errors.notFound('Investissement')
    await db`DELETE FROM investments WHERE id = ${id}`
    return c.json({ success: true })
  }
)
