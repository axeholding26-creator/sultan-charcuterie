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
import { sql } from './lib/db.js'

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
import { operatingExpensesRoutes } from './routes/operating-expenses.js'
import { alimentationRoutes } from './routes/alimentation.js'
import { investmentsRoutes } from './routes/investments.js'
import { hrRoutes } from './routes/hr.js'

async function runMigrations() {
  await sql`
    ALTER TABLE operating_expenses
    ADD COLUMN IF NOT EXISTS module text NOT NULL DEFAULT 'general'
    CHECK (module IN ('boucherie', 'shawarma', 'alimentation', 'general'))
  `.catch((e: Error) => console.log('[Migration] operating_expenses.module:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS investments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      investor_name TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL,
      currency TEXT NOT NULL DEFAULT 'XAF',
      type TEXT NOT NULL DEFAULT 'equity' CHECK (type IN ('equity', 'loan', 'grant', 'other')),
      status TEXT NOT NULL DEFAULT 'expected' CHECK (status IN ('expected', 'received', 'returned', 'cancelled')),
      date_expected DATE,
      date_received DATE,
      date_return DATE,
      return_amount NUMERIC(12,2),
      description TEXT,
      notes TEXT,
      contact_email TEXT,
      contact_phone TEXT,
      created_by UUID,
      updated_by UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] investments:', e.message))

  // ── HR tables ──────────────────────────────────────────────────────────
  await sql`
    CREATE TABLE IF NOT EXISTS employees (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('admin', 'manager', 'employee', 'shawarma', 'other')),
      department TEXT NOT NULL DEFAULT 'general' CHECK (department IN ('boucherie', 'shawarma', 'alimentation', 'admin', 'general')),
      contract_type TEXT NOT NULL DEFAULT 'cdi' CHECK (contract_type IN ('cdi', 'cdd', 'part_time', 'intern', 'day_worker')),
      base_salary NUMERIC(12,2) NOT NULL DEFAULT 0,
      hire_date DATE,
      birth_date DATE,
      phone TEXT,
      email TEXT,
      address TEXT,
      emergency_contact TEXT,
      emergency_phone TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_leave', 'terminated', 'suspended')),
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] employees:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS salary_payments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      period_month INT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
      period_year INT NOT NULL,
      base_amount NUMERIC(12,2) NOT NULL,
      bonuses NUMERIC(12,2) NOT NULL DEFAULT 0,
      deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
      net_amount NUMERIC(12,2) NOT NULL,
      payment_date DATE,
      payment_method TEXT DEFAULT 'cash',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'partial')),
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] salary_payments:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS leave_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      leave_type TEXT NOT NULL DEFAULT 'annual' CHECK (leave_type IN ('annual', 'sick', 'maternity', 'paternity', 'unpaid', 'other')),
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      days_requested INT NOT NULL,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
      approved_by UUID,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] leave_requests:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS alimentation_entries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      entry_code TEXT NOT NULL UNIQUE,
      entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
      supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'depleted', 'expired')),
      notes TEXT,
      total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] alimentation_entries:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS alimentation_entry_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      entry_id UUID NOT NULL REFERENCES alimentation_entries(id) ON DELETE CASCADE,
      product_id UUID REFERENCES alimentation_products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      quantity NUMERIC(10,3) NOT NULL,
      unit TEXT NOT NULL DEFAULT 'unité',
      purchase_price_per_unit NUMERIC(10,2) NOT NULL,
      line_total NUMERIC(12,2) NOT NULL,
      expiry_date DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] alimentation_entry_items:', e.message))

  await sql`
    ALTER TABLE alimentation_products
    ADD COLUMN IF NOT EXISTS stock_quantity NUMERIC(10,3) NOT NULL DEFAULT 0
  `.catch((e: Error) => console.warn('[Migration] alimentation_products.stock_quantity:', e.message))

  await sql`
    ALTER TABLE alimentation_products
    ADD COLUMN IF NOT EXISTS purchase_price NUMERIC(10,2) NOT NULL DEFAULT 0
  `.catch((e: Error) => console.warn('[Migration] alimentation_products.purchase_price:', e.message))

  await sql`
    ALTER TABLE alimentation_products
    ADD COLUMN IF NOT EXISTS sold_by_weight BOOLEAN NOT NULL DEFAULT false
  `.catch((e: Error) => console.warn('[Migration] alimentation_products.sold_by_weight:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS shawarma_entries (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      entry_code TEXT NOT NULL UNIQUE,
      entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
      supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'depleted', 'expired')),
      notes TEXT,
      total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] shawarma_entries:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS shawarma_entry_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      entry_id UUID NOT NULL REFERENCES shawarma_entries(id) ON DELETE CASCADE,
      product_name TEXT NOT NULL,
      quantity NUMERIC(10,3) NOT NULL,
      unit TEXT NOT NULL DEFAULT 'unité',
      purchase_price_per_unit NUMERIC(10,2) NOT NULL,
      line_total NUMERIC(12,2) NOT NULL,
      expiry_date DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] shawarma_entry_items:', e.message))

  // ── Ticket management columns ──────────────────────────────────────────
  await sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS flagged BOOLEAN NOT NULL DEFAULT false`
    .catch((e: Error) => console.warn('[Migration] sales.flagged:', e.message))
  await sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS flag_reason TEXT`
    .catch((e: Error) => console.warn('[Migration] sales.flag_reason:', e.message))
  await sql`ALTER TABLE sales ADD COLUMN IF NOT EXISTS modified_count INTEGER NOT NULL DEFAULT 0`
    .catch((e: Error) => console.warn('[Migration] sales.modified_count:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS sale_modifications (
      id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
      sale_id            UUID          NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      modified_by        UUID          REFERENCES users(id),
      modified_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
      reason             TEXT          NOT NULL DEFAULT '',
      old_total          NUMERIC(10,2) NOT NULL DEFAULT 0,
      new_total          NUMERIC(10,2) NOT NULL DEFAULT 0,
      old_payment_method TEXT,
      new_payment_method TEXT,
      old_items          JSONB         NOT NULL DEFAULT '[]',
      new_items          JSONB         NOT NULL DEFAULT '[]'
    )
  `.catch((e: Error) => console.warn('[Migration] sale_modifications:', e.message))

  await sql`
    CREATE INDEX IF NOT EXISTS idx_sales_flagged ON sales(flagged) WHERE flagged = true
  `.catch((e: Error) => console.warn('[Migration] idx_sales_flagged:', e.message))

  await sql`
    CREATE INDEX IF NOT EXISTS idx_sale_modifications_sale_id ON sale_modifications(sale_id)
  `.catch((e: Error) => console.warn('[Migration] idx_sale_modifications_sale_id:', e.message))

  // ── Lien commande → vente (modif. du mode de paiement après encaissement) ──
  for (const table of ['shawarma_orders', 'shop_orders']) {
    await sql`ALTER TABLE ${sql(table)} ADD COLUMN IF NOT EXISTS sale_id UUID REFERENCES sales(id) ON DELETE SET NULL`
      .catch((e: Error) => console.warn(`[Migration] ${table}.sale_id:`, e.message))
    await sql`CREATE INDEX IF NOT EXISTS ${sql(`idx_${table}_sale_id`)} ON ${sql(table)}(sale_id)`
      .catch((e: Error) => console.warn(`[Migration] idx_${table}_sale_id:`, e.message))
    // Date de vente d'une commande saisie après coup (coupure de courant) : reprise à l'encaissement
    await sql`ALTER TABLE ${sql(table)} ADD COLUMN IF NOT EXISTS sale_date TIMESTAMPTZ`
      .catch((e: Error) => console.warn(`[Migration] ${table}.sale_date:`, e.message))
  }

  // ── Stock alimentation : suivi par produit, conditionnements, mouvements ──
  // Le suivi est opt-in (track_stock) : les produits non activés gardent le comportement historique.
  await sql`
    ALTER TABLE alimentation_products
      ADD COLUMN IF NOT EXISTS track_stock BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS base_unit TEXT NOT NULL DEFAULT 'pièce',
      ADD COLUMN IF NOT EXISTS units_per_carton INTEGER CHECK (units_per_carton IS NULL OR units_per_carton > 0),
      ADD COLUMN IF NOT EXISTS cartons_per_pallet INTEGER CHECK (cartons_per_pallet IS NULL OR cartons_per_pallet > 0),
      ADD COLUMN IF NOT EXISTS low_stock_threshold NUMERIC(12,3) NOT NULL DEFAULT 0
  `.catch((e: Error) => console.warn('[Migration] alimentation_products stock:', e.message))

  await sql`ALTER TABLE alimentation_entry_items ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(12,3)`
    .catch((e: Error) => console.warn('[Migration] alimentation_entry_items.base_quantity:', e.message))

  await sql`
    ALTER TABLE sale_items
    ADD COLUMN IF NOT EXISTS alimentation_product_id UUID REFERENCES alimentation_products(id) ON DELETE SET NULL
  `.catch((e: Error) => console.warn('[Migration] sale_items.alimentation_product_id:', e.message))

  await sql`
    CREATE TABLE IF NOT EXISTS alimentation_stock_movements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      product_id UUID NOT NULL REFERENCES alimentation_products(id) ON DELETE CASCADE,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('entry', 'entry_reversal', 'sale', 'sale_reversal', 'inventory', 'adjustment', 'loss')),
      quantity NUMERIC(12,3) NOT NULL,
      stock_after NUMERIC(12,3) NOT NULL,
      sale_id UUID REFERENCES sales(id) ON DELETE SET NULL,
      entry_id UUID REFERENCES alimentation_entries(id) ON DELETE SET NULL,
      note TEXT,
      created_by UUID REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `.catch((e: Error) => console.warn('[Migration] alimentation_stock_movements:', e.message))
  await sql`
    CREATE INDEX IF NOT EXISTS idx_alim_stock_mvt_product ON alimentation_stock_movements(product_id, created_at DESC)
  `.catch((e: Error) => console.warn('[Migration] idx_alim_stock_mvt_product:', e.message))

  console.log('[Migration] OK')
}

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
api.route('/operating-expenses', operatingExpensesRoutes)
api.route('/alimentation', alimentationRoutes)
api.route('/investments', investmentsRoutes)
api.route('/hr', hrRoutes)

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

runMigrations().catch((e) => console.error('[Migration] Erreur critique:', e)).finally(() => {
  const server = serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
    console.log(`🥩 Butcher's Best Helper API démarré sur http://localhost:${port}`)
    console.log(`   Environnement : ${process.env.APP_ENV ?? 'development'}`)
    startCronJobs()
  })

  process.on('SIGTERM', () => {
    console.log('SIGTERM reçu, arrêt gracieux du serveur...')
    server.close(() => {
      console.log('Serveur arrêté')
      process.exit(0)
    })
  })

  process.on('SIGINT', () => {
    console.log('SIGINT reçu, arrêt gracieux du serveur...')
    server.close(() => {
      console.log('Serveur arrêté')
      process.exit(0)
    })
  })
})
