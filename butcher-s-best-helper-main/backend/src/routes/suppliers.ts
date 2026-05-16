import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { CreateSupplierSchema, UpdateSupplierSchema, PaginationSchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const suppliersRoutes = new Hono<AppContext>()
suppliersRoutes.use('*', requireAuth)

// ── GET /suppliers ────────────────────────────────────────────────────────
suppliersRoutes.get('/', zValidator('query', PaginationSchema), async (c) => {
  const db = c.get('db')
  const { page, limit } = c.req.valid('query')
  const offset = (page - 1) * limit
  const search = c.req.query('search')
  const halal = c.req.query('halal_only')

  const filters = []
  if (search) filters.push(db`name ILIKE ${'%' + search + '%'}`)
  if (halal === 'true') filters.push(db`is_halal_certified = true`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT *, COUNT(*) OVER() AS _total
    FROM suppliers
    ${where}
    ORDER BY name ASC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /suppliers/expiring-certs ─────────────────────────────────────────
suppliersRoutes.get('/expiring-certs', async (c) => {
  const db = c.get('db')
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() + 30)

  const data = await db`
    SELECT id, name, halal_cert_number, halal_cert_expiry, phone
    FROM suppliers
    WHERE is_halal_certified = true AND active = true
      AND halal_cert_expiry IS NOT NULL
      AND halal_cert_expiry <= ${cutoff.toISOString().slice(0, 10)}
    ORDER BY halal_cert_expiry ASC
  `
  return c.json(data)
})

// ── GET /suppliers/:id ────────────────────────────────────────────────────
suppliersRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [supplier] = await db`SELECT * FROM suppliers WHERE id = ${c.req.param('id')}`
  if (!supplier) throw Errors.notFound('Fournisseur')

  const orders = await db`
    SELECT id, reference, status, total, ordered_at
    FROM purchase_orders
    WHERE supplier_id = ${c.req.param('id')}
    ORDER BY created_at DESC
    LIMIT 10
  `
  return c.json({ ...supplier, purchase_orders: orders })
})

// ── POST /suppliers ───────────────────────────────────────────────────────
suppliersRoutes.post('/', requireRole('admin', 'manager'), zValidator('json', CreateSupplierSchema), async (c) => {
  const db = c.get('db')
  const [data] = await db`INSERT INTO suppliers ${db(c.req.valid('json'))} RETURNING *`
  return c.json(data, 201)
})

// ── PUT /suppliers/:id ────────────────────────────────────────────────────
suppliersRoutes.put('/:id', requireRole('admin', 'manager'), zValidator('json', UpdateSupplierSchema), async (c) => {
  const db = c.get('db')
  const [data] = await db`
    UPDATE suppliers SET ${db(c.req.valid('json'))}
    WHERE id = ${c.req.param('id')}
    RETURNING *
  `
  if (!data) throw Errors.notFound('Fournisseur')
  return c.json(data)
})

// ── DELETE /suppliers/:id ─────────────────────────────────────────────────
suppliersRoutes.delete('/:id', requireRole('admin'), async (c) => {
  const db = c.get('db')
  const [data] = await db`
    UPDATE suppliers SET active = false WHERE id = ${c.req.param('id')} RETURNING id
  `
  if (!data) throw Errors.notFound('Fournisseur')
  return c.json({ success: true })
})
