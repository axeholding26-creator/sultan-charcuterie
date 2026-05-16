import 'dotenv/config'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { prettyJSON } from 'hono/pretty-json'
import { timing } from 'hono/timing'

import { isApiError } from './lib/errors.js'
import { startCronJobs } from './cron/index.js'

import { authRoutes } from './routes/auth.js'
import { salesRoutes } from './routes/sales.js'
import { productsRoutes } from './routes/products.js'
import { customersRoutes } from './routes/customers.js'
import { suppliersRoutes } from './routes/suppliers.js'
import { purchaseOrdersRoutes } from './routes/purchase-orders.js'
import { lotsRoutes } from './routes/lots.js'
import { stockRoutes } from './routes/stock.js'
import { customerOrdersRoutes } from './routes/customer-orders.js'
import { reportsRoutes } from './routes/reports.js'
import { whatsappRoutes } from './routes/whatsapp.js'
import { settingsRoutes } from './routes/settings.js'
import { shawarmaRoutes } from './routes/shawarma.js'
import { shopOrdersRoutes } from './routes/shop-orders.js'

const app = new Hono()

// ── Middleware global ──────────────────────────────────────────────────────
app.use('*', timing())
app.use('*', logger())
app.use('*', secureHeaders({ xContentTypeOptions: 'nosniff', xFrameOptions: 'DENY', referrerPolicy: 'no-referrer' }))

const corsOrigins = [
  process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:4321',
]

app.use('*', cors({
  origin: (origin) => {
    if (process.env.APP_ENV === 'development') return origin
    return corsOrigins.includes(origin) ? origin : corsOrigins[0]
  },
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  credentials: true,
  maxAge: 86400,
}))

app.use('*', prettyJSON())

// ── Point de santé ────────────────────────────────────────────────────────
app.get('/health', (c) =>
  c.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: process.env.APP_VERSION ?? '1.0.0',
    env: process.env.APP_ENV,
    service: 'butchers-best-helper-api',
  }),
)

// ── Routes API v1 ─────────────────────────────────────────────────────────
const api = app.basePath('/api/v1')
api.route('/auth', authRoutes)
api.route('/sales', salesRoutes)
api.route('/products', productsRoutes)
api.route('/customers', customersRoutes)
api.route('/suppliers', suppliersRoutes)
api.route('/purchase-orders', purchaseOrdersRoutes)
api.route('/lots', lotsRoutes)
api.route('/stock', stockRoutes)
api.route('/customer-orders', customerOrdersRoutes)
api.route('/reports', reportsRoutes)
api.route('/whatsapp', whatsappRoutes)
api.route('/settings', settingsRoutes)
api.route('/shawarma', shawarmaRoutes)
api.route('/shop-orders', shopOrdersRoutes)

// ── 404 ────────────────────────────────────────────────────────────────────
app.notFound((c) =>
  c.json({ error: 'Route non trouvée', code: 'NOT_FOUND', path: new URL(c.req.url).pathname }, 404),
)

// ── Erreurs globales ───────────────────────────────────────────────────────
app.onError((err, c) => {
  const requestId = (c as any).get('requestId') || 'unknown'
  if (isApiError(err)) {
    return c.json({ error: err.message, code: err.code, request_id: requestId }, err.status as 400 | 401 | 403 | 404 | 409 | 429 | 500)
  }
  console.error('[API] Erreur non gérée:', err)
  return c.json({ error: 'Erreur interne du serveur', code: 'INTERNAL_ERROR', request_id: requestId }, 500)
})

// ── Démarrage ─────────────────────────────────────────────────────────────
const port = parseInt(process.env.PORT ?? '8787')

serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`🥩 Butcher's Best Helper API démarré sur http://localhost:${port}`)
  console.log(`   Environnement : ${process.env.APP_ENV ?? 'development'}`)
  startCronJobs()
})
