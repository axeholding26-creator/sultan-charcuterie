// Tests de validation : caisse (paiements / clôture) et stock alimentation.
//
//   npm test          (depuis backend/)
//
// Les tests d'intégration passent par les vraies routes HTTP, sur la vraie base,
// mais à l'intérieur d'une transaction ANNULÉE à la fin : aucune donnée n'est conservée.
import 'dotenv/config'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import { Hono } from 'hono'
import { sql } from '../src/lib/db.js'
import { isApiError } from '../src/lib/errors.js'
import { normalizePayments, parseSaleDate } from '../src/lib/utils.js'
import { breakdown, toBaseUnits, unitFactor } from '../src/services/alim-stock.js'
import { paymentBreakdown } from '../src/services/payments.js'
import { alimentationRoutes } from '../src/routes/alimentation.js'
import { salesRoutes } from '../src/routes/sales.js'
import { shawarmaRoutes } from '../src/routes/shawarma.js'
import { reportsRoutes } from '../src/routes/reports.js'
import { shopOrdersRoutes } from '../src/routes/shop-orders.js'

// ── Unitaires ───────────────────────────────────────────────────────────────

const JUS = { units_per_carton: 12, cartons_per_pallet: 24 }

test('conversion conditionnements : 1 palette = 24 cartons × 12 bouteilles', () => {
  assert.equal(unitFactor(JUS, 'palette'), 288)
  assert.equal(unitFactor(JUS, 'carton'), 12)
  assert.equal(unitFactor(JUS, 'unité'), 1)
  assert.equal(toBaseUnits(JUS, { pallets: 10 }), 2880)
  assert.equal(toBaseUnits(JUS, { pallets: 1, cartons: 2, units: 5 }), 288 + 24 + 5)
  assert.deepEqual(breakdown(JUS, 2879), { pallets: 9, cartons: 23, units: 11 })
})

test('conditionnement non configuré : refusé en saisie stricte, neutre sinon', () => {
  const nu = { units_per_carton: null, cartons_per_pallet: null }
  assert.equal(unitFactor(nu, 'carton'), 1)
  assert.throws(() => toBaseUnits(nu, { pallets: 1 }), /palette non configuré/)
})

test('paiements : la monnaie rendue est retirée des espèces', () => {
  assert.deepEqual(normalizePayments([{ method: 'cash', amount: 10000 }], 8500), [{ method: 'cash', amount: 8500 }])
  assert.deepEqual(
    normalizePayments([{ method: 'cash', amount: 10000 }, { method: 'orange_money', amount: 5000 }], 13000),
    [{ method: 'cash', amount: 8000 }, { method: 'orange_money', amount: 5000 }],
  )
})

test('date de vente différée : future ou invalide refusée', () => {
  assert.throws(() => parseSaleDate('pas-une-date'))
  assert.throws(() => parseSaleDate(new Date(Date.now() + 86400000).toISOString()))
  assert.equal(parseSaleDate('2026-01-15T11:00:00.000Z').toISOString(), '2026-01-15T11:00:00.000Z')
})

// ── Intégration (transaction annulée) ───────────────────────────────────────

let tx: any
let releaseTx: () => void
let txDone: Promise<unknown>
let app: Hono
let token: string

// La transaction de test remplace la connexion ; les db.begin() des routes deviennent des savepoints.
const asDb = (t: any) => new Proxy(t, {
  get: (target, key) => (key === 'begin' ? (fn: any) => target.savepoint(fn) : target[key]),
})

before(async () => {
  await new Promise<void>((ready) => {
    txDone = sql.begin(async (t) => {
      tx = t
      ready()
      await new Promise<void>((r) => { releaseTx = r })
      throw new Error('ROLLBACK_TEST')
    }).catch((e) => { if (e.message !== 'ROLLBACK_TEST') throw e })
  })
  const [user] = await tx`SELECT id, email FROM users LIMIT 1`
  token = jwt.sign({ userId: user.id, email: user.email, role: 'admin' }, process.env.JWT_SECRET!)

  app = new Hono()
  app.use('*', async (c, next) => { (c as any).set('db', asDb(tx)); await next() })
  app.route('/alimentation', alimentationRoutes)
  app.route('/sales', salesRoutes)
  app.route('/shawarma', shawarmaRoutes)
  app.route('/reports', reportsRoutes)
  app.route('/shop-orders', shopOrdersRoutes)
  app.onError((err, c) => c.json({ error: err.message }, isApiError(err) ? (err.status as 400) : 500))
})

after(async () => {
  releaseTx?.()
  await txDone
  await sql.end()
})

async function call(method: string, path: string, body?: unknown) {
  const res = await app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json: any = await res.json().catch(() => null)
  return { status: res.status, json }
}

const stockOf = async (id: string) =>
  Number((await tx`SELECT stock_quantity FROM alimentation_products WHERE id = ${id}`)[0].stock_quantity)

test('stock alimentation : 10 palettes reçues → vente d\'une bouteille → 2879', async () => {
  const jus = (await call('POST', '/alimentation/products', {
    name: 'TEST Jus orange 33cl', price: 500, track_stock: true, base_unit: 'bouteille',
    units_per_carton: 12, cartons_per_pallet: 24,
  })).json
  assert.equal(await stockOf(jus.id), 0)

  // Réception : 10 palettes
  const entry = await call('POST', '/alimentation/entries', {
    entry_code: `TEST-${Date.now()}`, entry_date: '2026-11-03',
    items: [{ product_id: jus.id, product_name: jus.name, quantity: 10, unit: 'palette', purchase_price_per_unit: 86400 }],
  })
  assert.equal(entry.status, 201, JSON.stringify(entry.json))
  assert.equal(await stockOf(jus.id), 2880)
  const [{ purchase_price }] = await tx`SELECT purchase_price FROM alimentation_products WHERE id = ${jus.id}`
  assert.equal(Number(purchase_price), 300, 'prix d\'achat ramené à la bouteille (86 400 / 288)')

  // Vente d'une bouteille
  const sale = await call('POST', '/alimentation/checkout', {
    items: [{ product_id: jus.id, name: jus.name, quantity: 1, unit_price: 500 }], payment_method: 'cash',
  })
  assert.equal(sale.status, 201, JSON.stringify(sale.json))
  assert.equal(await stockOf(jus.id), 2879)

  // Consultation : décomposition palettes / cartons / bouteilles
  const stock = (await call('GET', '/alimentation/stock')).json.find((p: any) => p.id === jus.id)
  assert.deepEqual(stock.breakdown, { pallets: 9, cartons: 23, units: 11 })

  // Historique : entrée + vente
  const mvts = (await call('GET', `/alimentation/stock/movements?product_id=${jus.id}`)).json
  assert.deepEqual(mvts.map((m: any) => [m.movement_type, m.quantity]), [['sale', -1], ['entry', 2880]])

  // Modification du ticket (1 → 3 bouteilles) puis annulation
  const upd = await call('PUT', `/sales/${sale.json.sale_id}`, {
    reason: 'test', items: [{ product_id: null, product_name: jus.name, quantity: 3, unit_price: 500 }],
    discount: 0, payment_method: 'cash',
  })
  assert.equal(upd.status, 200, JSON.stringify(upd.json))
  assert.equal(await stockOf(jus.id), 2877)
  assert.equal((await call('DELETE', `/sales/${sale.json.sale_id}`)).status, 200)
  assert.equal(await stockOf(jus.id), 2880)
})

test('stock alimentation : vente refusée si stock insuffisant, rien n\'est enregistré', async () => {
  const p = (await call('POST', '/alimentation/products', { name: 'TEST Jus rare', price: 500, track_stock: true })).json
  await call('POST', '/alimentation/stock/adjust', { product_id: p.id, mode: 'set', units: 2, reason: 'inventaire initial' })
  assert.equal(await stockOf(p.id), 2)

  const [{ n: before }] = await tx`SELECT COUNT(*)::int n FROM sales`
  const res = await call('POST', '/alimentation/checkout', {
    items: [{ product_id: p.id, name: p.name, quantity: 3, unit_price: 500 }], payment_method: 'cash',
  })
  assert.equal(res.status, 400)
  assert.match(res.json.error, /Stock insuffisant/)
  assert.equal(await stockOf(p.id), 2)
  const [{ n: afterCount }] = await tx`SELECT COUNT(*)::int n FROM sales`
  assert.equal(afterCount, before, 'la vente refusée n\'a laissé aucune trace')
})

test('stock alimentation : produit non suivi inchangé (comportement historique)', async () => {
  const p = (await call('POST', '/alimentation/products', { name: 'TEST Pain non suivi', price: 100 })).json
  await tx`UPDATE alimentation_products SET stock_quantity = 5 WHERE id = ${p.id}`
  const res = await call('POST', '/alimentation/checkout', {
    items: [{ product_id: p.id, name: p.name, quantity: 50, unit_price: 100 }], payment_method: 'cash',
  })
  assert.equal(res.status, 201)
  assert.equal(await stockOf(p.id), 5)
})

test('stock alimentation : ajustements, pertes et retrait au-delà du stock', async () => {
  const p = (await call('POST', '/alimentation/products', {
    name: 'TEST Jus ajust', price: 500, track_stock: true, units_per_carton: 12,
  })).json
  await call('POST', '/alimentation/stock/adjust', { product_id: p.id, mode: 'add', cartons: 2, reason: 'livraison' })
  assert.equal(await stockOf(p.id), 24)
  await call('POST', '/alimentation/stock/adjust', { product_id: p.id, mode: 'remove', units: 3, reason: 'casse', is_loss: true })
  assert.equal(await stockOf(p.id), 21)
  const tooMuch = await call('POST', '/alimentation/stock/adjust', { product_id: p.id, mode: 'remove', units: 99, reason: 'x' })
  assert.equal(tooMuch.status, 400)
  const palette = await call('POST', '/alimentation/stock/adjust', { product_id: p.id, mode: 'add', pallets: 1, reason: 'x' })
  assert.equal(palette.status, 400, 'palette refusée : cartons par palette non configuré')
  assert.equal(await stockOf(p.id), 21)
})

test('caisse : vente espèces puis passage en Orange Money → la clôture suit', async () => {
  const p = (await call('POST', '/alimentation/products', { name: 'TEST Soda', price: 1000 })).json
  const day = '2026-01-15'
  const sale = await call('POST', '/alimentation/checkout', {
    items: [{ product_id: p.id, name: p.name, quantity: 2, unit_price: 1000 }],
    payment_method: 'cash', sale_date: `${day}T11:00:00.000Z`,
  })
  const zq = `/reports/z-report?from=${encodeURIComponent(`${day}T00:00:00+01:00`)}&to=${encodeURIComponent(`${day}T23:59:59.999+01:00`)}`
  const z1 = (await call('GET', zq)).json
  const cash1 = z1.alimentation.byMethod.cash?.total ?? 0

  const upd = await call('PUT', `/sales/${sale.json.sale_id}`, {
    reason: 'erreur de mode', items: [{ product_name: p.name, quantity: 2, unit_price: 1000 }],
    discount: 0, payment_method: 'orange_money',
  })
  assert.equal(upd.status, 200, JSON.stringify(upd.json))
  const z2 = (await call('GET', zq)).json
  assert.equal(z2.alimentation.byMethod.cash?.total ?? 0, cash1 - 2000)
  assert.equal(z2.alimentation.byMethod.orange_money.total - (z1.alimentation.byMethod.orange_money?.total ?? 0), 2000)
  assert.equal(z2.total, z1.total, 'le total de la journée ne change pas')

  const mods = (await call('GET', `/sales/${sale.json.sale_id}/modifications`)).json
  assert.equal(mods[0].old_payment_method, 'cash')
  assert.equal(mods[0].new_payment_method, 'orange_money')
})

test('caisse : la ventilation par mode retombe toujours sur le total des ventes', async () => {
  const rows = await paymentBreakdown(tx, tx`WHERE s.flagged = false`)
  const [{ total }] = await tx`SELECT COALESCE(SUM(total), 0)::numeric total FROM sales s WHERE s.flagged = false`
  const sum = rows.reduce((a, r) => a + r.total, 0)
  assert.ok(Math.abs(sum - Number(total)) < 0.01, `ventilation ${sum} ≠ ventes ${total}`)
})

test('shawarma : changer le mode d\'une commande encaissée met à jour la vente', async () => {
  const [menu] = await tx`SELECT id FROM shawarma_menu WHERE product_id IS NULL LIMIT 1`
  const [m] = menu ? [menu] : await tx`INSERT INTO shawarma_menu (name, price) VALUES ('TEST menu', 1500) RETURNING id`
  const order = (await call('POST', '/shawarma/orders', {
    items: [{ menu_item_id: m.id, name: 'TEST Shawarma', quantity: 1, unit_price: 1500 }], payment_method: 'cash',
  }))
  assert.equal(order.status, 201, JSON.stringify(order.json))
  const co = await call('POST', `/shawarma/orders/${order.json.id}/checkout`, {})
  assert.equal(co.status, 200, JSON.stringify(co.json))
  const upd = await call('PUT', `/shawarma/orders/${order.json.id}`, { status: 'delivered', payment_method: 'orange_money' })
  assert.equal(upd.status, 200, JSON.stringify(upd.json))
  const [s] = await tx`SELECT payment_method FROM sales WHERE id = ${co.json.sale_id}`
  assert.equal(s.payment_method, 'orange_money')
  const sp = await tx`SELECT payment_method, amount FROM sale_payments WHERE sale_id = ${co.json.sale_id}`
  assert.deepEqual(sp.map((r: any) => [r.payment_method, Number(r.amount)]), [['orange_money', 1500]])
})

test('stock alimentation : entrée en palettes refusée si le conditionnement n\'est pas configuré', async () => {
  const p = (await call('POST', '/alimentation/products', { name: 'TEST Jus sans cond.', price: 500, track_stock: true })).json
  const res = await call('POST', '/alimentation/entries', {
    entry_code: `TEST-NC-${Date.now()}`, entry_date: '2026-11-03',
    items: [{ product_id: p.id, product_name: p.name, quantity: 10, unit: 'palette', purchase_price_per_unit: 1000 }],
  })
  assert.equal(res.status, 400)
  assert.match(res.json.error, /palette non configuré/)
  assert.equal(await stockOf(p.id), 0)
})

test('stock alimentation : suppression d\'une entrée déjà vendue refusée', async () => {
  const p = (await call('POST', '/alimentation/products', { name: 'TEST Jus vendu', price: 500, track_stock: true, units_per_carton: 6 })).json
  const entry = await call('POST', '/alimentation/entries', {
    entry_code: `TEST-DEL-${Date.now()}`, entry_date: '2026-11-03',
    items: [{ product_id: p.id, product_name: p.name, quantity: 1, unit: 'carton', purchase_price_per_unit: 2400 }],
  })
  assert.equal(await stockOf(p.id), 6)
  await call('POST', '/alimentation/checkout', { items: [{ product_id: p.id, name: p.name, quantity: 2, unit_price: 500 }], payment_method: 'cash' })
  const del = await call('DELETE', `/alimentation/entries/${entry.json.id}`)
  assert.equal(del.status, 400)
  assert.equal(await stockOf(p.id), 4)
  // Correction de l'entrée (1 → 2 cartons) : seul l'écart est appliqué
  const upd = await call('PUT', `/alimentation/entries/${entry.json.id}`, {
    items: [{ product_id: p.id, product_name: p.name, quantity: 2, unit: 'carton', purchase_price_per_unit: 2400 }],
  })
  assert.equal(upd.status, 200, JSON.stringify(upd.json))
  assert.equal(await stockOf(p.id), 10)
})

test('shawarma : commande saisie la veille → encaissée au stand à la date de la veille', async () => {
  const [menu] = await tx`SELECT id FROM shawarma_menu WHERE product_id IS NULL LIMIT 1`
  const [m] = menu ? [menu] : await tx`INSERT INTO shawarma_menu (name, price) VALUES ('TEST menu', 1500) RETURNING id`
  const veille = '2026-01-14T11:00:00.000Z'
  const order = await call('POST', '/shawarma/orders', {
    items: [{ menu_item_id: m.id, name: 'TEST Shawarma veille', quantity: 2, unit_price: 1500 }],
    payment_method: 'cash', sale_date: veille,
  })
  assert.equal(order.status, 201, JSON.stringify(order.json))
  // Encaissement sans date : la date saisie avec la commande est reprise
  const co = await call('POST', `/shawarma/orders/${order.json.id}/checkout`, {})
  assert.equal(co.status, 200, JSON.stringify(co.json))
  const [s] = await tx`SELECT created_at, total FROM sales WHERE id = ${co.json.sale_id}`
  assert.equal(new Date(s.created_at).toISOString(), veille)
  const [o] = await tx`SELECT created_at FROM shawarma_orders WHERE id = ${order.json.id}`
  assert.equal(new Date(o.created_at).toISOString(), veille, 'historique du stand au bon jour')
})

test('shawarma : commande de la veille envoyée à la caisse → encaissée à la date de la veille', async () => {
  const veille = '2026-01-14T11:00:00.000Z'
  const so = await call('POST', '/shop-orders', {
    note: '🥙 Shawarma #99', payment_method: 'orange_money', sale_date: veille,
    items: [{ product_name: 'TEST Shawarma', unit: 'pcs', quantity: 1, unit_price: 1500 }],
  })
  assert.equal(so.status, 201, JSON.stringify(so.json))
  const co = await call('POST', `/shop-orders/${so.json.id}/checkout`, {})
  assert.equal(co.status, 200, JSON.stringify(co.json))
  const [s] = await tx`SELECT created_at, source, payment_method FROM sales WHERE id = ${co.json.sale_id}`
  assert.equal(new Date(s.created_at).toISOString(), veille)
  assert.equal(s.source, 'shawarma')
  const sp = await tx`SELECT payment_method, amount FROM sale_payments WHERE sale_id = ${co.json.sale_id}`
  assert.deepEqual(sp.map((r: any) => [r.payment_method, Number(r.amount)]), [['orange_money', 1500]])
})

test('commande : date de vente dans le futur refusée', async () => {
  const [m] = await tx`SELECT id FROM shawarma_menu LIMIT 1`
  const res = await call('POST', '/shawarma/orders', {
    items: [{ menu_item_id: m.id, name: 'TEST futur', quantity: 1, unit_price: 1000 }],
    sale_date: new Date(Date.now() + 3 * 86400000).toISOString(),
  })
  assert.equal(res.status, 400)
})
