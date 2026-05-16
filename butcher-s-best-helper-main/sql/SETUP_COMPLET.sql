-- ═══════════════════════════════════════════════════════════════════════════
-- SETUP COMPLET — Boucherie Delba
-- À exécuter UNE SEULE FOIS dans : Supabase Dashboard → SQL Editor → New query
-- Toutes les commandes sont idempotentes (sûres à relancer si besoin)
-- ═══════════════════════════════════════════════════════════════════════════

-- ── PARTIE 1 : Schéma de base de données ────────────────────────────────────

-- Rôles utilisateurs
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'manager', 'employee');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Trigger : créer profil + rôle employee automatiquement à l'inscription
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (new.id, COALESCE(new.raw_user_meta_data->>'full_name', ''), new.email)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (new.id, 'employee')
  ON CONFLICT DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Produits
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL,
  sku text UNIQUE,
  unit text NOT NULL DEFAULT 'kg',
  purchase_price numeric(10,2) NOT NULL DEFAULT 0,
  sale_price numeric(10,2) NOT NULL DEFAULT 0,
  stock_quantity numeric(10,3) NOT NULL DEFAULT 0,
  low_stock_threshold numeric(10,3) NOT NULL DEFAULT 5,
  origin text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

-- Clients
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text,
  whatsapp text,
  email text,
  address text,
  notes text,
  birthday date,
  loyalty_points integer NOT NULL DEFAULT 0,
  total_spent numeric NOT NULL DEFAULT 0,
  visits_count integer NOT NULL DEFAULT 0,
  last_visit_at timestamptz,
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers(phone);
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

-- Transactions de fidélité
CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  sale_id uuid,
  points integer NOT NULL,
  reason text NOT NULL DEFAULT 'Achat',
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;

-- Fournisseurs
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  contact_name text,
  phone text,
  whatsapp text,
  email text,
  address text,
  is_halal_certified boolean NOT NULL DEFAULT false,
  halal_cert_number text,
  halal_cert_expiry date,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

-- Lots de viande (traçabilité)
CREATE TABLE IF NOT EXISTS public.meat_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_code text NOT NULL UNIQUE,
  animal_type text NOT NULL,
  slaughter_date date NOT NULL,
  slaughterhouse text NOT NULL,
  halal_cert_number text,
  carcass_weight numeric(10,3) NOT NULL DEFAULT 0,
  origin text,
  status text NOT NULL DEFAULT 'active',
  expiry_date date,
  supplier_id uuid REFERENCES public.suppliers(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.meat_lots ENABLE ROW LEVEL SECURITY;

-- Opérations de découpe
CREATE TABLE IF NOT EXISTS public.cutting_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_id uuid NOT NULL REFERENCES public.meat_lots(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  product_name text NOT NULL,
  quantity_produced numeric(10,3) NOT NULL DEFAULT 0,
  loss numeric(10,3) NOT NULL DEFAULT 0,
  butcher_name text NOT NULL,
  note text,
  performed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cutting_operations ENABLE ROW LEVEL SECURITY;

-- Ventes
CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cashier_id uuid NOT NULL REFERENCES auth.users(id),
  customer_id uuid REFERENCES public.customers(id),
  total numeric(10,2) NOT NULL DEFAULT 0,
  discount numeric(10,2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'cash',
  points_used integer NOT NULL DEFAULT 0,
  points_earned integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON public.sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;

-- Articles de vente
CREATE TABLE IF NOT EXISTS public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  product_name text NOT NULL,
  quantity numeric(10,3) NOT NULL,
  unit_price numeric(10,2) NOT NULL,
  subtotal numeric(10,2) NOT NULL,
  lot_id uuid REFERENCES public.meat_lots(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;

-- Mouvements de stock
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type text NOT NULL,
  quantity numeric(10,3) NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id)
);
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

-- Bons de commande fournisseurs
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  reference text,
  status text NOT NULL DEFAULT 'draft',
  total numeric(10,2) NOT NULL DEFAULT 0,
  ordered_at timestamptz,
  expected_at date,
  received_at timestamptz,
  note text,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;

-- Articles des bons de commande
CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  product_name text NOT NULL,
  quantity numeric(10,3) NOT NULL,
  received_quantity numeric(10,3) NOT NULL DEFAULT 0,
  unit_price numeric(10,2) NOT NULL,
  subtotal numeric(10,2) NOT NULL,
  unit text NOT NULL DEFAULT 'kg'
);
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

-- Commandes événementielles (Tabaski, mariages, etc.)
CREATE TABLE IF NOT EXISTS public.customer_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id),
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  event_type text NOT NULL DEFAULT 'autre',
  pickup_date timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  deposit numeric(10,2) NOT NULL DEFAULT 0,
  total numeric(10,2) NOT NULL DEFAULT 0,
  note text,
  reference text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.customer_orders ENABLE ROW LEVEL SECURITY;

-- Campagnes WhatsApp
CREATE TABLE IF NOT EXISTS public.whatsapp_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  message_template text NOT NULL,
  segment text NOT NULL DEFAULT 'all',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id)
);
ALTER TABLE public.whatsapp_campaigns ENABLE ROW LEVEL SECURITY;

-- Messages WhatsApp envoyés
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.whatsapp_campaigns(id),
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

-- Paramètres de la boutique
CREATE TABLE IF NOT EXISTS public.shop_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_name text NOT NULL DEFAULT 'Boucherie Delba',
  phone text,
  whatsapp text,
  address text,
  currency text NOT NULL DEFAULT 'XAF',
  currency_symbol text NOT NULL DEFAULT 'FCFA',
  vat_rate numeric(5,2) NOT NULL DEFAULT 0,
  loyalty_unit_amount numeric NOT NULL DEFAULT 100,
  loyalty_points_per_unit integer NOT NULL DEFAULT 1,
  loyalty_point_value numeric NOT NULL DEFAULT 50,
  halal_only boolean NOT NULL DEFAULT true
);
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;


-- ── PARTIE 2 : Politiques RLS (accès pour utilisateurs authentifiés) ─────────

DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'products','sales','sale_items','stock_movements','customers','loyalty_transactions',
    'suppliers','purchase_orders','purchase_order_items','customer_orders',
    'meat_lots','cutting_operations','whatsapp_campaigns','whatsapp_messages',
    'shop_settings','profiles','user_roles'
  ];
  pol record;
BEGIN
  FOREACH t IN ARRAY tables LOOP
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
    END LOOP;
    -- Lecture : utilisateurs connectés seulement
    EXECUTE format('CREATE POLICY "%s_select" ON public.%I FOR SELECT TO authenticated USING (true)', t, t);
    EXECUTE format('CREATE POLICY "%s_insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (true)', t, t);
    EXECUTE format('CREATE POLICY "%s_update" ON public.%I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', t, t);
    EXECUTE format('CREATE POLICY "%s_delete" ON public.%I FOR DELETE TO authenticated USING (true)', t, t);
  END LOOP;
END $$;


-- ── PARTIE 3 : Fonctions atomiques (stock + fidélité) ──────────────────────

CREATE OR REPLACE FUNCTION increment_stock(p_product_id UUID, p_quantity NUMERIC)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE products SET stock_quantity = stock_quantity + p_quantity WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit % introuvable', p_product_id; END IF;
END; $$;

CREATE OR REPLACE FUNCTION decrement_stock(p_product_id UUID, p_quantity NUMERIC)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_current NUMERIC;
BEGIN
  SELECT stock_quantity INTO v_current FROM products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit % introuvable', p_product_id; END IF;
  IF v_current < p_quantity THEN
    RAISE EXCEPTION 'Stock insuffisant: disponible=%, demandé=%', v_current, p_quantity;
  END IF;
  UPDATE products SET stock_quantity = stock_quantity - p_quantity WHERE id = p_product_id;
END; $$;

CREATE OR REPLACE FUNCTION increment_loyalty_points(p_customer_id UUID, p_points INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE customers SET loyalty_points = loyalty_points + p_points WHERE id = p_customer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client % introuvable', p_customer_id; END IF;
END; $$;

CREATE OR REPLACE FUNCTION decrement_loyalty_points(p_customer_id UUID, p_points INTEGER)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_current INTEGER;
BEGIN
  SELECT loyalty_points INTO v_current FROM customers WHERE id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client % introuvable', p_customer_id; END IF;
  IF v_current < p_points THEN
    RAISE EXCEPTION 'Points insuffisants: disponibles=%, demandés=%', v_current, p_points;
  END IF;
  UPDATE customers SET loyalty_points = loyalty_points - p_points WHERE id = p_customer_id;
END; $$;

CREATE OR REPLACE FUNCTION update_customer_after_sale(p_customer_id UUID, p_total NUMERIC)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE customers
  SET total_spent = total_spent + p_total, visits_count = visits_count + 1, last_visit_at = NOW()
  WHERE id = p_customer_id;
END; $$;

GRANT EXECUTE ON FUNCTION increment_stock(UUID, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION decrement_stock(UUID, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION increment_loyalty_points(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION decrement_loyalty_points(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION update_customer_after_sale(UUID, NUMERIC) TO authenticated;


-- ── PARTIE 4 : Données initiales ────────────────────────────────────────────

-- Paramètres boutique (une seule ligne, modifiable depuis l'interface)
INSERT INTO public.shop_settings (
  shop_name, phone, whatsapp, address,
  currency, currency_symbol, vat_rate,
  loyalty_unit_amount, loyalty_points_per_unit, loyalty_point_value,
  halal_only
)
SELECT
  'Boucherie Delba',
  NULL,   -- à renseigner dans Paramètres
  NULL,   -- à renseigner dans Paramètres
  NULL,   -- à renseigner dans Paramètres
  'XAF', 'FCFA', 0,
  100,    -- 1 point tous les 100 FCFA dépensés
  1,      -- 1 point par tranche
  50,     -- 1 point = 50 FCFA de réduction
  true
WHERE NOT EXISTS (SELECT 1 FROM public.shop_settings);


-- ── FIN ─────────────────────────────────────────────────────────────────────
-- ✅ Base de données prête.
-- Étape suivante : créer votre compte admin dans Supabase > Authentication > Users
-- Puis changer le rôle dans : Authentication > SQL Editor
--   UPDATE user_roles SET role = 'admin' WHERE user_id = 'VOTRE-UUID-ICI';
