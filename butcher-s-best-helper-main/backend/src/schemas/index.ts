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
  barcode_scale_prefix: z.string().regex(/^\d{1,13}$/).nullish(),
})
export const UpdateProductSchema = CreateProductSchema.partial()

export const LotsQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  status: z.string().optional(),
  animal_type: z.string().optional(),
})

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
  segment: z.enum(['all', 'vip', 'inactive_30d', 'birthday', 'high_points']).optional(),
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

export const SalePaymentSchema = z.object({
  method: z.enum(['cash', 'card', 'mtn_momo', 'orange_money', 'transfer']),
  amount: z.number().positive(),
})

export const CreateSaleSchema = z.object({
  customer_id: UuidSchema.nullish(),
  items: z.array(SaleItemSchema).min(1, 'Au moins un article requis'),
  discount: z.number().nonnegative().default(0),
  payments: z.array(SalePaymentSchema).min(1, 'Au moins un mode de paiement requis'),
  points_used: z.number().nonnegative().int().default(0),
  sale_date: z.string().optional(),
})

export const UpdateSaleItemSchema = z.object({
  product_id: UuidSchema.nullish(),
  product_name: z.string().optional(),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
  lot_id: UuidSchema.nullish(),
  alimentation_product_id: UuidSchema.nullish(),
})

export const UpdateSaleSchema = z.object({
  reason: z.string().min(1, 'Motif de modification requis'),
  items: z.array(UpdateSaleItemSchema).min(1, 'Au moins un article requis'),
  discount: z.number().nonnegative().default(0),
  payment_method: z.enum(['cash', 'mtn_momo', 'orange_money', 'card', 'transfer', 'mixte']),
})

export const SalesQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  payment_method: z.enum(['cash', 'card', 'mtn_momo', 'orange_money', 'transfer', 'mixte']).optional(),
  customer_id: UuidSchema.optional(),
  cashier_id: UuidSchema.optional(),
  // z.coerce.boolean() converts the string "false" to true (Boolean("false") === true)
  // Use a proper transform that handles "false" → false and "true" → true
  flagged: z.union([z.literal('true'), z.literal('false'), z.boolean()])
    .transform(v => v === true || v === 'true')
    .optional(),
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
  purchase_price_per_kg: z.number().nonnegative().default(0),
  origin: z.string().max(100).nullish(),
  expiry_date: DateSchema.nullish(),
  supplier_id: UuidSchema.nullish(),
  piece_details: z.any().nullish(),
  cut_type: z.string().max(50).nullish(),
  avg_piece_weight: z.number().nonnegative().nullish(),
})
export const UpdateMeatLotSchema = CreateMeatLotSchema.partial().extend({
  status: z.enum(['active', 'depleted']).optional(),
})

// ── Entrées alimentation ──────────────────────────────────────────────────────
export const CreateAlimEntryItemSchema = z.object({
  product_id: z.string().uuid().nullish(),
  product_name: z.string().min(1).max(200),
  quantity: z.number().positive(),
  unit: z.string().max(20).default('unité'),
  purchase_price_per_unit: z.number().nonnegative(),
  expiry_date: DateSchema.nullish(),
})

export const CreateAlimEntrySchema = z.object({
  entry_code: z.string().min(1).max(50),
  entry_date: DateSchema,
  supplier_id: z.string().uuid().nullish(),
  notes: z.string().max(1000).nullish(),
  items: z.array(CreateAlimEntryItemSchema).min(1, 'Au moins un produit requis'),
})

export const UpdateAlimEntrySchema = z.object({
  entry_code: z.string().min(1).max(50).optional(),
  entry_date: DateSchema.optional(),
  supplier_id: z.string().uuid().nullish(),
  status: z.enum(['active', 'depleted', 'expired']).optional(),
  notes: z.string().max(1000).nullish(),
  items: z.array(CreateAlimEntryItemSchema).optional(),
})

export const AlimEntriesQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  status: z.enum(['active', 'depleted', 'expired']).optional(),
})

export const AlimEntryStatsQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'year', 'custom']).default('month'),
  from: z.string().optional(),
  to: z.string().optional(),
})

// ── Entrées shawarma ──────────────────────────────────────────────────────────
export const CreateShawarmaEntryItemSchema = z.object({
  product_name: z.string().min(1).max(200),
  quantity: z.number().positive(),
  unit: z.string().max(20).default('unité'),
  purchase_price_per_unit: z.number().nonnegative(),
  expiry_date: DateSchema.nullish(),
})

export const CreateShawarmaEntrySchema = z.object({
  entry_code: z.string().min(1).max(50),
  entry_date: DateSchema,
  supplier_id: z.string().uuid().nullish(),
  notes: z.string().max(1000).nullish(),
  items: z.array(CreateShawarmaEntryItemSchema).min(1, 'Au moins un ingrédient requis'),
})

export const UpdateShawarmaEntrySchema = z.object({
  entry_code: z.string().min(1).max(50).optional(),
  entry_date: DateSchema.optional(),
  supplier_id: z.string().uuid().nullish(),
  status: z.enum(['active', 'depleted', 'expired']).optional(),
  notes: z.string().max(1000).nullish(),
  items: z.array(CreateShawarmaEntryItemSchema).optional(),
})

export const ShawarmaEntriesQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  status: z.enum(['active', 'depleted', 'expired']).optional(),
})

export const ShawarmaEntryStatsQuerySchema = z.object({
  period: z.enum(['today', 'week', 'month', 'year']).default('month'),
  from: z.string().optional(),
  to: z.string().optional(),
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
  segment: z.enum(['all', 'vip', 'inactive_30d', 'birthday', 'high_points']),
})

// ── Rapports ──────────────────────────────────────────────────────────────────
export const ReportsQuerySchema = DateRangeSchema.extend({
  period: z.enum(['today', 'week', 'month', 'year', 'custom']).default('today'),
  source: z.enum(['all', 'pos', 'shawarma', 'alimentation']).optional(),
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

// ── Charges d'exploitation ────────────────────────────────────────────────────
export const ModuleSchema = z.enum(['boucherie', 'shawarma', 'alimentation', 'general'])

export const CreateOperatingExpenseSchema = z.object({
  category: z.enum(['internet', 'paper', 'resources', 'equipment', 'other']),
  module: ModuleSchema.default('general'),
  description: z.string().min(1).max(300),
  amount: z.number().positive(),
  currency: z.string().default('XAF'),
  frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly', 'once']).default('once'),
  date_recorded: DateSchema.optional(),
  due_date: DateSchema.nullish(),
  status: z.enum(['pending', 'paid', 'overdue']).default('pending'),
  provider: z.string().max(150).nullish(),
  reference: z.string().max(100).nullish(),
  notes: z.string().max(500).nullish(),
})

export const UpdateOperatingExpenseSchema = CreateOperatingExpenseSchema.partial()

export const OperatingExpensesQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  category: z.enum(['internet', 'paper', 'resources', 'equipment', 'other']).optional(),
  module: ModuleSchema.optional(),
  status: z.enum(['pending', 'paid', 'overdue']).optional(),
})

// ── Investissements ───────────────────────────────────────────────────────────
export const CreateInvestmentSchema = z.object({
  investor_name: z.string().min(1).max(200),
  amount: z.number().positive(),
  currency: z.string().max(10).default('XAF'),
  type: z.enum(['equity', 'loan', 'grant', 'other']).default('equity'),
  status: z.enum(['expected', 'received', 'returned', 'cancelled']).default('expected'),
  date_expected: DateSchema.optional(),
  date_received: DateSchema.nullish(),
  date_return: DateSchema.nullish(),
  return_amount: z.number().nonnegative().nullish(),
  description: z.string().max(500).nullish(),
  notes: z.string().max(1000).nullish(),
  contact_email: z.string().email().nullish(),
  contact_phone: z.string().max(30).nullish(),
})

export const UpdateInvestmentSchema = CreateInvestmentSchema.partial()

export const InvestmentsQuerySchema = PaginationSchema.merge(DateRangeSchema).extend({
  type: z.enum(['equity', 'loan', 'grant', 'other']).optional(),
  status: z.enum(['expected', 'received', 'returned', 'cancelled']).optional(),
})
