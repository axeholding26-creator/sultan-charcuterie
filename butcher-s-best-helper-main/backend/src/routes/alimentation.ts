import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { parseSaleDate, periodRange } from '../lib/utils.js'
import { AlimStockService, breakdown, toBaseUnits, unitFactor } from '../services/alim-stock.js'
import {
  PaginationSchema, DateRangeSchema,
  CreateAlimEntrySchema, UpdateAlimEntrySchema,
  AlimEntriesQuerySchema, AlimEntryStatsQuerySchema,
} from '../schemas/index.js'

const CategorySchema = z.object({
  name: z.string().min(1).max(100),
  sort_order: z.number().int().default(0),
})

const ProductSchema = z.object({
  category_id: z.string().uuid().nullish(),
  name: z.string().min(1).max(200),
  price: z.number().nonnegative(),
  purchase_price: z.number().nonnegative().default(0),
  available: z.boolean().default(true),
  sold_by_weight: z.boolean().default(false),
  // Suivi de stock (optionnels : les valeurs par défaut de la base s'appliquent)
  track_stock: z.boolean().optional(),
  base_unit: z.string().min(1).max(30).optional(),
  units_per_carton: z.number().int().positive().nullish(),
  cartons_per_pallet: z.number().int().positive().nullish(),
  low_stock_threshold: z.number().nonnegative().optional(),
})

const stripUndefined = <T extends Record<string, unknown>>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

const StockAdjustSchema = z.object({
  product_id: z.string().uuid(),
  // set = inventaire (quantité comptée), add = ajout, remove = retrait / perte
  mode: z.enum(['set', 'add', 'remove']),
  pallets: z.number().nonnegative().default(0),
  cartons: z.number().nonnegative().default(0),
  units: z.number().nonnegative().default(0),
  reason: z.string().min(1, 'Motif requis').max(300),
  is_loss: z.boolean().default(false),
})

const CheckoutSchema = z.object({
  items: z.array(z.object({
    product_id: z.string().uuid(),
    name: z.string(),
    quantity: z.number().positive(),
    unit_price: z.number().nonnegative(),
  })).min(1),
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money', 'card', 'transfer']).default('cash'),
  sale_date: z.string().optional(),
})

export const alimentationRoutes = new Hono<AppContext>()
alimentationRoutes.use('*', requireAuth)

// ── GET /alimentation/categories ──────────────────────────────────────────────
alimentationRoutes.get('/categories', async (c) => {
  const db = c.get('db')
  const cats = await db`SELECT * FROM alimentation_categories ORDER BY sort_order, name`
  return c.json(cats)
})

// ── POST /alimentation/categories ─────────────────────────────────────────────
alimentationRoutes.post('/categories', requireRole('admin', 'manager', 'employee'), zValidator('json', CategorySchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [cat] = await db`INSERT INTO alimentation_categories ${db(body)} RETURNING *`
  return c.json(cat, 201)
})

// ── PUT /alimentation/categories/:id ──────────────────────────────────────────
alimentationRoutes.put('/categories/:id', requireRole('admin', 'manager', 'employee'), zValidator('json', CategorySchema.partial()), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [cat] = await db`UPDATE alimentation_categories SET ${db(body)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!cat) throw Errors.notFound('Catégorie')
  return c.json(cat)
})

// ── DELETE /alimentation/categories/:id ───────────────────────────────────────
alimentationRoutes.delete('/categories/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const [cat] = await db`DELETE FROM alimentation_categories WHERE id = ${c.req.param('id')} RETURNING id`
  if (!cat) throw Errors.notFound('Catégorie')
  return c.json({ success: true })
})

// ── GET /alimentation/products ────────────────────────────────────────────────
alimentationRoutes.get('/products', async (c) => {
  const db = c.get('db')
  const prods = await db`
    SELECT p.*, c.name AS category_name, c.sort_order AS category_sort
    FROM alimentation_products p
    LEFT JOIN alimentation_categories c ON c.id = p.category_id
    ORDER BY c.sort_order NULLS LAST, c.name NULLS LAST, p.name
  `
  return c.json(prods)
})

// ── POST /alimentation/products ───────────────────────────────────────────────
alimentationRoutes.post('/products', requireRole('admin', 'manager', 'employee'), zValidator('json', ProductSchema), async (c) => {
  const db = c.get('db')
  const body = stripUndefined(c.req.valid('json'))
  const [prod] = await db`INSERT INTO alimentation_products ${db(body)} RETURNING *`
  return c.json(prod, 201)
})

// ── PUT /alimentation/products/:id ────────────────────────────────────────────
alimentationRoutes.put('/products/:id', requireRole('admin', 'manager', 'employee'), zValidator('json', ProductSchema.partial()), async (c) => {
  const db = c.get('db')
  const body = { ...stripUndefined(c.req.valid('json')), updated_at: new Date() }
  const [prod] = await db`UPDATE alimentation_products SET ${db(body)} WHERE id = ${c.req.param('id')} RETURNING *`
  if (!prod) throw Errors.notFound('Produit')
  return c.json(prod)
})

// ── DELETE /alimentation/products/:id ─────────────────────────────────────────
alimentationRoutes.delete('/products/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const [prod] = await db`DELETE FROM alimentation_products WHERE id = ${c.req.param('id')} RETURNING id`
  if (!prod) throw Errors.notFound('Produit')
  return c.json({ success: true })
})

// ── GET /alimentation/stats ───────────────────────────────────────────────────
const StatsQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'year', 'custom']).default('month'),
  from: z.string().optional(),
  to: z.string().optional(),
})

alimentationRoutes.get('/stats', zValidator('query', StatsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)
  const dateFrom = range.from.slice(0, 10)
  const dateTo   = range.to.slice(0, 10)

  const [salesRow, chargesRows, topProducts] = await Promise.all([
    db`
      SELECT COUNT(*)::int AS tickets, COALESCE(SUM(total),0) AS ca, COALESCE(SUM(discount),0) AS remises
      FROM sales
      WHERE source = 'alimentation'
        AND created_at >= ${range.from}
        AND created_at <= ${range.to}
    `,
    db`
      SELECT category, COALESCE(SUM(amount),0) AS total, COUNT(*)::int AS nb
      FROM operating_expenses
      WHERE module = 'alimentation'
        AND date_recorded >= ${dateFrom}
        AND date_recorded <= ${dateTo}
      GROUP BY category
    `,
    db`
      SELECT si.product_name AS name, SUM(si.quantity) AS qty, COALESCE(SUM(si.subtotal),0) AS ca
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      WHERE s.source = 'alimentation'
        AND s.created_at >= ${range.from}
        AND s.created_at <= ${range.to}
      GROUP BY si.product_name
      ORDER BY ca DESC
      LIMIT 10
    `,
  ])

  const ca         = Number(salesRow[0]?.ca ?? 0)
  const totalCharges = chargesRows.reduce((s: number, r: any) => s + Number(r.total), 0)
  const profit     = ca - totalCharges
  const margin     = ca > 0 ? (profit / ca) * 100 : 0

  return c.json({
    range,
    sales: {
      tickets: Number(salesRow[0]?.tickets ?? 0),
      ca,
      remises: Number(salesRow[0]?.remises ?? 0),
    },
    charges: {
      total: totalCharges,
      by_category: chargesRows.reduce((acc: any, r: any) => ({
        ...acc,
        [r.category]: { total: Number(r.total), nb: Number(r.nb) },
      }), {}),
    },
    profit,
    margin,
    top_products: topProducts.map((p: any) => ({
      name: p.name,
      qty: Number(p.qty),
      ca: Number(p.ca),
    })),
  })
})

// ── GET /alimentation/ventes ──────────────────────────────────────────────────
alimentationRoutes.get('/ventes', zValidator('query', PaginationSchema.merge(DateRangeSchema)), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = [db`s.source = 'alimentation'`]
  if (from) filters.push(db`s.created_at >= ${from}`)
  if (to)   filters.push(db`s.created_at <= ${to}`)
  const where = db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`

  const rows = await db`
    SELECT s.id, s.total, s.discount, s.payment_method, s.created_at,
      s.modified_count, s.flagged, s.flag_reason,
      COUNT(*) OVER() AS _total,
      COALESCE(
        json_agg(
          json_build_object(
            'name', si.product_name,
            'alimentation_product_id', si.alimentation_product_id,
            'quantity', si.quantity,
            'unit_price', si.unit_price,
            'subtotal', si.subtotal
          )
        ) FILTER (WHERE si.id IS NOT NULL), '[]'
      ) AS items
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    ${where}
    GROUP BY s.id
    ORDER BY s.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number((rows[0] as any)._total) : 0
  return c.json({
    data: rows.map(({ _total: _, ...r }: any) => r),
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  })
})

// ── GET /alimentation/entries/stats ───────────────────────────────────────────
alimentationRoutes.get('/entries/stats', zValidator('query', AlimEntryStatsQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)
  const dateFrom = range.from.slice(0, 10)
  const dateTo   = range.to.slice(0, 10)

  const [entryStats, topProducts, salesRow] = await Promise.all([
    db`
      SELECT
        COUNT(*)::int AS count,
        COALESCE(SUM(total_cost), 0) AS total_cost,
        COALESCE(AVG(total_cost), 0) AS avg_cost,
        COUNT(DISTINCT supplier_id) AS supplier_count
      FROM alimentation_entries
      WHERE entry_date >= ${dateFrom} AND entry_date <= ${dateTo}
    `,
    db`
      SELECT
        aei.product_name AS name,
        SUM(aei.quantity)::float AS total_qty,
        COALESCE(SUM(aei.line_total), 0) AS total_cost,
        MAX(aei.unit) AS unit
      FROM alimentation_entry_items aei
      JOIN alimentation_entries ae ON ae.id = aei.entry_id
      WHERE ae.entry_date >= ${dateFrom} AND ae.entry_date <= ${dateTo}
      GROUP BY aei.product_name
      ORDER BY total_cost DESC
      LIMIT 10
    `,
    db`
      SELECT COALESCE(SUM(total), 0) AS ca
      FROM sales
      WHERE source = 'alimentation'
        AND created_at >= ${range.from}
        AND created_at <= ${range.to}
        AND flagged = false
    `,
  ])

  const totalCost   = Number(entryStats[0]?.total_cost ?? 0)
  const ca          = Number(salesRow[0]?.ca ?? 0)
  const grossProfit = ca - totalCost
  const grossMargin = ca > 0 ? (grossProfit / ca) * 100 : 0

  return c.json({
    range,
    entries: {
      count:          Number(entryStats[0]?.count ?? 0),
      total_cost:     totalCost,
      avg_cost:       Number(entryStats[0]?.avg_cost ?? 0),
      supplier_count: Number(entryStats[0]?.supplier_count ?? 0),
    },
    ca,
    gross_profit:  grossProfit,
    gross_margin:  grossMargin,
    top_products:  topProducts.map((p: any) => ({
      name:       p.name,
      unit:       p.unit,
      total_qty:  Number(p.total_qty),
      total_cost: Number(p.total_cost),
    })),
  })
})

// ── GET /alimentation/entries ─────────────────────────────────────────────────
alimentationRoutes.get('/entries', zValidator('query', AlimEntriesQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to, status } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters: any[] = []
  if (from)   filters.push(db`ae.entry_date >= ${from}`)
  if (to)     filters.push(db`ae.entry_date <= ${to}`)
  if (status) filters.push(db`ae.status = ${status}`)
  const where = filters.length
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT
      ae.*,
      s.name AS supplier_name,
      COUNT(*) OVER() AS _total,
      COALESCE(
        json_agg(
          json_build_object(
            'id',                     aei.id,
            'product_id',             aei.product_id,
            'product_name',           aei.product_name,
            'quantity',               aei.quantity,
            'unit',                   aei.unit,
            'purchase_price_per_unit',aei.purchase_price_per_unit,
            'line_total',             aei.line_total,
            'expiry_date',            aei.expiry_date
          ) ORDER BY aei.created_at
        ) FILTER (WHERE aei.id IS NOT NULL), '[]'
      ) AS items
    FROM alimentation_entries ae
    LEFT JOIN suppliers s ON s.id = ae.supplier_id
    LEFT JOIN alimentation_entry_items aei ON aei.entry_id = ae.id
    ${where}
    GROUP BY ae.id, s.name
    ORDER BY ae.entry_date DESC, ae.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number((rows[0] as any)._total) : 0
  return c.json({
    data: rows.map(({ _total: _, ...r }: any) => r),
    meta: { total, page, limit, pages: Math.ceil(total / limit) },
  })
})

// Quantités (en unités de vente) apportées par une entrée, par produit lié.
// Calcule et mémorise base_quantity (conversion palette/carton → unités) au moment de l'entrée.
async function entryBaseQuantities(tx: any, entryId: string): Promise<Map<string, number>> {
  const rows = await tx`
    SELECT aei.id, aei.product_id, aei.quantity, aei.unit, aei.base_quantity,
           p.units_per_carton, p.cartons_per_pallet, p.track_stock, p.name
    FROM alimentation_entry_items aei
    JOIN alimentation_products p ON p.id = aei.product_id
    WHERE aei.entry_id = ${entryId}
  `
  const totals = new Map<string, number>()
  for (const r of rows) {
    let base = r.base_quantity
    if (base === null || base === undefined) {
      // Produit suivi : un carton/une palette sans conditionnement configuré est refusé (pas de conversion silencieuse)
      try { base = Number(r.quantity) * unitFactor(r, r.unit, !!r.track_stock) }
      catch (e) { throw Errors.badRequest(`« ${r.name} » : ${(e as Error).message}`) }
      await tx`UPDATE alimentation_entry_items SET base_quantity = ${base} WHERE id = ${r.id}`
    }
    totals.set(r.product_id, (totals.get(r.product_id) ?? 0) + Number(base))
  }
  return totals
}

// Dernier prix d'achat réel, ramené à l'unité de vente
async function syncPurchasePrices(tx: any, entryId: string) {
  await tx`
    UPDATE alimentation_products ap
    SET purchase_price = ec.last_price
    FROM (
      SELECT DISTINCT ON (aei.product_id)
        aei.product_id,
        aei.line_total / NULLIF(COALESCE(aei.base_quantity, aei.quantity), 0) AS last_price
      FROM alimentation_entry_items aei
      JOIN alimentation_entries ae2 ON ae2.id = aei.entry_id
      WHERE aei.product_id = ANY(
        SELECT DISTINCT product_id FROM alimentation_entry_items
        WHERE entry_id = ${entryId} AND product_id IS NOT NULL
      )
      ORDER BY aei.product_id, ae2.entry_date DESC, ae2.created_at DESC, aei.created_at DESC
    ) ec
    WHERE ap.id = ec.product_id AND ec.last_price IS NOT NULL
  `
}

// ── POST /alimentation/entries ────────────────────────────────────────────────
alimentationRoutes.post('/entries', requireRole('admin', 'manager', 'employee'), zValidator('json', CreateAlimEntrySchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const { entry_code, entry_date, supplier_id, notes, items } = c.req.valid('json')

  const [existing] = await db`SELECT id FROM alimentation_entries WHERE entry_code = ${entry_code}`
  if (existing) throw Errors.conflict('Code d\'entrée déjà utilisé')

  const total_cost = items.reduce((s, i) => s + i.quantity * i.purchase_price_per_unit, 0)

  const entry = await db.begin(async (tx) => {
    const [ent] = await tx`
      INSERT INTO alimentation_entries (entry_code, entry_date, supplier_id, notes, total_cost)
      VALUES (${entry_code}, ${entry_date}, ${supplier_id ?? null}, ${notes ?? null}, ${total_cost})
      RETURNING *
    `
    const rows = items.map(i => ({
      entry_id:                ent.id,
      product_id:              i.product_id ?? null,
      product_name:            i.product_name,
      quantity:                i.quantity,
      unit:                    i.unit ?? 'unité',
      purchase_price_per_unit: i.purchase_price_per_unit,
      line_total:              i.quantity * i.purchase_price_per_unit,
      expiry_date:             i.expiry_date ?? null,
    }))
    await tx`INSERT INTO alimentation_entry_items ${tx(rows)}`

    // Auto-lier product_id pour les items sans ID dont le nom match le catalogue (case-insensitive)
    await tx`
      UPDATE alimentation_entry_items aei
      SET product_id = p.id
      FROM alimentation_products p
      WHERE aei.entry_id = ${ent.id}
        AND aei.product_id IS NULL
        AND LOWER(TRIM(aei.product_name)) = LOWER(TRIM(p.name))
    `

    // Stock (en unités de vente) + journal des mouvements
    const stock = new AlimStockService(tx)
    for (const [productId, qty] of await entryBaseQuantities(tx, ent.id)) {
      await stock.move({ productId, delta: qty, type: 'entry', entryId: ent.id, note: `Entrée ${entry_code}`, userId: user.id })
    }
    await syncPurchasePrices(tx, ent.id)
    return ent
  })

  return c.json(entry, 201)
})

// ── PUT /alimentation/entries/:id ─────────────────────────────────────────────
alimentationRoutes.put('/entries/:id', requireRole('admin', 'manager'), zValidator('json', UpdateAlimEntrySchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const id = c.req.param('id')
  const { items: newItems, ...headerFields } = c.req.valid('json')

  const updatedEntry = await db.begin(async (tx) => {
    let totalCost: number | undefined

    if (newItems && newItems.length > 0) {
      // Quantités apportées avant modification (pour n'appliquer que la différence)
      const before = await entryBaseQuantities(tx, id)

      await tx`DELETE FROM alimentation_entry_items WHERE entry_id = ${id}`

      const rows = newItems.map(i => ({
        entry_id: id,
        product_id: i.product_id ?? null,
        product_name: i.product_name,
        quantity: i.quantity,
        unit: i.unit ?? 'unité',
        purchase_price_per_unit: i.purchase_price_per_unit,
        line_total: i.quantity * i.purchase_price_per_unit,
        expiry_date: i.expiry_date ?? null,
      }))
      await tx`INSERT INTO alimentation_entry_items ${tx(rows)}`

      // Auto-lier product_id pour les items sans ID dont le nom match le catalogue
      await tx`
        UPDATE alimentation_entry_items aei
        SET product_id = p.id
        FROM alimentation_products p
        WHERE aei.entry_id = ${id}
          AND aei.product_id IS NULL
          AND LOWER(TRIM(aei.product_name)) = LOWER(TRIM(p.name))
      `

      // Appliquer uniquement l'écart par produit (évite un passage négatif intermédiaire)
      const after = await entryBaseQuantities(tx, id)
      const stock = new AlimStockService(tx)
      for (const productId of new Set([...before.keys(), ...after.keys()])) {
        const delta = (after.get(productId) ?? 0) - (before.get(productId) ?? 0)
        if (Math.abs(delta) < 0.0005) continue
        await stock.move({
          productId, delta, type: delta > 0 ? 'entry' : 'entry_reversal', entryId: id,
          note: 'Modification entrée', userId: user.id,
        })
      }
      await syncPurchasePrices(tx, id)

      totalCost = newItems.reduce((s, i) => s + i.quantity * i.purchase_price_per_unit, 0)
    }

    const updateBody: Record<string, unknown> = { ...headerFields, updated_at: new Date() }
    if (totalCost !== undefined) updateBody.total_cost = totalCost

    const [entry] = await tx`UPDATE alimentation_entries SET ${tx(updateBody)} WHERE id = ${id} RETURNING *`
    if (!entry) throw Errors.notFound('Entrée')
    return entry
  })

  return c.json(updatedEntry)
})

// ── DELETE /alimentation/entries/:id ──────────────────────────────────────────
alimentationRoutes.delete('/entries/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')

  await db.begin(async (tx) => {
    const [ent] = await tx`SELECT entry_code FROM alimentation_entries WHERE id = ${id}`
    if (!ent) throw Errors.notFound('Entrée')
    const stock = new AlimStockService(tx)
    for (const [productId, qty] of await entryBaseQuantities(tx, id)) {
      await stock.move({
        productId, delta: -qty, type: 'entry_reversal', entryId: id,
        note: `Suppression entrée ${ent.entry_code}`, userId: c.get('user').id,
      })
    }
    const [deleted] = await tx`DELETE FROM alimentation_entries WHERE id = ${id} RETURNING id`
    if (!deleted) throw Errors.notFound('Entrée')
  })

  return c.json({ success: true })
})

// ── GET /alimentation/stock ───────────────────────────────────────────────────
// Stock en temps réel, en unités de vente + décomposition palettes / cartons / unités
alimentationRoutes.get('/stock', async (c) => {
  const db = c.get('db')
  const prods = await db`
    SELECT p.id, p.name, p.stock_quantity, p.available, p.track_stock, p.base_unit,
           p.units_per_carton, p.cartons_per_pallet, p.low_stock_threshold, p.purchase_price, p.price,
           c.name AS category_name,
           (SELECT MAX(m.created_at) FROM alimentation_stock_movements m WHERE m.product_id = p.id) AS last_movement_at
    FROM alimentation_products p
    LEFT JOIN alimentation_categories c ON c.id = p.category_id
    WHERE p.available = true
    ORDER BY c.sort_order NULLS LAST, c.name NULLS LAST, p.name
  `
  return c.json(prods.map((p: any) => {
    const stock = Number(p.stock_quantity)
    return {
      ...p,
      stock_quantity: stock,
      low_stock_threshold: Number(p.low_stock_threshold),
      breakdown: breakdown(p, stock),
      low: p.track_stock && stock <= Number(p.low_stock_threshold),
    }
  }))
})

// ── POST /alimentation/stock/adjust ─── inventaire, ajout, retrait/perte ──────
alimentationRoutes.post('/stock/adjust', requireRole('admin', 'manager'), zValidator('json', StockAdjustSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const result = await db.begin(async (tx) => {
    const [p] = await tx<{ units_per_carton: number | null; cartons_per_pallet: number | null }[]>`SELECT units_per_carton, cartons_per_pallet FROM alimentation_products WHERE id = ${body.product_id}`
    if (!p) throw Errors.notFound('Produit alimentation')
    const qty = toBaseUnits(p, { pallets: body.pallets, cartons: body.cartons, units: body.units })
    const stock = new AlimStockService(tx)
    if (body.mode === 'set') return stock.setCounted(body.product_id, qty, body.reason, user.id)
    if (qty <= 0) throw Errors.badRequest('Quantité requise')
    return stock.move({
      productId: body.product_id,
      delta: body.mode === 'add' ? qty : -qty,
      type: body.mode === 'remove' && body.is_loss ? 'loss' : 'adjustment',
      note: body.reason,
      userId: user.id,
    })
  })
  return c.json({ success: true, ...result })
})

// ── GET /alimentation/stock/movements ─── historique entrées / sorties / ajustements
alimentationRoutes.get('/stock/movements', zValidator('query', z.object({
  product_id: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
})), async (c) => {
  const db = c.get('db')
  const { product_id, limit } = c.req.valid('query')
  const rows = await db`
    SELECT m.*, p.name AS product_name, p.base_unit, u.full_name AS user_name, ae.entry_code
    FROM alimentation_stock_movements m
    JOIN alimentation_products p ON p.id = m.product_id
    LEFT JOIN users u ON u.id = m.created_by
    LEFT JOIN alimentation_entries ae ON ae.id = m.entry_id
    ${product_id ? db`WHERE m.product_id = ${product_id}` : db``}
    ORDER BY m.created_at DESC
    LIMIT ${limit}
  `
  return c.json(rows.map((r: any) => ({ ...r, quantity: Number(r.quantity), stock_after: Number(r.stock_after) })))
})

// ── GET /alimentation/product-profitability ───────────────────────────────────
const ProfitabilityQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'year', 'custom']).default('month'),
  from: z.string().optional(),
  to: z.string().optional(),
})

alimentationRoutes.get('/product-profitability', zValidator('query', ProfitabilityQuerySchema), async (c) => {
  const db = c.get('db')
  const { period, from, to } = c.req.valid('query')
  const range = periodRange(period, from, to)

  const rows = await db`
    WITH
    -- ── Alimentation : ventes agrégées par nom exact du produit ─────────────
    alim_rev AS (
      SELECT
        LOWER(TRIM(si.product_name))  AS pkey,
        SUM(si.quantity)::numeric     AS qty_sold,
        COALESCE(SUM(si.subtotal), 0) AS ca
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      WHERE s.source = 'alimentation'
        AND s.created_at >= ${range.from}
        AND s.created_at <= ${range.to}
        AND s.flagged = false
      GROUP BY LOWER(TRIM(si.product_name))
    ),
    -- ── Alimentation : prix d'achat le plus récent ───────────────────────────
    alim_costs AS (
      SELECT DISTINCT ON (aei.product_id)
        aei.product_id,
        aei.purchase_price_per_unit AS avg_unit_cost
      FROM alimentation_entry_items aei
      JOIN alimentation_entries ae ON ae.id = aei.entry_id
      WHERE aei.product_id IS NOT NULL
      ORDER BY aei.product_id, ae.entry_date DESC, ae.created_at DESC, aei.created_at DESC
    ),
    -- ── Boucherie F&L : catalogue consolidé par nom (dédoublonnage) ─────────
    fl_cat AS (
      SELECT DISTINCT ON (LOWER(TRIM(name)))
        LOWER(TRIM(name))  AS pkey,
        name,
        sale_price,
        purchase_price,
        unit
      FROM products
      WHERE category = 'Fruits & Légumes'
      ORDER BY LOWER(TRIM(name)),
        CASE WHEN purchase_price > 0 THEN 0 ELSE 1 END,
        active DESC NULLS LAST
    ),
    -- ── Boucherie F&L : ventes agrégées par nom produit ─────────────────────
    fl_rev AS (
      SELECT
        LOWER(TRIM(si.product_name)) AS pkey,
        SUM(si.quantity)::numeric    AS qty_sold,
        COALESCE(SUM(si.subtotal), 0)::numeric AS ca
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE p.category = 'Fruits & Légumes'
        AND s.source = 'pos'
        AND s.flagged = false
        AND s.created_at >= ${range.from}
        AND s.created_at <= ${range.to}
      GROUP BY LOWER(TRIM(si.product_name))
    )

    -- ── Produits alimentation ────────────────────────────────────────────────
    SELECT
      p.id::text                                                          AS id,
      p.name,
      p.price::numeric                                                    AS sale_price,
      p.purchase_price::numeric                                           AS purchase_price,
      p.available,
      p.sold_by_weight,
      c.name                                                              AS category_name,
      c.sort_order                                                        AS cat_sort,
      COALESCE(r.qty_sold, 0)                                             AS qty_sold,
      COALESCE(r.ca, 0)                                                   AS ca,
      COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0))             AS avg_unit_cost,
      COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0), 0) * COALESCE(r.qty_sold, 0) AS total_cost,
      COALESCE(r.ca, 0) - COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0), 0) * COALESCE(r.qty_sold, 0) AS gross_profit,
      CASE
        WHEN COALESCE(r.ca, 0) > 0
        THEN ROUND(
          ((COALESCE(r.ca, 0) - COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0), 0) * COALESCE(r.qty_sold, 0))
           / COALESCE(r.ca, 0)) * 100::numeric, 1)
        WHEN p.price > 0
          AND COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0)) IS NOT NULL
          AND r.qty_sold IS NULL
        THEN ROUND(
          ((p.price - COALESCE(ec.avg_unit_cost, NULLIF(p.purchase_price, 0)))::numeric / p.price::numeric) * 100, 1)
        ELSE NULL
      END                                                                 AS margin_pct,
      'alimentation'::text                                                AS source
    FROM alimentation_products p
    LEFT JOIN alimentation_categories c ON c.id = p.category_id
    LEFT JOIN alim_rev   r  ON r.pkey        = LOWER(TRIM(p.name))
    LEFT JOIN alim_costs ec ON ec.product_id = p.id

    UNION ALL

    -- ── Produits Fruits & Légumes boucherie ──────────────────────────────────
    SELECT
      ('fl_' || md5(fc.pkey))::text                                       AS id,
      fc.name,
      fc.sale_price::numeric                                              AS sale_price,
      fc.purchase_price::numeric                                          AS purchase_price,
      true                                                                AS available,
      true                                                                AS sold_by_weight,
      'Fruits & Légumes'::text                                            AS category_name,
      999                                                                 AS cat_sort,
      COALESCE(fr.qty_sold, 0)                                            AS qty_sold,
      COALESCE(fr.ca, 0)                                                  AS ca,
      NULLIF(fc.purchase_price, 0)::numeric                               AS avg_unit_cost,
      COALESCE(NULLIF(fc.purchase_price, 0), 0)::numeric * COALESCE(fr.qty_sold, 0) AS total_cost,
      COALESCE(fr.ca, 0) - COALESCE(NULLIF(fc.purchase_price, 0), 0)::numeric * COALESCE(fr.qty_sold, 0) AS gross_profit,
      CASE
        WHEN COALESCE(fr.ca, 0) > 0 AND NULLIF(fc.purchase_price, 0) IS NOT NULL
        THEN ROUND(
          ((COALESCE(fr.ca, 0) - fc.purchase_price::numeric * COALESCE(fr.qty_sold, 0))
           / COALESCE(fr.ca, 0)) * 100::numeric, 1)
        WHEN COALESCE(fr.ca, 0) > 0 AND NULLIF(fc.purchase_price, 0) IS NULL
        THEN NULL
        WHEN fc.sale_price > 0 AND NULLIF(fc.purchase_price, 0) IS NOT NULL AND fr.qty_sold IS NULL
        THEN ROUND(((fc.sale_price - fc.purchase_price)::numeric / fc.sale_price::numeric) * 100, 1)
        ELSE NULL
      END                                                                 AS margin_pct,
      'boucherie'::text                                                   AS source
    FROM fl_cat fc
    LEFT JOIN fl_rev fr ON fr.pkey = fc.pkey

    ORDER BY cat_sort NULLS LAST, category_name NULLS LAST, name
  `

  const products = rows.map((r: any) => ({
    id:              String(r.id),
    name:            r.name,
    sale_price:      Number(r.sale_price),
    purchase_price:  Number(r.purchase_price),
    avg_unit_cost:   r.avg_unit_cost !== null ? Number(r.avg_unit_cost) : null,
    available:       r.available,
    sold_by_weight:  Boolean(r.sold_by_weight),
    category_name:   r.category_name,
    source:          r.source as string,
    qty_sold:        Number(r.qty_sold),
    ca:              Number(r.ca),
    total_cost:      Number(r.total_cost),
    gross_profit:    Number(r.gross_profit),
    margin_pct:      r.margin_pct !== null ? Number(r.margin_pct) : null,
  }))

  const totCA     = products.reduce((s: number, r: any) => s + r.ca, 0)
  const totCost   = products.reduce((s: number, r: any) => s + r.total_cost, 0)
  const totProfit = products.reduce((s: number, r: any) => s + r.gross_profit, 0)
  const totQty    = products.reduce((s: number, r: any) => s + r.qty_sold, 0)

  return c.json({
    range,
    products,
    totals: {
      ca:             totCA,
      total_cost:     totCost,
      gross_profit:   totProfit,
      qty_sold:       totQty,
      overall_margin: totCA > 0 ? Math.round((totProfit / totCA) * 100 * 10) / 10 : 0,
    },
  })
})

// ── POST /alimentation/checkout ───────────────────────────────────────────────
alimentationRoutes.post('/checkout', zValidator('json', CheckoutSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const { items, payment_method, sale_date } = c.req.valid('json')

  const total = items.reduce((s, i) => s + i.quantity * i.unit_price, 0)
  const saleDate = parseSaleDate(sale_date)

  const sale = await db.begin(async (tx) => {
    const [sale] = await tx`
      INSERT INTO sales (cashier_id, total, discount, payment_method, points_used, points_earned, source, created_at)
      VALUES (${user.id}, ${total}, 0, ${payment_method}, 0, 0, 'alimentation', ${saleDate})
      RETURNING *
    `
    if (total > 0) {
      await tx`INSERT INTO sale_payments (sale_id, payment_method, amount) VALUES (${sale.id}, ${payment_method}, ${total})`
    }
    // Produits du catalogue alimentation encore existants (id conservé pour le stock)
    const ids = [...new Set(items.map((i) => i.product_id))]
    const known = new Set((await tx`SELECT id FROM alimentation_products WHERE id = ANY(${ids})`).map((r: any) => r.id as string))
    const saleItems = items.map((item) => ({
      sale_id: sale.id,
      product_id: null,
      alimentation_product_id: known.has(item.product_id) ? item.product_id : null,
      product_name: item.name,
      quantity: item.quantity,
      unit_price: item.unit_price,
      subtotal: item.quantity * item.unit_price,
    }))
    await tx`INSERT INTO sale_items ${tx(saleItems)}`

    // Déduction automatique (produits suivis) — refuse la vente si le stock est insuffisant
    await new AlimStockService(tx).deductSale(saleItems, sale.id as string, user.id)
    return sale
  })

  return c.json({ sale_id: sale.id, total, success: true }, 201)
})
