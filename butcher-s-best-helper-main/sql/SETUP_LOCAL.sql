-- ═══════════════════════════════════════════════════════════════════════════
-- SETUP LOCAL — Sultan Charcuterie (PostgreSQL local / pgAdmin)
-- 1. Sélectionner la base "delba" dans pgAdmin
-- 2. Ouvrir ce fichier dans Query Tool (File > Open)
-- 3. Exécuter TOUT le fichier (F5)
-- Safe à ré-exécuter plusieurs fois sans erreur
-- ═══════════════════════════════════════════════════════════════════════════

-- Extension uuid
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── PARTIE 1 : Migration enum → text (si base existante) ─────────────────────
-- On abandonne le type ENUM pour éviter les problèmes de transaction ALTER TYPE.
-- Le rôle est maintenant stocké en TEXT avec contrainte CHECK.

DO $$
BEGIN
  -- Si la colonne role est encore de type enum, on la convertit en text
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'user_roles'
      AND column_name  = 'role'
      AND data_type    = 'USER-DEFINED'
  ) THEN
    ALTER TABLE public.user_roles ALTER COLUMN role TYPE text USING role::text;
  END IF;
END $$;

-- Supprimer l'ancien type enum s'il existe (il n'est plus utilisé)
DROP TYPE IF EXISTS public.app_role CASCADE;

-- ── PARTIE 2 : Tables utilisateurs ───────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.users (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text        NOT NULL UNIQUE,
  password_hash text        NOT NULL,
  full_name     text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role    text NOT NULL DEFAULT 'employee'
           CHECK (role IN ('admin','manager','employee','shawarma')),
  UNIQUE (user_id, role)
);

-- ── PARTIE 3 : Tables Stand Shawarma ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.shawarma_menu (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  description text,
  category    text        NOT NULL DEFAULT 'shawarma',
  price       numeric(10,2) NOT NULL DEFAULT 0,
  available   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shawarma_orders (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number   integer     NOT NULL DEFAULT 0,
  customer_name  text,
  total          numeric(10,2) NOT NULL DEFAULT 0,
  payment_method text        NOT NULL DEFAULT 'cash',
  status         text        NOT NULL DEFAULT 'pending',
  note           text,
  created_by     uuid        REFERENCES public.users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shawarma_orders
  ADD COLUMN IF NOT EXISTS order_number integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_shawarma_orders_created_at
  ON public.shawarma_orders(created_at);

CREATE TABLE IF NOT EXISTS public.shawarma_order_items (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     uuid        NOT NULL REFERENCES public.shawarma_orders(id) ON DELETE CASCADE,
  menu_item_id uuid        NOT NULL REFERENCES public.shawarma_menu(id),
  name         text        NOT NULL,
  quantity     integer     NOT NULL DEFAULT 1,
  unit_price   numeric(10,2) NOT NULL,
  subtotal     numeric(10,2) NOT NULL
);

-- Menu par défaut (inséré une seule fois)
INSERT INTO public.shawarma_menu (name, category, price)
SELECT v.name, v.category, v.price::numeric
FROM (VALUES
  ('Shawarma Poulet',    'shawarma', 1500),
  ('Shawarma Bœuf',     'shawarma', 2000),
  ('Shawarma Mixte',    'shawarma', 2500),
  ('Assiette Poulet',   'assiette', 3000),
  ('Assiette Bœuf',    'assiette', 3500),
  ('Jus de Bissap',    'boisson',   500),
  ('Jus de Gingembre', 'boisson',   500),
  ('Eau minérale',     'boisson',   300)
) AS v(name, category, price)
WHERE NOT EXISTS (SELECT 1 FROM public.shawarma_menu LIMIT 1);

-- ── PARTIE 4 : Tables métier ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.products (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  name               text          NOT NULL,
  category           text          NOT NULL,
  sku                text          UNIQUE,
  unit               text          NOT NULL DEFAULT 'kg',
  purchase_price     numeric(10,2) NOT NULL DEFAULT 0,
  sale_price         numeric(10,2) NOT NULL DEFAULT 0,
  stock_quantity     numeric(10,3) NOT NULL DEFAULT 0,
  low_stock_threshold numeric(10,3) NOT NULL DEFAULT 5,
  origin             text,
  active             boolean       NOT NULL DEFAULT true,
  created_at         timestamptz   NOT NULL DEFAULT now(),
  updated_at         timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name      text        NOT NULL,
  phone          text,
  whatsapp       text,
  email          text,
  address        text,
  notes          text,
  birthday       date,
  loyalty_points integer     NOT NULL DEFAULT 0,
  total_spent    numeric     NOT NULL DEFAULT 0,
  visits_count   integer     NOT NULL DEFAULT 0,
  last_visit_at  timestamptz,
  tags           text[]      NOT NULL DEFAULT '{}',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers(phone);

CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid        NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  sale_id     uuid,
  points      integer     NOT NULL,
  reason      text        NOT NULL DEFAULT 'Achat',
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                text        NOT NULL,
  contact_name        text,
  phone               text,
  whatsapp            text,
  email               text,
  address             text,
  is_halal_certified  boolean     NOT NULL DEFAULT false,
  halal_cert_number   text,
  halal_cert_expiry   date,
  notes               text,
  active              boolean     NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meat_lots (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_code              text          NOT NULL UNIQUE,
  -- Catégories gérées : beef (Bœuf), beef+cut_type='filet' (Filet de bœuf),
  --                     mutton (Mouton), poultry+cut_type='poulet_entier' (Volaille)
  animal_type           text          NOT NULL,
  cut_type              text,
  slaughter_date        date          NOT NULL,
  slaughterhouse        text          NOT NULL,
  halal_cert_number     text,
  carcass_weight        numeric(10,3) NOT NULL DEFAULT 0,
  purchase_price_per_kg numeric(10,2) NOT NULL DEFAULT 0,
  -- Détail par taille pour la volaille : {mode:"pieces", breakdown:[{size,label,qty,avg_weight,price_per_piece}]}
  piece_details         jsonb,
  avg_piece_weight      numeric(10,3),
  origin                text,
  status                text          NOT NULL DEFAULT 'active',
  expiry_date           date,
  supplier_id           uuid          REFERENCES public.suppliers(id),
  created_at            timestamptz   NOT NULL DEFAULT now()
);

-- Migrations : colonnes ajoutées progressivement (idempotentes)
ALTER TABLE public.meat_lots ADD COLUMN IF NOT EXISTS purchase_price_per_kg numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.meat_lots ADD COLUMN IF NOT EXISTS cut_type              text;
ALTER TABLE public.meat_lots ADD COLUMN IF NOT EXISTS piece_details         jsonb;
ALTER TABLE public.meat_lots ADD COLUMN IF NOT EXISTS avg_piece_weight      numeric(10,3);

CREATE TABLE IF NOT EXISTS public.cutting_operations (
  id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_id            uuid          NOT NULL REFERENCES public.meat_lots(id) ON DELETE CASCADE,
  product_id        uuid          NOT NULL REFERENCES public.products(id),
  product_name      text          NOT NULL,
  quantity_produced numeric(10,3) NOT NULL DEFAULT 0,
  loss              numeric(10,3) NOT NULL DEFAULT 0,
  butcher_name      text          NOT NULL,
  note              text,
  performed_at      timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sales (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  cashier_id     uuid          NOT NULL REFERENCES public.users(id),
  customer_id    uuid          REFERENCES public.customers(id),
  total          numeric(10,2) NOT NULL DEFAULT 0,
  discount       numeric(10,2) NOT NULL DEFAULT 0,
  payment_method text          NOT NULL DEFAULT 'cash',
  points_used    integer       NOT NULL DEFAULT 0,
  points_earned  integer       NOT NULL DEFAULT 0,
  created_at     timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_created_at   ON public.sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id  ON public.sales(customer_id);

CREATE TABLE IF NOT EXISTS public.sale_items (
  id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id      uuid          NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id   uuid          NOT NULL REFERENCES public.products(id),
  product_name text          NOT NULL,
  quantity     numeric(10,3) NOT NULL,
  unit_price   numeric(10,2) NOT NULL,
  subtotal     numeric(10,2) NOT NULL,
  lot_id       uuid          REFERENCES public.meat_lots(id),
  created_at   timestamptz   NOT NULL DEFAULT now()
);

-- Détail des paiements par vente (prise en charge paiement mixte)
CREATE TABLE IF NOT EXISTS public.sale_payments (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id        uuid          NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  payment_method text          NOT NULL,
  amount         numeric(10,2) NOT NULL DEFAULT 0,
  created_at     timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sale_payments_sale_id ON public.sale_payments(sale_id);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id            uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id    uuid          NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type text          NOT NULL,
  quantity      numeric(10,3) NOT NULL,
  note          text,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  created_by    uuid          REFERENCES public.users(id)
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid          NOT NULL REFERENCES public.suppliers(id),
  reference   text,
  status      text          NOT NULL DEFAULT 'draft',
  total       numeric(10,2) NOT NULL DEFAULT 0,
  ordered_at  timestamptz,
  expected_at date,
  received_at timestamptz,
  note        text,
  created_by  uuid          NOT NULL REFERENCES public.users(id),
  created_at  timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id                  uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id   uuid          NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id          uuid          NOT NULL REFERENCES public.products(id),
  product_name        text          NOT NULL,
  quantity            numeric(10,3) NOT NULL,
  received_quantity   numeric(10,3) NOT NULL DEFAULT 0,
  unit_price          numeric(10,2) NOT NULL,
  subtotal            numeric(10,2) NOT NULL,
  unit                text          NOT NULL DEFAULT 'kg'
);

CREATE TABLE IF NOT EXISTS public.customer_orders (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid          REFERENCES public.customers(id),
  customer_name  text          NOT NULL,
  customer_phone text          NOT NULL,
  event_type     text          NOT NULL DEFAULT 'autre',
  pickup_date    timestamptz   NOT NULL,
  status         text          NOT NULL DEFAULT 'pending',
  deposit        numeric(10,2) NOT NULL DEFAULT 0,
  total          numeric(10,2) NOT NULL DEFAULT 0,
  note           text,
  reference      text          NOT NULL DEFAULT '',
  created_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_campaigns (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  message_template text        NOT NULL,
  segment          text        NOT NULL DEFAULT 'all',
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid        REFERENCES public.users(id)
);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid        NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  campaign_id uuid        REFERENCES public.whatsapp_campaigns(id),
  message     text        NOT NULL,
  status      text        NOT NULL DEFAULT 'pending',
  sent_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shop_settings (
  id                     uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_name              text          NOT NULL DEFAULT 'Sultan Charcuterie',
  phone                  text,
  whatsapp               text,
  address                text,
  currency               text          NOT NULL DEFAULT 'XAF',
  currency_symbol        text          NOT NULL DEFAULT 'FCFA',
  vat_rate               numeric(5,2)  NOT NULL DEFAULT 0,
  loyalty_unit_amount    numeric       NOT NULL DEFAULT 100,
  loyalty_points_per_unit integer      NOT NULL DEFAULT 1,
  loyalty_point_value    numeric       NOT NULL DEFAULT 50,
  halal_only             boolean       NOT NULL DEFAULT true
);

-- ── PARTIE 5 : Fonctions atomiques ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION increment_stock(p_product_id UUID, p_quantity NUMERIC)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  UPDATE products SET stock_quantity = stock_quantity + p_quantity WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit % introuvable', p_product_id; END IF;
END; $$;

CREATE OR REPLACE FUNCTION decrement_stock(p_product_id UUID, p_quantity NUMERIC)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  UPDATE products SET stock_quantity = stock_quantity - p_quantity WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit % introuvable', p_product_id; END IF;
END; $$;

CREATE OR REPLACE FUNCTION increment_loyalty_points(p_customer_id UUID, p_points INTEGER)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  UPDATE customers SET loyalty_points = loyalty_points + p_points WHERE id = p_customer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Client % introuvable', p_customer_id; END IF;
END; $$;

CREATE OR REPLACE FUNCTION decrement_loyalty_points(p_customer_id UUID, p_points INTEGER)
RETURNS VOID LANGUAGE plpgsql AS $$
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
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  UPDATE customers
  SET total_spent   = total_spent + p_total,
      visits_count  = visits_count + 1,
      last_visit_at = NOW()
  WHERE id = p_customer_id;
END; $$;

-- ── PARTIE 6 : Données initiales ──────────────────────────────────────────────

INSERT INTO public.shop_settings (
  shop_name, currency, currency_symbol, vat_rate,
  loyalty_unit_amount, loyalty_points_per_unit, loyalty_point_value, halal_only
)
SELECT 'Sultan Charcuterie', 'XAF', 'FCFA', 0, 100, 1, 50, true
WHERE NOT EXISTS (SELECT 1 FROM public.shop_settings);

-- Forcer le bon nom si l'ancien nom est encore présent
UPDATE public.shop_settings SET shop_name = 'Sultan Charcuterie'
WHERE shop_name ILIKE '%delba%' OR shop_name ILIKE '%boucherie%';

-- ── PARTIE 7 : Comptes par défaut ─────────────────────────────────────────────
-- Mot de passe commun : password
-- Hash bcrypt correspondant : $2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi

INSERT INTO public.users (email, password_hash, full_name)
SELECT 'admin@delba.local',
       '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
       'Administrateur'
WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE email = 'admin@delba.local');

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM public.users WHERE email = 'admin@delba.local'
ON CONFLICT DO NOTHING;

INSERT INTO public.users (email, password_hash, full_name)
SELECT 'gerant@delba.local',
       '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
       'Gérant'
WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE email = 'gerant@delba.local');

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'manager' FROM public.users WHERE email = 'gerant@delba.local'
ON CONFLICT DO NOTHING;

INSERT INTO public.users (email, password_hash, full_name)
SELECT 'caissiere@delba.local',
       '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
       'Caissière'
WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE email = 'caissiere@delba.local');

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'employee' FROM public.users WHERE email = 'caissiere@delba.local'
ON CONFLICT DO NOTHING;

INSERT INTO public.users (email, password_hash, full_name)
SELECT 'shawarma@sultan.local',
       '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
       'Stand Shawarma'
WHERE NOT EXISTS (SELECT 1 FROM public.users WHERE email = 'shawarma@sultan.local');

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'shawarma' FROM public.users WHERE email = 'shawarma@sultan.local'
ON CONFLICT DO NOTHING;

-- ── PARTIE 8 : Catalogue produits ────────────────────────────────────────────
-- Remplacement radical : désactive tout l'ancien catalogue, insère le nouveau.
-- Idempotent : peut être rejoué sans risque (pas de DELETE → pas de problème FK).

UPDATE public.products SET active = false;

INSERT INTO public.products
  (name, category, unit, purchase_price, sale_price, low_stock_threshold, active)
VALUES
  -- ── Bœuf (≈ 2 kg) ────────────────────────────────────────────
  ('Filet',               'Bœuf',             'kg',    0, 4500, 5, true),
  ('Viande hachée',       'Bœuf',             'kg',    0, 3400, 5, true),
  ('Faux filet',          'Bœuf',             'kg',    0, 3300, 5, true),
  ('Jarret sans os',      'Bœuf',             'kg',    0, 3600, 5, true),
  ('Viande sans os',      'Bœuf',             'kg',    0, 3500, 5, true),
  ('Tranche de bœuf',     'Bœuf',             'kg',    0, 3700, 5, true),
  ('Émincé de bœuf',      'Bœuf',             'kg',    0, 4000, 5, true),
  ('Jarret avec os',      'Bœuf',             'kg',    0, 2900, 5, true),
  ('Viande avec os',      'Bœuf',             'kg',    0, 3100, 5, true),
  ('Côte de bœuf',        'Bœuf',             'kg',    0, 3100, 5, true),
  ('Paleron de bœuf',     'Bœuf',             'kg',    0, 3000, 5, true),
  ('Poitrine de bœuf',    'Bœuf',             'kg',    0, 3000, 5, true),
  ('Bavette de bœuf',     'Bœuf',             'kg',    0, 4500, 5, true),
  ('Os de bœuf',          'Bœuf',             'kg',    0,  500, 5, true),
  ('Queue de bœuf',       'Bœuf',             'kg',    0,  800, 5, true),
  ('Foie de bœuf',        'Bœuf',             'kg',    0, 3500, 5, true),
  ('Rognon',              'Bœuf',             'kg',    0, 1600, 5, true),
  -- ── Poulet ───────────────────────────────────────────────────
  ('Poulet entier moyen', 'Poulet',            'piece', 0, 3500, 5, true),
  ('Poulet entier gros',  'Poulet',            'piece', 0, 4500, 5, true),
  ('Blanc de poulet',     'Poulet',            'kg',    0, 5500, 5, true),
  ('Cuisse de poulet',    'Poulet',            'kg',    0, 4000, 5, true),
  ('Aile de poulet',      'Poulet',            'kg',    0, 3500, 5, true),
  ('Carcasse de poulet',  'Poulet',            'piece', 0, 1000, 5, true),
  -- ── Fruits & Légumes ─────────────────────────────────────────
  ('Ail',                 'Fruits & Légumes',  'kg',    0, 3800, 5, true),
  ('Oignons',             'Fruits & Légumes',  'kg',    0, 1200, 5, true),
  ('Tomate',              'Fruits & Légumes',  'kg',    0, 1000, 5, true),
  ('Carotte',             'Fruits & Légumes',  'kg',    0,  900, 5, true),
  ('Poireau',             'Fruits & Légumes',  'kg',    0,  850, 5, true),
  ('Pomme de terre',      'Fruits & Légumes',  'kg',    0, 1000, 5, true),
  ('Plantain',            'Fruits & Légumes',  'kg',    0, 1000, 5, true),
  -- ── Agneau (≈ 4 kg) ──────────────────────────────────────────
  ('Gigot agneau',        'Agneau',            'kg',    0, 5800, 5, true),
  ('Épaule agneau',       'Agneau',            'kg',    0, 5600, 5, true),
  ('Collier agneau',      'Agneau',            'kg',    0, 5000, 5, true),
  ('Poitrine agneau',     'Agneau',            'kg',    0, 5300, 5, true),
  ('Côte agneau',         'Agneau',            'kg',    0, 5500, 5, true);

-- ── MIGRATION : Intégration shawarma ↔ produits ──────────────────────────────

-- sale_items.product_id devient nullable (pour les ventes shawarma sans produit lié)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sale_items'
      AND column_name = 'product_id' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.sale_items ALTER COLUMN product_id DROP NOT NULL;
  END IF;
END $$;

-- Lien produit sur les articles du menu shawarma
ALTER TABLE public.shawarma_menu
  ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id);

-- ── MIGRATION : Commandes gérant (shop_orders) ───────────────────────────────

CREATE TABLE IF NOT EXISTS public.shop_orders (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number   integer       NOT NULL DEFAULT 0,
  customer_name  text,
  note           text,
  total          numeric(10,2) NOT NULL DEFAULT 0,
  payment_method text          NOT NULL DEFAULT 'cash',
  status         text          NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'cancelled', 'paid')),
  created_by     uuid          REFERENCES public.users(id),
  created_at     timestamptz   NOT NULL DEFAULT now(),
  updated_at     timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shop_orders_status     ON public.shop_orders(status);
CREATE INDEX IF NOT EXISTS idx_shop_orders_created_at ON public.shop_orders(created_at);

ALTER TABLE public.shop_orders ADD COLUMN IF NOT EXISTS customer_id   uuid REFERENCES public.customers(id);
ALTER TABLE public.shop_orders ADD COLUMN IF NOT EXISTS customer_phone text;

CREATE TABLE IF NOT EXISTS public.shop_order_items (
  id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     uuid          NOT NULL REFERENCES public.shop_orders(id) ON DELETE CASCADE,
  product_id   uuid          REFERENCES public.products(id),
  product_name text          NOT NULL,
  unit         text          NOT NULL DEFAULT 'kg',
  quantity     numeric(10,3) NOT NULL DEFAULT 1,
  unit_price   numeric(10,2) NOT NULL,
  subtotal     numeric(10,2) NOT NULL
);

-- ── Charges d'exploitation ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.operating_expenses (
  id            uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  category      text          NOT NULL
                  CHECK (category IN ('internet', 'paper', 'resources', 'equipment', 'other')),
  description   text          NOT NULL,
  amount        numeric(12,2) NOT NULL CHECK (amount > 0),
  currency      text          NOT NULL DEFAULT 'XAF',
  frequency     text          NOT NULL DEFAULT 'once'
                  CHECK (frequency IN ('daily', 'weekly', 'monthly', 'yearly', 'once')),
  date_recorded date          NOT NULL DEFAULT CURRENT_DATE,
  due_date      date,
  status        text          NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'paid', 'overdue')),
  provider      text,
  reference     text,
  notes         text,
  created_by    uuid          REFERENCES public.users(id),
  updated_by    uuid          REFERENCES public.users(id),
  created_at    timestamptz   NOT NULL DEFAULT now(),
  updated_at    timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_operating_expenses_status
  ON public.operating_expenses(status);
CREATE INDEX IF NOT EXISTS idx_operating_expenses_category
  ON public.operating_expenses(category);
CREATE INDEX IF NOT EXISTS idx_operating_expenses_date
  ON public.operating_expenses(date_recorded DESC);

-- ── MIGRATION : Barcode Scale (EAN-13 complet, 13 chiffres) ─────────────────
-- La colonne stocke le code-barres EAN-13 COMPLET (13 chiffres) tel que scanné.
-- La caisse identifie le produit en comparant les 7 premiers chiffres (fallback 6).
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS code text;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode_scale_prefix VARCHAR(13);

-- Élargir la colonne si elle existe déjà avec une taille inférieure à 13
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'products'
      AND column_name = 'barcode_scale_prefix'
      AND character_maximum_length < 13
  ) THEN
    ALTER TABLE public.products ALTER COLUMN barcode_scale_prefix TYPE VARCHAR(13);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_barcode_scale_prefix
  ON public.products(barcode_scale_prefix);

-- ── MIGRATION : Colonne source dans sales (séparation boucherie / shawarma) ──
-- Permet de distinguer les ventes de la boucherie (pos) et du stand shawarma.
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'pos';

-- MIGRATION RÉTROACTIVE : Tagguer les ventes shawarma déjà enregistrées.
-- Critère : toutes les lignes de sale_items ont product_id IS NULL
-- (les articles shawarma ne sont pas liés au catalogue produits).
-- Les ventes boucherie ont toujours au moins un product_id non-null.
UPDATE public.sales s
SET source = 'shawarma'
WHERE s.source = 'pos'
  AND EXISTS (
    SELECT 1 FROM public.sale_items si WHERE si.sale_id = s.id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.sale_items si
    WHERE si.sale_id = s.id AND si.product_id IS NOT NULL
  );

-- ── MODULE ALIMENTATION ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.alimentation_categories (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT        NOT NULL,
  sort_order INT         NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.alimentation_products (
  id          UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID           REFERENCES public.alimentation_categories(id) ON DELETE SET NULL,
  name        TEXT           NOT NULL,
  price       NUMERIC(12,2)  NOT NULL DEFAULT 0,
  available   BOOLEAN        NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alimentation_products_category ON public.alimentation_products(category_id);

-- Catégories par défaut (safe à ré-exécuter)
INSERT INTO public.alimentation_categories (name, sort_order) VALUES
  ('Pain & Viennoiseries', 1),
  ('Boissons',             2),
  ('Snacks',               3),
  ('Produits laitiers',    4),
  ('Épicerie',             5)
ON CONFLICT DO NOTHING;

-- ── VÉRIFICATION FINALE ───────────────────────────────────────────────────────
SELECT u.email, ur.role, u.full_name
FROM public.users u
LEFT JOIN public.user_roles ur ON ur.user_id = u.id
ORDER BY u.created_at;

-- Vérifier le peuplement barcode_scale_prefix
SELECT COUNT(*) as "Produits avec code PLU" FROM public.products 
WHERE barcode_scale_prefix IS NOT NULL AND active = true;

-- ═══════════════════════════════════════════════════════════════════════════════
-- ✅ Base prête — Sultan Charcuterie
--
-- Comptes (mot de passe : password) :
--   admin@delba.local      → Administrateur  (accès total + paramètres)
--   gerant@delba.local     → Gérant/Boucher  (sans paramètres)
--   caissiere@delba.local  → Caissière       (vente uniquement)
--   shawarma@sultan.local  → Stand Shawarma  (module shawarma uniquement)
--
-- Barcode Scanning (balance EAN-13) :
--   Fiche produit : scanner l'étiquette → les 13 chiffres complets sont stockés.
--   Caisse / Prise de commande : le scan compare les 7 premiers chiffres (fallback 6).
--   Ex : code scanné "2200101234567" → stocké "2200101234567"
--        → identifié car barcode[0:7] = "2200101" correspond au produit.
-- ═══════════════════════════════════════════════════════════════════════════════
