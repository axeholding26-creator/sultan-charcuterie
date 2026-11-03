import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import type { AppContext } from '../types/index.js'
import { CreateSaleSchema, SalesQuerySchema, UpdateSaleSchema } from '../schemas/index.js'
import { InventoryService } from '../services/inventory.js'
import { LoyaltyService } from '../services/loyalty.js'
import { AlimStockService } from '../services/alim-stock.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { generateSaleNumber, normalizePayments, parseSaleDate } from '../lib/utils.js'

export const salesRoutes = new Hono<AppContext>()
salesRoutes.use('*', requireAuth)

// ── GET /sales ────────────────────────────────────────────────────────────
salesRoutes.get('/', zValidator('query', SalesQuerySchema), async (c) => {
  const db = c.get('db')
  const { page, limit, from, to, payment_method, customer_id, cashier_id, flagged } = c.req.valid('query')
  const offset = (page - 1) * limit

  const filters = []
  if (from) filters.push(db`s.created_at >= ${from}`)
  if (to) filters.push(db`s.created_at <= ${to}`)
  if (payment_method) filters.push(db`s.payment_method = ${payment_method}`)
  if (customer_id) filters.push(db`s.customer_id = ${customer_id}::uuid`)
  if (cashier_id) filters.push(db`s.cashier_id = ${cashier_id}::uuid`)
  if (flagged !== undefined) filters.push(db`s.flagged = ${flagged}`)

  const where = filters.length > 0
    ? db`WHERE ${filters.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT
      s.*,
      json_build_object('id', c.id, 'full_name', c.full_name, 'phone', c.phone) AS customers,
      COALESCE(
        json_agg(
          json_build_object('id', si.id, 'product_id', si.product_id, 'product_name', si.product_name, 'quantity', si.quantity, 'unit_price', si.unit_price, 'subtotal', si.subtotal, 'lot_id', si.lot_id)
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
      AND flagged = false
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
      ) AS sale_items,
      (
        SELECT COALESCE(json_agg(json_build_object('method', sp.payment_method, 'amount', sp.amount) ORDER BY sp.created_at), '[]')
        FROM sale_payments sp WHERE sp.sale_id = s.id
      ) AS payments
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

  const totalPaid = body.payments.reduce((s, p) => s + p.amount, 0)
  if (totalPaid < total - 1) throw Errors.badRequest(`Montant insuffisant : reçu ${totalPaid} XAF pour un total de ${total} XAF`)

  // 'mixte' si plusieurs modes, sinon le mode unique
  // Montants réellement encaissés (monnaie rendue déduite) : c'est ce qui compte en caisse
  const encaissements = normalizePayments(body.payments, total)
  const effectivePaymentMethod = encaissements.length > 1 ? 'mixte' : (encaissements[0]?.method ?? body.payments[0].method)
  const saleDate = parseSaleDate(body.sale_date)

  const { sale, saleItems, customer, pointsEarned } = await db.begin(async (tx) => {
    const txInventory = new InventoryService(tx as any)
    const txLoyalty = new LoyaltyService(tx as any, settings as any)

    const [sale] = await tx`
      INSERT INTO sales (cashier_id, customer_id, total, discount, payment_method, points_used, points_earned, created_at)
      VALUES (${user.id}, ${body.customer_id ?? null}, ${total}, ${totalDiscount}, ${effectivePaymentMethod}, ${body.points_used}, 0, ${saleDate})
      RETURNING *
    `
    if (!sale) throw Errors.internal('Erreur enregistrement vente')

    // Détail des paiements
    const paymentRows = encaissements.map((p) => ({
      sale_id: sale.id,
      payment_method: p.method,
      amount: p.amount,
    }))
    if (paymentRows.length > 0) await tx`INSERT INTO sale_payments ${tx(paymentRows)}`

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
        payments: body.payments,
        payment_method: effectivePaymentMethod,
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

// ── POST /sales/:id/flag ──────────────────────────────────────────────────
salesRoutes.post('/:id/flag', async (c) => {
  const db = c.get('db')
  const body = await c.req.json().catch(() => ({})) as { reason?: string }
  const [sale] = await db`
    UPDATE sales SET flagged = true, flag_reason = ${body.reason ?? ''} WHERE id = ${c.req.param('id')} RETURNING id
  `
  if (!sale) throw Errors.notFound('Vente')
  return c.json({ success: true })
})

// ── DELETE /sales/:id/flag ────────────────────────────────────────────────
salesRoutes.delete('/:id/flag', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  await db`UPDATE sales SET flagged = false, flag_reason = null WHERE id = ${c.req.param('id')}`
  return c.json({ success: true })
})

// ── PATCH /sales/:id/flag ── signaler ou désignaler (route unifiée) ───────
salesRoutes.patch('/:id/flag', async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const saleId = c.req.param('id')
  const body = await c.req.json().catch(() => ({})) as { reason?: string | null }

  if (body.reason === null || body.reason === undefined || body.reason === '') {
    if (user.role !== 'admin' && user.role !== 'manager') {
      return c.json({ error: 'Accès refusé — admin ou gérant requis pour désignaler' }, 403)
    }
    await db`UPDATE sales SET flagged = false, flag_reason = null WHERE id = ${saleId}`
  } else {
    const [sale] = await db`
      UPDATE sales SET flagged = true, flag_reason = ${body.reason} WHERE id = ${saleId} RETURNING id
    `
    if (!sale) throw Errors.notFound('Vente')
  }
  return c.json({ success: true })
})

// ── GET /sales/:id/modifications ─────────────────────────────────────────
salesRoutes.get('/:id/modifications', async (c) => {
  const db = c.get('db')
  const mods = await db`
    SELECT sm.*, u.full_name AS modifier_name
    FROM sale_modifications sm
    LEFT JOIN users u ON u.id = sm.modified_by
    WHERE sm.sale_id = ${c.req.param('id')}
    ORDER BY sm.modified_at DESC
  `
  return c.json(mods)
})

// ── PUT /sales/:id ─── Modification d'un ticket ───────────────────────────
salesRoutes.put('/:id', requireRole('admin', 'manager'), zValidator('json', UpdateSaleSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const saleId = c.req.param('id')
  const body = c.req.valid('json')

  // Récupérer la vente actuelle avec ses articles (product_id nécessaire pour restaurer le stock)
  const [sale] = await db`
    SELECT s.*,
      COALESCE(
        json_agg(json_build_object('product_id', si.product_id::text, 'quantity', si.quantity, 'product_name', si.product_name,
                                   'alimentation_product_id', si.alimentation_product_id::text))
        FILTER (WHERE si.id IS NOT NULL), '[]'
      ) AS sale_items
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    WHERE s.id = ${saleId}
    GROUP BY s.id
  `
  if (!sale) throw Errors.notFound('Vente')

  const subtotal = body.items.reduce((s, i) => s + i.quantity * i.unit_price, 0)
  const total = Math.max(0, subtotal - body.discount)

  const oldItems = sale.sale_items as Array<{ product_id: string | null; quantity: number; product_name: string; alimentation_product_id: string | null }>
  const isPosSale = !sale.source || sale.source === 'pos'
  const isAlimSale = sale.source === 'alimentation'
  // Produit alimentation des lignes : fourni par le client, sinon repris de la ligne d'origine du même nom
  const alimIdByName = new Map(oldItems.filter((i) => i.alimentation_product_id).map((i) => [i.product_name, i.alimentation_product_id]))

  await db.begin(async (tx) => {
    const txInventory = new InventoryService(tx as any)

    let productMap = new Map<string, { name: string; stock: number; unit: string }>()

    if (isPosSale) {
      // 1. Restaurer le stock des anciens articles boucherie
      await txInventory.restoreStock(oldItems, saleId, user.id)

      // 2. Valider les nouveaux articles (stock dispo après restauration)
      productMap = await txInventory.validateStock(body.items as any)
    }

    const txAlimStock = new AlimStockService(tx)
    if (isAlimSale) await txAlimStock.restoreSale(oldItems, saleId, user.id, 'Modification ticket')

    // Répartition des encaissements après modification
    let newPayments: Array<{ method: string; amount: number }>
    if (body.payment_method === 'mixte') {
      // On garde la répartition mixte d'origine, ramenée au nouveau total
      const oldRows = await tx`SELECT payment_method, amount FROM sale_payments WHERE sale_id = ${saleId}`
      const oldLines = normalizePayments(
        oldRows.map((r: any) => ({ method: r.payment_method as string, amount: Number(r.amount) })),
        Number(sale.total),
      )
      const oldSum = oldLines.reduce((a, p) => a + p.amount, 0)
      if (oldLines.length === 0 || oldSum <= 0) throw Errors.badRequest('Répartition mixte introuvable : choisissez un mode de paiement')
      let remaining = total
      newPayments = oldLines.map((p, i) => {
        const amount = i === oldLines.length - 1 ? remaining : Math.round(p.amount * total / oldSum)
        remaining -= amount
        return { method: p.method, amount }
      }).filter((p) => p.amount > 0)
    } else {
      newPayments = total > 0 ? [{ method: body.payment_method, amount: total }] : []
    }

    // 3. Supprimer anciens articles et paiements
    await tx`DELETE FROM sale_items WHERE sale_id = ${saleId}`
    await tx`DELETE FROM sale_payments WHERE sale_id = ${saleId}`

    // 4. Insérer les nouveaux articles
    const newSaleItems = body.items.map((item) => ({
      sale_id: saleId,
      product_id: item.product_id ?? null,
      product_name: (item.product_id && productMap.has(item.product_id))
        ? productMap.get(item.product_id)!.name
        : (item.product_name ?? 'Article'),
      quantity: item.quantity,
      unit_price: item.unit_price,
      subtotal: item.quantity * item.unit_price,
      lot_id: item.lot_id ?? null,
      alimentation_product_id: isAlimSale
        ? (item.alimentation_product_id ?? alimIdByName.get(item.product_name ?? '') ?? null)
        : null,
    }))
    await tx`INSERT INTO sale_items ${tx(newSaleItems)}`
    if (isAlimSale) await txAlimStock.deductSale(newSaleItems, saleId, user.id)

    // 5. Insérer les nouveaux paiements
    if (newPayments.length > 0) {
      await tx`INSERT INTO sale_payments ${tx(newPayments.map((p) => ({ sale_id: saleId, payment_method: p.method, amount: p.amount })))}`
    }

    if (isPosSale) {
      // 6. Déduire le nouveau stock boucherie uniquement
      await txInventory.deductStock(body.items as any, saleId, user.id)
    }

    // 7. Mettre à jour la vente
    await tx`
      UPDATE sales
      SET total = ${total}, discount = ${body.discount}, payment_method = ${body.payment_method},
          modified_count = modified_count + 1
      WHERE id = ${saleId}
    `

    // 7b. Garder la commande d'origine (shawarma / gérant) synchronisée avec la vente
    if (body.payment_method !== 'mixte') {
      await tx`UPDATE shawarma_orders SET payment_method = ${body.payment_method}, total = ${total} WHERE sale_id = ${saleId}`
      await tx`UPDATE shop_orders SET payment_method = ${body.payment_method}, total = ${total}, updated_at = NOW() WHERE sale_id = ${saleId}`
    }

    // 8. Journaliser la modification
    await tx`
      INSERT INTO sale_modifications
        (sale_id, modified_by, reason, old_total, new_total, old_payment_method, new_payment_method, old_items, new_items)
      VALUES (
        ${saleId}, ${user.id}, ${body.reason},
        ${Number(sale.total)}, ${total},
        ${String(sale.payment_method)}, ${body.payment_method},
        ${tx.json(oldItems)}, ${tx.json(newSaleItems)}
      )
    `
  })

  return c.json({ success: true, message: 'Vente modifiée et stock ajusté' })
})

// ── DELETE /sales/:id ─────────────────────────────────────────────────────
salesRoutes.delete('/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const saleId = c.req.param('id')

  const [sale] = await db`
    SELECT s.*, COALESCE(json_agg(json_build_object('product_id', si.product_id, 'quantity', si.quantity, 'alimentation_product_id', si.alimentation_product_id)) FILTER (WHERE si.id IS NOT NULL), '[]') AS sale_items
    FROM sales s
    LEFT JOIN sale_items si ON si.sale_id = s.id
    WHERE s.id = ${saleId}
    GROUP BY s.id
  `
  if (!sale) throw Errors.notFound('Vente')

  const inventory = new InventoryService(db)
  await inventory.restoreStock(sale.sale_items as Array<{ product_id: string; quantity: number }>, saleId, user.id)
  if (sale.source === 'alimentation') {
    await db.begin((tx) => new AlimStockService(tx).restoreSale(sale.sale_items as any, saleId, user.id, 'Annulation vente'))
  }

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
