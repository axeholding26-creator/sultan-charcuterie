
-- Roles
create type public.app_role as enum ('admin', 'manager', 'employee');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

-- Auto-create profile + default role on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email);
  insert into public.user_roles (user_id, role) values (new.id, 'employee');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Products
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  sku text unique,
  unit text not null default 'kg', -- kg | piece
  purchase_price numeric(10,2) not null default 0,
  sale_price numeric(10,2) not null default 0,
  stock_quantity numeric(10,3) not null default 0,
  low_stock_threshold numeric(10,3) not null default 5,
  origin text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.products enable row level security;

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  movement_type text not null, -- in | out | loss | adjustment | sale
  quantity numeric(10,3) not null,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.stock_movements enable row level security;

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  total numeric(10,2) not null default 0,
  payment_method text not null default 'cash',
  cashier_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.sales enable row level security;

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity numeric(10,3) not null,
  unit_price numeric(10,2) not null,
  subtotal numeric(10,2) not null
);
alter table public.sale_items enable row level security;

-- RLS: authenticated team members manage everything
create policy "profiles select own or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy "profiles update own" on public.profiles
  for update to authenticated using (id = auth.uid());

create policy "roles read self" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy "products all auth" on public.products for all to authenticated using (true) with check (true);
create policy "stock_movements all auth" on public.stock_movements for all to authenticated using (true) with check (true);
create policy "sales all auth" on public.sales for all to authenticated using (true) with check (true);
create policy "sale_items all auth" on public.sale_items for all to authenticated using (true) with check (true);

-- Trigger: on sale_items insert, decrement stock + log movement
create or replace function public.handle_sale_item()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  update public.products set stock_quantity = stock_quantity - new.quantity, updated_at = now()
  where id = new.product_id;
  insert into public.stock_movements (product_id, movement_type, quantity, note)
  values (new.product_id, 'sale', -new.quantity, 'Vente');
  return new;
end;
$$;
create trigger on_sale_item_insert
  after insert on public.sale_items
  for each row execute function public.handle_sale_item();

-- Trigger: on stock_movement (non-sale) insert, update product stock
create or replace function public.handle_stock_movement()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.movement_type <> 'sale' then
    update public.products set stock_quantity = stock_quantity + new.quantity, updated_at = now()
    where id = new.product_id;
  end if;
  return new;
end;
$$;
create trigger on_stock_movement_insert
  after insert on public.stock_movements
  for each row execute function public.handle_stock_movement();
