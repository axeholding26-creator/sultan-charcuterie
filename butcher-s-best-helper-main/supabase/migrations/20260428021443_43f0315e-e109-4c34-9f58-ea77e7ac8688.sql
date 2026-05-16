
-- ============ CRM & FIDÉLITÉ ============
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  whatsapp text,
  email text,
  address text,
  notes text,
  birthday date,
  loyalty_points integer not null default 0,
  total_spent numeric not null default 0,
  visits_count integer not null default 0,
  last_visit_at timestamptz,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_customers_phone on public.customers(phone);
create index idx_customers_whatsapp on public.customers(whatsapp);
alter table public.customers enable row level security;
create policy "customers all auth" on public.customers for all to authenticated using (true) with check (true);

-- Historique des points de fidélité
create table public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  sale_id uuid,
  points integer not null, -- positif = gain, négatif = utilisation
  reason text not null default 'sale',
  note text,
  created_at timestamptz not null default now()
);
create index idx_loyalty_customer on public.loyalty_transactions(customer_id);
alter table public.loyalty_transactions enable row level security;
create policy "loyalty all auth" on public.loyalty_transactions for all to authenticated using (true) with check (true);

-- Campagnes WhatsApp / relances
create table public.whatsapp_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  message_template text not null,
  segment text not null default 'all', -- all, vip, inactive_30d, birthday, low_points
  created_at timestamptz not null default now(),
  created_by uuid
);
alter table public.whatsapp_campaigns enable row level security;
create policy "campaigns all auth" on public.whatsapp_campaigns for all to authenticated using (true) with check (true);

create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.whatsapp_campaigns(id) on delete set null,
  customer_id uuid not null references public.customers(id) on delete cascade,
  message text not null,
  status text not null default 'pending', -- pending, sent, failed
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_wa_msg_customer on public.whatsapp_messages(customer_id);
alter table public.whatsapp_messages enable row level security;
create policy "wa_messages all auth" on public.whatsapp_messages for all to authenticated using (true) with check (true);

-- ============ FOURNISSEURS & COMMANDES D'ACHAT ============
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  phone text,
  whatsapp text,
  email text,
  address text,
  is_halal_certified boolean not null default true,
  halal_cert_number text,
  halal_cert_expiry date,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.suppliers enable row level security;
create policy "suppliers all auth" on public.suppliers for all to authenticated using (true) with check (true);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  reference text,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  status text not null default 'draft', -- draft, ordered, received, cancelled
  total numeric not null default 0,
  ordered_at timestamptz,
  expected_at date,
  received_at timestamptz,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_po_supplier on public.purchase_orders(supplier_id);
alter table public.purchase_orders enable row level security;
create policy "po all auth" on public.purchase_orders for all to authenticated using (true) with check (true);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric not null,
  unit text not null default 'kg',
  unit_price numeric not null default 0,
  subtotal numeric not null default 0,
  received_quantity numeric not null default 0
);
create index idx_poi_po on public.purchase_order_items(purchase_order_id);
alter table public.purchase_order_items enable row level security;
create policy "po_items all auth" on public.purchase_order_items for all to authenticated using (true) with check (true);

-- ============ COMMANDES CLIENTS / ÉVÉNEMENTS (Tabaski, mariages…) ============
create table public.customer_orders (
  id uuid primary key default gen_random_uuid(),
  reference text,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  customer_phone text,
  event_type text, -- tabaski, aid, mariage, bapteme, autre
  pickup_date timestamptz not null,
  status text not null default 'pending', -- pending, confirmed, ready, delivered, cancelled
  deposit numeric not null default 0,
  total numeric not null default 0,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_co_pickup on public.customer_orders(pickup_date);
create index idx_co_customer on public.customer_orders(customer_id);
alter table public.customer_orders enable row level security;
create policy "co all auth" on public.customer_orders for all to authenticated using (true) with check (true);

create table public.customer_order_items (
  id uuid primary key default gen_random_uuid(),
  customer_order_id uuid not null references public.customer_orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric not null,
  unit text not null default 'kg',
  unit_price numeric not null default 0,
  subtotal numeric not null default 0,
  note text
);
create index idx_coi_co on public.customer_order_items(customer_order_id);
alter table public.customer_order_items enable row level security;
create policy "coi all auth" on public.customer_order_items for all to authenticated using (true) with check (true);

-- ============ DÉCOUPE & TRAÇABILITÉ HALAL ============
create table public.meat_lots (
  id uuid primary key default gen_random_uuid(),
  lot_code text not null unique, -- ex: LOT-20260428-001
  animal_type text not null, -- boeuf, mouton, chevre, volaille, agneau (PAS DE PORC)
  supplier_id uuid references public.suppliers(id) on delete set null,
  slaughter_date date not null,
  slaughterhouse text,
  halal_cert_number text,
  carcass_weight numeric, -- kg
  origin text,
  status text not null default 'in_stock', -- in_stock, in_use, depleted, recalled
  expiry_date date,
  note text,
  created_at timestamptz not null default now()
);
create index idx_lot_status on public.meat_lots(status);
alter table public.meat_lots enable row level security;
create policy "lots all auth" on public.meat_lots for all to authenticated using (true) with check (true);

create table public.cutting_operations (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.meat_lots(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity_produced numeric not null, -- kg
  loss numeric not null default 0,
  butcher_name text,
  performed_at timestamptz not null default now(),
  note text
);
create index idx_cut_lot on public.cutting_operations(lot_id);
alter table public.cutting_operations enable row level security;
create policy "cut all auth" on public.cutting_operations for all to authenticated using (true) with check (true);

-- ============ LIEN VENTES <-> CLIENTS ============
alter table public.sales add column if not exists customer_id uuid references public.customers(id) on delete set null;
alter table public.sales add column if not exists points_earned integer not null default 0;
alter table public.sales add column if not exists points_used integer not null default 0;
alter table public.sales add column if not exists discount numeric not null default 0;
create index if not exists idx_sales_customer on public.sales(customer_id);

-- Lien sale_items <-> lot pour traçabilité
alter table public.sale_items add column if not exists lot_id uuid references public.meat_lots(id) on delete set null;

-- ============ PARAMÈTRES BOUTIQUE ============
create table public.shop_settings (
  id integer primary key default 1,
  shop_name text not null default 'Boucherie Delba',
  currency text not null default 'XAF',
  currency_symbol text not null default 'FCFA',
  phone text,
  whatsapp text,
  address text,
  loyalty_points_per_unit numeric not null default 1, -- 1 point par 100 FCFA
  loyalty_unit_amount numeric not null default 100, -- 100 FCFA = 1 point
  loyalty_point_value numeric not null default 50, -- 1 point = 50 FCFA en remise
  halal_only boolean not null default true,
  vat_rate numeric not null default 0,
  updated_at timestamptz not null default now(),
  constraint single_row check (id = 1)
);
insert into public.shop_settings (id) values (1) on conflict (id) do nothing;
alter table public.shop_settings enable row level security;
create policy "settings read all auth" on public.shop_settings for select to authenticated using (true);
create policy "settings update all auth" on public.shop_settings for update to authenticated using (true) with check (true);

-- ============ TRIGGER FIDÉLITÉ AUTO SUR VENTE ============
create or replace function public.handle_sale_loyalty()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.shop_settings%rowtype;
  pts integer;
begin
  if new.customer_id is null then
    return new;
  end if;
  select * into s from public.shop_settings where id = 1;
  pts := floor(new.total / coalesce(s.loyalty_unit_amount, 100))::int * coalesce(s.loyalty_points_per_unit, 1)::int;
  if pts > 0 then
    update public.customers
       set loyalty_points = loyalty_points + pts,
           total_spent = total_spent + new.total,
           visits_count = visits_count + 1,
           last_visit_at = now(),
           updated_at = now()
     where id = new.customer_id;
    insert into public.loyalty_transactions (customer_id, sale_id, points, reason)
    values (new.customer_id, new.id, pts, 'sale');
    update public.sales set points_earned = pts where id = new.id;
  else
    update public.customers
       set total_spent = total_spent + new.total,
           visits_count = visits_count + 1,
           last_visit_at = now(),
           updated_at = now()
     where id = new.customer_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sale_loyalty on public.sales;
create trigger trg_sale_loyalty
after insert on public.sales
for each row execute function public.handle_sale_loyalty();

-- ============ TRIGGER updated_at GÉNÉRIQUE ============
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

drop trigger if exists trg_customers_updated on public.customers;
create trigger trg_customers_updated before update on public.customers
for each row execute function public.tg_set_updated_at();

drop trigger if exists trg_suppliers_updated on public.suppliers;
create trigger trg_suppliers_updated before update on public.suppliers
for each row execute function public.tg_set_updated_at();

drop trigger if exists trg_po_updated on public.purchase_orders;
create trigger trg_po_updated before update on public.purchase_orders
for each row execute function public.tg_set_updated_at();

drop trigger if exists trg_co_updated on public.customer_orders;
create trigger trg_co_updated before update on public.customer_orders
for each row execute function public.tg_set_updated_at();

drop trigger if exists trg_settings_updated on public.shop_settings;
create trigger trg_settings_updated before update on public.shop_settings
for each row execute function public.tg_set_updated_at();
