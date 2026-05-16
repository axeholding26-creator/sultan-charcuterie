import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { CreateMeatLotSchema, UpdateMeatLotSchema, CreateCuttingSchema, PaginationSchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const lotsRoutes = new Hono<AppContext>()
lotsRoutes.use('*', requireAuth)

// ── GET /lots ─────────────────────────────────────────────────────────────
lotsRoutes.get('/', zValidator('query', PaginationSchema), async (c) => {
  const db = c.get('db')
  const { page, limit } = c.req.valid('query')
  const offset = (page - 1) * limit
  const status = c.req.query('status')
  const animal_type = c.req.query('animal_type')

  const filters = []
  if (status) filters.push(db`ml.status = ${status}`)
  if (animal_type) filters.push(db`ml.animal_type = ${animal_type}`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT ml.*,
      json_build_object('id', s.id, 'name', s.name, 'is_halal_certified', s.is_halal_certified) AS suppliers,
      COUNT(*) OVER() AS _total
    FROM meat_lots ml
    LEFT JOIN suppliers s ON s.id = ml.supplier_id
    ${where}
    ORDER BY ml.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /lots/expiring ────────────────────────────────────────────────────
lotsRoutes.get('/expiring', async (c) => {
  const db = c.get('db')
  const days = parseInt(c.req.query('days') ?? '7')
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() + days)

  const data = await db`
    SELECT ml.*, json_build_object('name', s.name) AS suppliers
    FROM meat_lots ml
    LEFT JOIN suppliers s ON s.id = ml.supplier_id
    WHERE ml.status = 'active' AND ml.expiry_date IS NOT NULL
      AND ml.expiry_date <= ${cutoff.toISOString().slice(0, 10)}
    ORDER BY ml.expiry_date ASC
  `
  return c.json(data)
})

// ── GET /lots/:id ─────────────────────────────────────────────────────────
lotsRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [lot] = await db`SELECT * FROM meat_lots WHERE id = ${c.req.param('id')}`
  if (!lot) throw Errors.notFound('Lot de viande')

  const [supplier, cuttings] = await Promise.all([
    db`SELECT * FROM suppliers WHERE id = ${lot.supplier_id}`,
    db`
      SELECT co.*, json_build_object('name', p.name, 'unit', p.unit) AS products
      FROM cutting_operations co
      LEFT JOIN products p ON p.id = co.product_id
      WHERE co.lot_id = ${lot.id}
      ORDER BY co.performed_at DESC
    `,
  ])

  return c.json({ ...lot, suppliers: supplier[0] ?? null, cutting_operations: cuttings })
})

// ── POST /lots ────────────────────────────────────────────────────────────
lotsRoutes.post('/', requireRole('admin', 'manager'), zValidator('json', CreateMeatLotSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')

  const [existing] = await db`SELECT id FROM meat_lots WHERE lot_code = ${body.lot_code}`
  if (existing) throw Errors.conflict(`Code lot ${body.lot_code} déjà utilisé`)

  const [data] = await db`INSERT INTO meat_lots ${db({ ...body, status: 'active' })} RETURNING *`
  return c.json(data, 201)
})

// ── PUT /lots/:id ─────────────────────────────────────────────────────────
lotsRoutes.put('/:id', requireRole('admin', 'manager'), zValidator('json', UpdateMeatLotSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [data] = await db`UPDATE meat_lots SET ${db(body)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!data) throw Errors.notFound('Lot de viande')
  return c.json(data)
})

// ── POST /lots/:id/cuttings ───────────────────────────────────────────────
lotsRoutes.post('/:id/cuttings', requireRole('admin', 'manager', 'employee'), zValidator('json', CreateCuttingSchema), async (c) => {
  const db = c.get('db')
  const lotId = c.req.param('id')
  const body = c.req.valid('json')

  if (body.lot_id !== lotId) throw Errors.badRequest("lot_id incohérent avec l'URL")

  const [lot] = await db`SELECT id, status FROM meat_lots WHERE id = ${lotId}`
  if (!lot) throw Errors.notFound('Lot')
  if (lot.status !== 'active') throw Errors.conflict('Ce lot est épuisé')

  const [cutting] = await db`
    INSERT INTO cutting_operations ${db({ ...body, performed_at: body.performed_at ?? new Date().toISOString() })}
    RETURNING *
  `

  await db`SELECT increment_stock(${body.product_id}::uuid, ${body.quantity_produced}::numeric)`
  return c.json(cutting, 201)
})
