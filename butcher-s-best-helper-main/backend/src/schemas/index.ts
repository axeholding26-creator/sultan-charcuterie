import { z } from 'zod'

// ── Communs ─────────────────────────────────────────────────────────────────
export const UuidSchema = z.string().uuid()
export const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format date invalide (YYYY-MM-DD)')
export const PaginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(1000).default(20),
})
export const DateRangeSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
})

// ── Produits ─────────────────────────────────────────────────────────────────
export const ProductCategorySchema = z.enum([
  'Bœuf', 'Veau', 'Mouton', 'Agneau', 'Chèvre', 'Volaille', 'Abats', 'Préparations', 'Brochettes', 'Soya/Suya',
])

export const CreateProductSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.string().min(1),
  sku: z.string().max(50).nullish(),
  unit: z.enum(['kg', 'piece']),
  purchase_price: z.number().nonnegative(),
  sale_price: z.number().nonnegative(),
  stock_quantity: z.number().nonnegative().default(0),
  low_stock_threshold: z.number().nonnegative().default(5),
  origin: z.string().max(100).nullish(),
  active: z.boolean().default(true),
})
export const UpdateProductSchema = CreateProductSchema.partial()

export const ProductsQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  category: z.string().optional(),
  active: z.coerce.boolean().optional(),
  low_stock: z.coerce.boolean().optional(),
})

// ── Clients ──────────────────────────────────────────────────────────────────
export const CreateCustomerSchema = z.object({
  full_name: z.string().min(1).max(150),
  phone: z.string().min(6).max(20).nullish(),
  whatsapp: z.string().max(20).nullish(),
  email: z.string().email().nullish(),
  address: z.string().max(300).nullish(),
  birthday: DateSchema.nullish(),
  notes: z.string().max(1000).nullish(),
  tags: z.array(z.string()).default([]),
})
export const UpdateCustomerSchema = CreateCustomerSchema.partial()

export const CustomersQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  segment: z.enum(['all', 'vip', 'inactive', 'birthday', 'high_points']).optional(),
})

export const LoyaltyAdjustmentSchema = z.object({
  points: z.number().int().refine((v) => v !== 0, 'La valeur doit être non nulle'),
  reason: z.string().min(1).max(200),
  note: z.string().max(500).nullish(),
})

// ── Ventes ────────────────────────────────────────────────────────────────────
export const SaleItemSchema = z.object({
  product_id: UuidSchema,
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
  lot_id: UuidSchema.nullish(),
})

export const CreateSaleSchema = z.object({
  customer_id: UuidSchema.nullish(),
  items: z.array(SaleItemSchema).min(1, 'Au moins un article requis'),
  discount: z.number().nonnegative().default(0),
  payment_method: z.enum(['cash', 'card', 'mtn_momo', 'orange_money', 'transfer']),
  points_used: z.number().nonnegative().int().default(0),
})

export const SalesQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  payment_method: z.enum(['cash', 'card', 'mtn_momo', 'orange_money', 'transfer']).optional(),
  customer_id: UuidSchema.optional(),
  cashier_id: UuidSchema.optional(),
})

// ── Fournisseurs ─────────────────────────────────────────────────────────────
export const CreateSupplierSchema = z.object({
  name: z.string().min(1).max(150),
  contact_name: z.string().max(100).nullish(),
  phone: z.string().max(20).nullish(),
  whatsapp: z.string().max(20).nullish(),
  email: z.string().email().nullish(),
  address: z.string().max(300).nullish(),
  is_halal_certified: z.boolean().default(false),
  halal_cert_number: z.string().max(100).nullish(),
  halal_cert_expiry: DateSchema.nullish(),
  notes: z.string().max(1000).nullish(),
  active: z.boolean().default(true),
})
export const UpdateSupplierSchema = CreateSupplierSchema.partial()

// ── Bons de commande ──────────────────────────────────────────────────────────
export const PurchaseOrderItemSchema = z.object({
  product_id: UuidSchema,
  product_name: z.string().min(1),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
  unit: z.enum(['kg', 'piece']),
})

export const CreatePurchaseOrderSchema = z.object({
  supplier_id: UuidSchema,
  reference: z.string().max(50).nullish(),
  items: z.array(PurchaseOrderItemSchema).min(1),
  expected_at: DateSchema.nullish(),
  note: z.string().max(1000).nullish(),
})

export const ReceivePurchaseOrderSchema = z.object({
  items: z.array(z.object({
    id: UuidSchema,
    received_quantity: z.number().nonnegative(),
  })),
  note: z.string().max(1000).nullish(),
})

export const UpdatePurchaseOrderSchema = z.object({
  status: z.enum(['draft', 'ordered', 'received', 'cancelled']).optional(),
  reference: z.string().max(50).nullish(),
  note: z.string().max(1000).nullish(),
  expected_at: DateSchema.nullish(),
})

// ── Lots de viande ────────────────────────────────────────────────────────────
export const CreateMeatLotSchema = z.object({
  lot_code: z.string().min(1).max(50),
  animal_type: z.enum(['beef', 'veal', 'mutton', 'lamb', 'goat', 'poultry']),
  slaughter_date: DateSchema,
  slaughterhouse: z.string().min(1).max(150),
  halal_cert_number: z.string().max(100).nullish(),
  carcass_weight: z.number().positive(),
  origin: z.string().max(100).nullish(),
  expiry_date: DateSchema.nullish(),
  supplier_id: UuidSchema.nullish(),
})
export const UpdateMeatLotSchema = CreateMeatLotSchema.partial().extend({
  status: z.enum(['active', 'depleted']).optional(),
})

// ── Découpes ──────────────────────────────────────────────────────────────────
export const CreateCuttingSchema = z.object({
  lot_id: UuidSchema,
  product_id: UuidSchema,
  product_name: z.string().min(1),
  quantity_produced: z.number().positive(),
  loss: z.number().nonnegative().default(0),
  butcher_name: z.string().min(1).max(100),
  note: z.string().max(500).nullish(),
  performed_at: z.string().nullish(),
})

// ── Stock ─────────────────────────────────────────────────────────────────────
export const StockAdjustmentSchema = z.object({
  product_id: UuidSchema,
  movement_type: z.enum(['in', 'out', 'loss', 'adjustment']),
  quantity: z.number().positive(),
  note: z.string().max(500).nullish(),
})

export const StockQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  product_id: UuidSchema.optional(),
  movement_type: z.enum(['in', 'out', 'loss', 'adjustment', 'sale']).optional(),
})

// ── Commandes événementielles ─────────────────────────────────────────────────
export const CreateCustomerOrderSchema = z.object({
  customer_id: UuidSchema.nullish(),
  customer_name: z.string().min(1).max(150),
  customer_phone: z.string().min(6).max(20),
  event_type: z.enum(['tabaski', 'aid', 'mariage', 'bapteme', 'funerailles', 'autre']),
  pickup_date: z.string(),
  deposit: z.number().nonnegative().default(0),
  total: z.number().nonnegative(),
  note: z.string().max(1000).nullish(),
})
export const UpdateCustomerOrderSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'ready', 'delivered', 'cancelled']).optional(),
  deposit: z.number().nonnegative().optional(),
  total: z.number().nonnegative().optional(),
  pickup_date: z.string().optional(),
  note: z.string().max(1000).nullish(),
})

export const CustomerOrdersQuerySchema = PaginationSchema.extend({
  status: z.enum(['pending', 'confirmed', 'ready', 'delivered', 'cancelled']).optional(),
  event_type: z.enum(['tabaski', 'aid', 'mariage', 'bapteme', 'funerailles', 'autre']).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
})

// ── WhatsApp ──────────────────────────────────────────────────────────────────
export const SendWhatsAppSchema = z.object({
  customer_id: UuidSchema,
  message: z.string().min(1).max(4096),
  campaign_id: UuidSchema.nullish(),
})

export const BroadcastWhatsAppSchema = z.object({
  campaign_name: z.string().min(1).max(100),
  message_template: z.string().min(1).max(4096),
  segment: z.enum(['all', 'vip', 'inactive', 'birthday', 'high_points']),
})

// ── Rapports ──────────────────────────────────────────────────────────────────
export const ReportsQuerySchema = DateRangeSchema.extend({
  period: z.enum(['today', 'week', 'month', 'custom']).default('today'),
})

// ── Paramètres boutique ───────────────────────────────────────────────────────
export const UpdateSettingsSchema = z.object({
  shop_name: z.string().min(1).max(100).optional(),
  phone: z.string().max(20).nullish(),
  whatsapp: z.string().max(20).nullish(),
  address: z.string().max(300).nullish(),
  vat_rate: z.number().nonnegative().max(100).optional(),
  loyalty_unit_amount: z.number().positive().optional(),
  loyalty_points_per_unit: z.number().positive().int().optional(),
  loyalty_point_value: z.number().positive().optional(),
  halal_only: z.boolean().optional(),
})
