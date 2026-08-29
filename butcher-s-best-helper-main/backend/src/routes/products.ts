import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { CreateProductSchema, UpdateProductSchema, ProductsQuerySchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const productsRoutes = new Hono<AppContext>()
productsRoutes.use('*', requireAuth)

// ── GET /products ─────────────────────────────────────────────────────────
productsRoutes.get('/', zValidator('query', ProductsQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, search, category, active, low_stock } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = []
  if (search) filters.push(db`name ILIKE ${'%' + search + '%'}`)
  if (category) filters.push(db`category = ${category}`)
  if (active !== undefined) filters.push(db`active = ${active}`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT *, COUNT(*) OVER() AS _total
    FROM products
    ${where}
    ORDER BY name ASC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  let data = rows.map(({ _total: _, ...p }) => p)

  if (low_stock) {
    data = data.filter((p: any) => p.stock_quantity <= p.low_stock_threshold)
  }

  return c.json({
    data,
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  })
})

// ── GET /products/categories ──────────────────────────────────────────────
productsRoutes.get('/categories', async (c) => {
  const db = c.get('db')
  const rows = await db`SELECT DISTINCT category FROM products WHERE active = true ORDER BY category`
  return c.json(rows.map((r: any) => r.category))
})

// ── GET /products/scan/:barcode ── Résolution EAN-13 balance ──────────────
productsRoutes.get('/scan/:barcode', async (c) => {
  const db = c.get('db')
  const barcode = c.req.param('barcode')

  if (!/^\d{13}$/.test(barcode)) throw Errors.badRequest('Code-barre invalide — format EAN-13 (13 chiffres) attendu')

  // 1. Recherche exacte sur le code 13 chiffres complet
  let [product] = await db`
    SELECT * FROM products
    WHERE barcode_scale_prefix = ${barcode} AND active = true
    LIMIT 1
  `

  // 2. Fallback : le code scanné commence par le préfixe stocké (longueur flexible)
  if (!product) {
    ;[product] = await db`
      SELECT * FROM products
      WHERE barcode_scale_prefix IS NOT NULL
        AND ${barcode} LIKE barcode_scale_prefix || '%'
        AND active = true
      LIMIT 1
    `
  }

  if (!product) throw Errors.notFound(`Code-barres "${barcode}" introuvable. Vérifiez que le produit a bien son code balance renseigné.`)

  return c.json({ product })
})

// ── GET /products/:id ─────────────────────────────────────────────────────
productsRoutes.get('/:id', async (c) => {
  const db = c.get('db')
  const [data] = await db`SELECT * FROM products WHERE id = ${c.req.param('id')}`
  if (!data) throw Errors.notFound('Produit')
  return c.json(data)
})

// ── POST /products ────────────────────────────────────────────────────────
productsRoutes.post('/', requireRole('admin', 'manager'), zValidator('json', CreateProductSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')

  if (body.sku) {
    const [existing] = await db`SELECT id FROM products WHERE sku = ${body.sku}`
    if (existing) throw Errors.conflict(`SKU ${body.sku} déjà utilisé`)
  }

  const [data] = await db`
    INSERT INTO products ${db(body)}
    RETURNING *
  `
  return c.json(data, 201)
})

// ── PUT /products/:id ─────────────────────────────────────────────────────
productsRoutes.put('/:id', requireRole('admin', 'manager'), zValidator('json', UpdateProductSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const id = c.req.param('id')
  const body = c.req.valid('json')

  if (user.role !== 'admin') delete (body as any).sale_price

  const [existing] = await db`SELECT id FROM products WHERE id = ${id}`
  if (!existing) throw Errors.notFound('Produit')

  const [data] = await db`
    UPDATE products SET ${db(body)}, updated_at = NOW()
    WHERE id = ${id}
    RETURNING *
  `
  return c.json(data)
})

// ── DELETE /products/:id ─ Désactivation (soft delete) ───────────────────
productsRoutes.delete('/:id', requireRole('admin'), async (c) => {
  const db = c.get('db')
  const [data] = await db`
    UPDATE products SET active = false, updated_at = NOW()
    WHERE id = ${c.req.param('id')}
    RETURNING id
  `
  if (!data) throw Errors.notFound('Produit')
  return c.json({ success: true, message: 'Produit désactivé' })
})
