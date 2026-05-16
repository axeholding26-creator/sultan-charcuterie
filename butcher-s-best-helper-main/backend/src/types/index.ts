import type { Sql } from '../lib/db.js'

// ── Environnement Node.js ───────────────────────────────────────────────────
export interface Env {
  DATABASE_URL: string
  JWT_SECRET: string
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  WHATSAPP_TOKEN: string
  WHATSAPP_PHONE_NUMBER_ID: string
  WHATSAPP_VERIFY_TOKEN: string
  APP_ENV: string
  APP_VERSION: string
  CORS_ORIGIN: string
  PORT: string
}

// ── Hono context variables ──────────────────────────────────────────────────
export type Variables = {
  user: AuthUser
  db: Sql
  requestId: string
}

export type AppContext = {
  Variables: Variables
  Bindings: Env
}

// ── Auth ────────────────────────────────────────────────────────────────────
export interface AuthUser {
  id: string
  email: string
  role: 'admin' | 'manager' | 'employee' | 'shawarma'
}

// ── Entities ────────────────────────────────────────────────────────────────
export type Product = {
  id: string
  name: string
  category: string
  sku: string | null
  unit: 'kg' | 'piece'
  purchase_price: number
  sale_price: number
  stock_quantity: number
  low_stock_threshold: number
  origin: string | null
  active: boolean
  created_at: string
}

export type Customer = {
  id: string
  full_name: string
  phone: string
  whatsapp: string | null
  email: string | null
  address: string | null
  birthday: string | null
  notes: string | null
  tags: string[]
  loyalty_points: number
  total_spent: number
  visits_count: number
  last_visit_at: string | null
  created_at: string
}

export type Sale = {
  id: string
  cashier_id: string
  customer_id: string | null
  total: number
  discount: number
  payment_method: 'cash' | 'card' | 'mtn_momo' | 'orange_money' | 'transfer'
  points_used: number
  points_earned: number
  created_at: string
}

export type SaleItem = {
  id: string
  sale_id: string
  product_id: string
  product_name: string
  quantity: number
  unit_price: number
  subtotal: number
  lot_id: string | null
}

export type MeatLot = {
  id: string
  lot_code: string
  animal_type: string
  slaughter_date: string
  slaughterhouse: string
  halal_cert_number: string | null
  carcass_weight: number
  origin: string | null
  status: 'active' | 'depleted'
  expiry_date: string | null
  supplier_id: string | null
  created_at: string
}

export type Supplier = {
  id: string
  name: string
  contact_name: string | null
  phone: string | null
  whatsapp: string | null
  email: string | null
  address: string | null
  is_halal_certified: boolean
  halal_cert_number: string | null
  halal_cert_expiry: string | null
  notes: string | null
  active: boolean
  created_at: string
}

export type PurchaseOrder = {
  id: string
  supplier_id: string
  reference: string | null
  status: 'draft' | 'ordered' | 'received' | 'cancelled'
  total: number
  ordered_at: string | null
  expected_at: string | null
  received_at: string | null
  note: string | null
  created_by: string
  created_at: string
}

export type CustomerOrder = {
  id: string
  customer_id: string | null
  customer_name: string
  customer_phone: string
  event_type: string
  pickup_date: string
  status: string
  deposit: number
  total: number
  note: string | null
  reference: string
  created_at: string
}

export type ShopSettings = {
  id: string
  shop_name: string
  phone: string | null
  whatsapp: string | null
  address: string | null
  currency: string
  currency_symbol: string
  vat_rate: number
  loyalty_unit_amount: number
  loyalty_points_per_unit: number
  loyalty_point_value: number
  halal_only: boolean
}

// ── API Payloads ────────────────────────────────────────────────────────────
export type CreateSalePayload = {
  customer_id?: string
  items: Array<{
    product_id: string
    quantity: number
    unit_price: number
    lot_id?: string | null
  }>
  discount: number
  payment_method: Sale['payment_method']
  points_used: number
}

// ── Pagination ──────────────────────────────────────────────────────────────
export type PaginatedResponse<T> = {
  data: T[]
  meta: {
    total: number
    page: number
    limit: number
    pages: number
  }
}
