-- =====================================================================
--  GESTIA — Schéma multi-tenant (Supabase / PostgreSQL)
--  Exécuter dans : Supabase Dashboard > SQL Editor (script idempotent
--  pour une base vierge). Toutes les données sont isolées par
--  organization_id et protégées par Row Level Security.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
do $$ begin
  create type app_role as enum ('owner','admin','manager','cashier','employee');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Tables de base
-- ---------------------------------------------------------------------
create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  business_type text default 'mixte',
  currency text not null default 'XOF',
  timezone text not null default 'Africa/Ouagadougou',
  email text, phone text, address text, city text, country text default 'Burkina Faso',
  tax_id text, logo_url text,
  default_tax_rate numeric(5,2) not null default 0,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, phone text, avatar_url text, email text,
  current_organization_id uuid references organizations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role app_role not null default 'employee',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index if not exists idx_members_user on organization_members(user_id);

create table if not exists document_counters (
  organization_id uuid not null references organizations(id) on delete cascade,
  doc_type text not null,
  year int not null,
  last_number int not null default 0,
  primary key (organization_id, doc_type, year)
);

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  type text not null check (type in ('product','service','expense','income')),
  created_at timestamptz not null default now(),
  unique (organization_id, type, name)
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  customer_type text not null default 'individual' check (customer_type in ('individual','company')),
  email text, phone text, address text, city text, tax_id text, notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_customers_org on customers(organization_id, name);

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null, contact_name text, email text, phone text, address text, notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_suppliers_org on suppliers(organization_id, name);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  category_id uuid references categories(id) on delete set null,
  name text not null, sku text, description text,
  unit text not null default 'unité',
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  selling_price numeric(14,2) not null default 0 check (selling_price >= 0),
  quantity numeric(14,3) not null default 0,
  min_stock numeric(14,3) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, sku)
);
create index if not exists idx_products_org on products(organization_id, name);

create table if not exists stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  movement_type text not null check (movement_type in ('initial','in','out','adjustment','sale','sale_cancel','purchase','invoice')),
  quantity numeric(14,3) not null,
  quantity_before numeric(14,3) not null,
  quantity_after numeric(14,3) not null,
  unit_cost numeric(14,2),
  reference_type text, reference_id uuid, note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_mov on stock_movements(organization_id, product_id, created_at desc);

create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  category_id uuid references categories(id) on delete set null,
  name text not null, description text,
  price numeric(14,2) not null default 0 check (price >= 0),
  estimated_duration text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  number text not null,
  customer_id uuid references customers(id) on delete set null,
  status text not null default 'confirmed' check (status in ('draft','confirmed','cancelled')),
  sale_date timestamptz not null default now(),
  subtotal numeric(14,2) not null default 0,
  discount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  notes text,
  idempotency_key text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, number),
  unique (organization_id, idempotency_key)
);
create index if not exists idx_sales_org on sales(organization_id, sale_date desc);

create table if not exists sale_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  sale_id uuid not null references sales(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  unit_cost numeric(14,2) not null default 0,
  total numeric(14,2) not null
);

create table if not exists quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  number text not null,
  customer_id uuid references customers(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','sent','accepted','rejected','converted')),
  issue_date date not null default current_date,
  valid_until date,
  subtotal numeric(14,2) not null default 0,
  discount numeric(14,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  notes text,
  converted_invoice_id uuid,
  idempotency_key text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, number),
  unique (organization_id, idempotency_key)
);

create table if not exists quote_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  quote_id uuid not null references quotes(id) on delete cascade,
  item_type text not null check (item_type in ('product','service','custom')),
  product_id uuid references products(id) on delete set null,
  service_id uuid references services(id) on delete set null,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  total numeric(14,2) not null
);

create table if not exists service_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  number text not null,
  customer_id uuid references customers(id) on delete set null,
  service_id uuid references services(id) on delete set null,
  title text not null, description text,
  assigned_to uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','in_progress','completed','cancelled')),
  scheduled_date date,
  completed_at timestamptz,
  price numeric(14,2) not null default 0 check (price >= 0),
  cost numeric(14,2) not null default 0 check (cost >= 0),
  invoice_id uuid,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, number)
);

create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  number text not null,
  customer_id uuid references customers(id) on delete set null,
  quote_id uuid references quotes(id) on delete set null,
  sale_id uuid references sales(id) on delete set null,
  service_order_id uuid references service_orders(id) on delete set null,
  status text not null default 'issued' check (status in ('draft','issued','cancelled')),
  issue_date date not null default current_date,
  due_date date,
  subtotal numeric(14,2) not null default 0,
  discount numeric(14,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  notes text,
  idempotency_key text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, number),
  unique (organization_id, idempotency_key)
);
create index if not exists idx_invoices_org on invoices(organization_id, issue_date desc);

do $$ begin
  alter table service_orders add constraint service_orders_invoice_fk foreign key (invoice_id) references invoices(id) on delete set null;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table quotes add constraint quotes_converted_invoice_fk foreign key (converted_invoice_id) references invoices(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists invoice_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  item_type text not null check (item_type in ('product','service','custom')),
  product_id uuid references products(id) on delete set null,
  service_id uuid references services(id) on delete set null,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  unit_cost numeric(14,2) not null default 0,
  total numeric(14,2) not null
);

create table if not exists purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  number text not null,
  supplier_id uuid references suppliers(id) on delete set null,
  status text not null default 'ordered' check (status in ('draft','ordered','received','cancelled')),
  order_date date not null default current_date,
  received_at timestamptz,
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partial','paid')),
  notes text,
  idempotency_key text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, number),
  unique (organization_id, idempotency_key)
);

create table if not exists purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  purchase_order_id uuid not null references purchase_orders(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  total numeric(14,2) not null
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  direction text not null default 'in' check (direction in ('in','out')),
  customer_id uuid references customers(id) on delete set null,
  supplier_id uuid references suppliers(id) on delete set null,
  sale_id uuid references sales(id) on delete set null,
  invoice_id uuid references invoices(id) on delete set null,
  purchase_order_id uuid references purchase_orders(id) on delete set null,
  category_id uuid references categories(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','mobile_money','card','bank_transfer','cheque','other')),
  reference text, description text,
  paid_at timestamptz not null default now(),
  idempotency_key text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id, idempotency_key)
);
create index if not exists idx_payments_org on payments(organization_id, paid_at desc);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  category_id uuid references categories(id) on delete set null,
  supplier_id uuid references suppliers(id) on delete set null,
  description text not null,
  amount numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method text not null default 'cash',
  reference text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists idx_expenses_org on expenses(organization_id, expense_date desc);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  type text not null default 'info',
  title text not null, message text, link text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_notif_org on notifications(organization_id, created_at desc);

create table if not exists audit_logs (
  id bigserial primary key,
  organization_id uuid references organizations(id) on delete cascade,
  user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_org on audit_logs(organization_id, created_at desc);

-- ---------------------------------------------------------------------
-- Fonctions d'autorisation (SECURITY DEFINER → évite la récursion RLS)
-- ---------------------------------------------------------------------
create or replace function is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organization_members
    where organization_id = p_org and user_id = auth.uid() and is_active);
$$;

create or replace function has_role(p_org uuid, p_roles app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organization_members
    where organization_id = p_org and user_id = auth.uid() and is_active and role = any(p_roles));
$$;

create or replace function assert_role(p_org uuid, p_roles app_role[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Non authentifié'; end if;
  if not has_role(p_org, p_roles) then
    raise exception 'Accès refusé : permissions insuffisantes' using errcode = '42501';
  end if;
end $$;

create or replace function next_number(p_org uuid, p_type text, p_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare v_year int := extract(year from (now() at time zone 'Africa/Ouagadougou'))::int; v_n int;
begin
  insert into document_counters(organization_id, doc_type, year, last_number)
  values (p_org, p_type, v_year, 1)
  on conflict (organization_id, doc_type, year)
  do update set last_number = document_counters.last_number + 1
  returning last_number into v_n;
  return p_prefix || '-' || v_year || '-' || lpad(v_n::text, 4, '0');
end $$;

revoke all on function next_number(uuid,text,text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Triggers utilitaires
-- ---------------------------------------------------------------------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create or replace function service_order_status() returns trigger language plpgsql as $$
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then new.completed_at = now(); end if;
  if new.status <> 'completed' then new.completed_at = null; end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['organizations','profiles','customers','suppliers','products','services','service_orders'] loop
    execute format('drop trigger if exists trg_updated_at on %I', t);
    execute format('create trigger trg_updated_at before update on %I for each row execute function set_updated_at()', t);
  end loop;
end $$;

drop trigger if exists trg_so_status on service_orders;
create trigger trg_so_status before insert or update of status on service_orders
for each row execute function service_order_status();

-- Profil créé automatiquement à l'inscription
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

-- Journal d'audit générique
create or replace function audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_id uuid; v_details jsonb;
begin
  if tg_op = 'DELETE' then
    v_org := old.organization_id; v_id := old.id; v_details := to_jsonb(old);
  else
    v_org := new.organization_id; v_id := new.id;
    v_details := case when tg_op = 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)) else to_jsonb(new) end;
  end if;
  insert into audit_logs(organization_id, user_id, action, entity_type, entity_id, details)
  values (v_org, auth.uid(), lower(tg_op), tg_table_name, v_id, v_details);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['customers','products','services','sales','invoices','quotes','payments','expenses','stock_movements','purchase_orders','service_orders','suppliers'] loop
    execute format('drop trigger if exists trg_audit on %I', t);
    execute format('create trigger trg_audit after insert or update or delete on %I for each row execute function audit_trigger()', t);
  end loop;
end $$;

-- Notification automatique de stock bas
create or replace function low_stock_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_active and new.min_stock > 0 and new.quantity <= new.min_stock
     and (tg_op = 'INSERT' or old.quantity > old.min_stock or old.quantity is distinct from new.quantity) then
    if not exists (select 1 from notifications where organization_id = new.organization_id
                   and type = 'low_stock' and entity_id = new.id and read_at is null) then
      insert into notifications(organization_id, type, title, message, link, entity_id)
      values (new.organization_id, 'low_stock', 'Stock bas : ' || new.name,
              'Quantité actuelle : ' || new.quantity || ' ' || new.unit || ' (minimum : ' || new.min_stock || ')',
              '/produits', new.id);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_low_stock on products;
create trigger trg_low_stock after insert or update of quantity, min_stock on products
for each row execute function low_stock_notify();

-- Empêche la modification directe des quantités (seulement via les RPC)
create or replace function protect_product_quantity() returns trigger
language plpgsql as $$
begin
  if new.quantity is distinct from old.quantity and coalesce(current_setting('app.stock_rpc', true), '') <> 'on' then
    raise exception 'La quantité en stock ne peut être modifiée que par un mouvement de stock';
  end if;
  return new;
end $$;
drop trigger if exists trg_protect_qty on products;
create trigger trg_protect_qty before update on products
for each row execute function protect_product_quantity();

-- ---------------------------------------------------------------------
-- Mouvement de stock interne (verrouillage de ligne + historique)
-- ---------------------------------------------------------------------
create or replace function _move_stock(p_org uuid, p_product uuid, p_delta numeric, p_type text,
  p_ref_type text, p_ref_id uuid, p_note text, p_allow_negative boolean default false, p_unit_cost numeric default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_before numeric; v_after numeric; v_name text;
begin
  select quantity, name into v_before, v_name from products
   where id = p_product and organization_id = p_org for update;
  if not found then raise exception 'Produit introuvable dans cette entreprise'; end if;
  v_after := v_before + p_delta;
  if v_after < 0 and not p_allow_negative then
    raise exception 'Stock insuffisant pour « % » (disponible : %, demandé : %)', v_name, v_before, abs(p_delta);
  end if;
  perform set_config('app.stock_rpc', 'on', true);
  update products set quantity = v_after where id = p_product;
  perform set_config('app.stock_rpc', 'off', true);
  insert into stock_movements(organization_id, product_id, movement_type, quantity, quantity_before, quantity_after,
    unit_cost, reference_type, reference_id, note, created_by)
  values (p_org, p_product, p_type, p_delta, v_before, v_after, p_unit_cost, p_ref_type, p_ref_id, p_note, auth.uid());
  return v_after;
end $$;
revoke all on function _move_stock(uuid,uuid,numeric,text,text,uuid,text,boolean,numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC : Organisation
-- ---------------------------------------------------------------------
create or replace function create_organization(p_name text, p_business_type text default 'mixte',
  p_phone text default null, p_email text default null, p_address text default null, p_city text default null,
  p_currency text default 'XOF', p_timezone text default 'Africa/Ouagadougou')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Non authentifié'; end if;
  if char_length(trim(coalesce(p_name,''))) < 2 then raise exception 'Nom de l''entreprise invalide'; end if;
  perform set_config('app.license_setup', 'on', true);
  insert into organizations(name, business_type, phone, email, address, city, currency, timezone, created_by)
  values (trim(p_name), p_business_type, p_phone, p_email, p_address, p_city, coalesce(p_currency,'XOF'), coalesce(p_timezone,'Africa/Ouagadougou'), v_uid)
  returning id into v_org;
  insert into organization_members(organization_id, user_id, role) values (v_org, v_uid, 'owner');
  insert into profiles(id, current_organization_id) values (v_uid, v_org)
  on conflict (id) do update set current_organization_id = v_org;
  insert into categories(organization_id, name, type) values
    (v_org,'Général','product'),(v_org,'Général','service'),
    (v_org,'Loyer','expense'),(v_org,'Salaires','expense'),(v_org,'Électricité & eau','expense'),
    (v_org,'Transport','expense'),(v_org,'Fournitures','expense'),(v_org,'Marketing','expense'),(v_org,'Autres','expense'),
    (v_org,'Autres revenus','income'),(v_org,'Apport','income');
  perform set_config('app.license_setup', 'off', true);
  return v_org;
end $$;

create or replace function set_current_organization(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_org) then raise exception 'Accès refusé'; end if;
  update profiles set current_organization_id = p_org where id = auth.uid();
end $$;

create or replace function add_member_by_email(p_org uuid, p_email text, p_role app_role)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_id uuid;
begin
  perform assert_role(p_org, array['owner','admin']::app_role[]);
  if p_role = 'owner' and not has_role(p_org, array['owner']::app_role[]) then
    raise exception 'Seul un propriétaire peut nommer un propriétaire'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'Aucun compte trouvé pour %. L''utilisateur doit d''abord s''inscrire.', p_email; end if;
  insert into organization_members(organization_id, user_id, role) values (p_org, v_user, p_role)
  on conflict (organization_id, user_id) do update set role = excluded.role, is_active = true
  returning id into v_id;
  return v_id;
end $$;

create or replace function update_member_role(p_member uuid, p_role app_role) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_old app_role; v_user uuid;
begin
  select organization_id, role, user_id into v_org, v_old, v_user from organization_members where id = p_member;
  if v_org is null then raise exception 'Membre introuvable'; end if;
  perform assert_role(v_org, array['owner','admin']::app_role[]);
  if (v_old = 'owner' or p_role = 'owner') and not has_role(v_org, array['owner']::app_role[]) then
    raise exception 'Seul un propriétaire peut modifier ce rôle'; end if;
  if v_old = 'owner' and p_role <> 'owner' and
     (select count(*) from organization_members where organization_id = v_org and role = 'owner' and is_active) <= 1 then
    raise exception 'L''entreprise doit conserver au moins un propriétaire'; end if;
  update organization_members set role = p_role where id = p_member;
end $$;

create or replace function remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_role app_role;
begin
  select organization_id, role into v_org, v_role from organization_members where id = p_member;
  if v_org is null then raise exception 'Membre introuvable'; end if;
  perform assert_role(v_org, array['owner','admin']::app_role[]);
  if v_role = 'owner' then raise exception 'Impossible de retirer un propriétaire'; end if;
  delete from organization_members where id = p_member;
end $$;

-- ---------------------------------------------------------------------
-- RPC : Stock
-- ---------------------------------------------------------------------
create or replace function adjust_stock(p_org uuid, p_product uuid, p_type text, p_quantity numeric, p_note text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_current numeric; v_delta numeric;
begin
  perform assert_role(p_org, array['owner','admin','manager']::app_role[]);
  if p_type not in ('in','out','adjustment') then raise exception 'Type de mouvement invalide'; end if;
  if p_quantity is null or p_quantity < 0 then raise exception 'Quantité invalide'; end if;
  if p_type = 'adjustment' then
    select quantity into v_current from products where id = p_product and organization_id = p_org;
    if not found then raise exception 'Produit introuvable'; end if;
    v_delta := p_quantity - v_current;
    if v_delta = 0 then return v_current; end if;
  elsif p_type = 'in' then v_delta := p_quantity;
  else v_delta := -p_quantity; end if;
  return _move_stock(p_org, p_product, v_delta, p_type, 'manual', null, p_note, false, null);
end $$;

create or replace function create_product(p_org uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_qty numeric := coalesce((p_data->>'quantity')::numeric, 0);
begin
  perform assert_role(p_org, array['owner','admin','manager']::app_role[]);
  if coalesce(trim(p_data->>'name'),'') = '' then raise exception 'Le nom du produit est obligatoire'; end if;
  insert into products(organization_id, category_id, name, sku, description, unit, purchase_price, selling_price, min_stock, is_active)
  values (p_org, nullif(p_data->>'category_id','')::uuid, trim(p_data->>'name'), nullif(trim(p_data->>'sku'),''),
    p_data->>'description', coalesce(nullif(p_data->>'unit',''),'unité'),
    coalesce((p_data->>'purchase_price')::numeric,0), coalesce((p_data->>'selling_price')::numeric,0),
    coalesce((p_data->>'min_stock')::numeric,0), coalesce((p_data->>'is_active')::boolean, true))
  returning id into v_id;
  if v_qty > 0 then
    perform _move_stock(p_org, v_id, v_qty, 'initial', 'product', v_id, 'Stock initial', false, (p_data->>'purchase_price')::numeric);
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RPC : Ventes (transaction atomique + idempotence)
-- p_items = [{product_id, quantity, unit_price}]
-- ---------------------------------------------------------------------
create or replace function create_sale(p_org uuid, p_customer uuid, p_items jsonb, p_discount numeric,
  p_payment_amount numeric, p_payment_method text, p_notes text, p_idempotency_key text, p_status text default 'confirmed')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_sale uuid; v_item jsonb; v_prod record; v_qty numeric; v_price numeric; v_sub numeric := 0; v_total numeric;
  v_pay numeric := coalesce(p_payment_amount,0);
begin
  perform assert_role(p_org, array['owner','admin','manager','cashier']::app_role[]);
  if p_idempotency_key is not null then
    select id into v_sale from sales where organization_id = p_org and idempotency_key = p_idempotency_key;
    if found then return v_sale; end if;
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'La vente doit contenir au moins un produit'; end if;
  if p_status not in ('draft','confirmed') then raise exception 'Statut invalide'; end if;
  if p_customer is not null and not exists (select 1 from customers where id = p_customer and organization_id = p_org) then
    raise exception 'Client invalide'; end if;

  insert into sales(organization_id, number, customer_id, status, notes, idempotency_key, created_by)
  values (p_org, next_number(p_org,'sale','VNT'), p_customer, p_status, p_notes, p_idempotency_key, auth.uid())
  returning id into v_sale;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'Quantité invalide'; end if;
    select id, name, selling_price, purchase_price into v_prod from products
      where id = (v_item->>'product_id')::uuid and organization_id = p_org;
    if not found then raise exception 'Produit introuvable'; end if;
    v_price := coalesce((v_item->>'unit_price')::numeric, v_prod.selling_price);
    if v_price < 0 then raise exception 'Prix invalide'; end if;
    insert into sale_items(organization_id, sale_id, product_id, description, quantity, unit_price, unit_cost, total)
    values (p_org, v_sale, v_prod.id, v_prod.name, v_qty, v_price, v_prod.purchase_price, round(v_qty * v_price, 2));
    v_sub := v_sub + round(v_qty * v_price, 2);
    if p_status = 'confirmed' then
      perform _move_stock(p_org, v_prod.id, -v_qty, 'sale', 'sale', v_sale, null, false, v_prod.purchase_price);
    end if;
  end loop;

  if coalesce(p_discount,0) < 0 or coalesce(p_discount,0) > v_sub then raise exception 'Remise invalide'; end if;
  v_total := v_sub - coalesce(p_discount,0);
  if v_pay < 0 or v_pay > v_total then raise exception 'Le montant payé ne peut pas dépasser le total (%)', v_total; end if;

  update sales set subtotal = v_sub, discount = coalesce(p_discount,0), total = v_total where id = v_sale;

  if v_pay > 0 and p_status = 'confirmed' then
    insert into payments(organization_id, direction, customer_id, sale_id, amount, method, description, idempotency_key, created_by)
    values (p_org, 'in', p_customer, v_sale, v_pay, coalesce(p_payment_method,'cash'), 'Paiement vente',
      case when p_idempotency_key is null then null else p_idempotency_key || ':pay' end, auth.uid());
  end if;
  update sales set amount_paid = v_pay,
    payment_status = case when v_pay >= v_total then 'paid' when v_pay > 0 then 'partial' else 'unpaid' end
  where id = v_sale;
  return v_sale;
end $$;

create or replace function confirm_sale(p_sale uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_s record; v_i record;
begin
  select * into v_s from sales where id = p_sale for update;
  if not found then raise exception 'Vente introuvable'; end if;
  perform assert_role(v_s.organization_id, array['owner','admin','manager','cashier']::app_role[]);
  if v_s.status <> 'draft' then raise exception 'Seul un brouillon peut être confirmé'; end if;
  for v_i in select * from sale_items where sale_id = p_sale and product_id is not null loop
    perform _move_stock(v_s.organization_id, v_i.product_id, -v_i.quantity, 'sale', 'sale', p_sale, null, false, v_i.unit_cost);
  end loop;
  update sales set status = 'confirmed' where id = p_sale;
end $$;

create or replace function cancel_sale(p_sale uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_s record; v_i record;
begin
  select * into v_s from sales where id = p_sale for update;
  if not found then raise exception 'Vente introuvable'; end if;
  perform assert_role(v_s.organization_id, array['owner','admin','manager']::app_role[]);
  if v_s.status = 'cancelled' then return; end if;
  if v_s.amount_paid > 0 then raise exception 'Impossible d''annuler une vente avec des paiements enregistrés'; end if;
  if v_s.status = 'confirmed' then
    for v_i in select * from sale_items where sale_id = p_sale and product_id is not null loop
      perform _move_stock(v_s.organization_id, v_i.product_id, v_i.quantity, 'sale_cancel', 'sale', p_sale, p_reason, true, v_i.unit_cost);
    end loop;
  end if;
  update sales set status = 'cancelled', notes = concat_ws(' | ', notes, 'Annulée : ' || p_reason) where id = p_sale;
end $$;

-- ---------------------------------------------------------------------
-- RPC : Devis & factures
-- p_items = [{item_type, product_id, service_id, description, quantity, unit_price}]
-- ---------------------------------------------------------------------
create or replace function create_document(p_org uuid, p_kind text, p_customer uuid, p_items jsonb,
  p_discount numeric, p_tax_rate numeric, p_issue_date date, p_due_date date, p_notes text, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_item jsonb; v_qty numeric; v_price numeric; v_sub numeric := 0; v_tax numeric; v_total numeric;
  v_type text; v_prod uuid; v_serv uuid; v_desc text; v_cost numeric;
begin
  perform assert_role(p_org, array['owner','admin','manager','cashier']::app_role[]);
  if p_kind not in ('quote','invoice') then raise exception 'Type de document invalide'; end if;
  if p_idempotency_key is not null then
    if p_kind = 'quote' then select id into v_id from quotes where organization_id = p_org and idempotency_key = p_idempotency_key;
    else select id into v_id from invoices where organization_id = p_org and idempotency_key = p_idempotency_key; end if;
    if v_id is not null then return v_id; end if;
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Le document doit contenir au moins une ligne'; end if;
  if p_customer is not null and not exists (select 1 from customers where id = p_customer and organization_id = p_org) then
    raise exception 'Client invalide'; end if;

  if p_kind = 'quote' then
    insert into quotes(organization_id, number, customer_id, issue_date, valid_until, notes, tax_rate, idempotency_key, created_by)
    values (p_org, next_number(p_org,'quote','DEV'), p_customer, coalesce(p_issue_date, current_date), p_due_date, p_notes,
      coalesce(p_tax_rate,0), p_idempotency_key, auth.uid()) returning id into v_id;
  else
    insert into invoices(organization_id, number, customer_id, issue_date, due_date, notes, tax_rate, idempotency_key, created_by)
    values (p_org, next_number(p_org,'invoice','FAC'), p_customer, coalesce(p_issue_date, current_date), p_due_date, p_notes,
      coalesce(p_tax_rate,0), p_idempotency_key, auth.uid()) returning id into v_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_type := coalesce(v_item->>'item_type','custom');
    v_qty := (v_item->>'quantity')::numeric; v_price := (v_item->>'unit_price')::numeric;
    v_prod := nullif(v_item->>'product_id','')::uuid; v_serv := nullif(v_item->>'service_id','')::uuid;
    v_desc := trim(coalesce(v_item->>'description','')); v_cost := 0;
    if v_qty is null or v_qty <= 0 or v_price is null or v_price < 0 then raise exception 'Ligne invalide : quantité ou prix'; end if;
    if v_type = 'product' then
      select coalesce(nullif(v_desc,''), name), purchase_price into v_desc, v_cost from products where id = v_prod and organization_id = p_org;
      if not found then raise exception 'Produit introuvable'; end if;
    elsif v_type = 'service' then
      select coalesce(nullif(v_desc,''), name) into v_desc from services where id = v_serv and organization_id = p_org;
      if not found then raise exception 'Service introuvable'; end if;
    elsif v_desc = '' then raise exception 'Description obligatoire pour une ligne libre'; end if;

    if p_kind = 'quote' then
      insert into quote_items(organization_id, quote_id, item_type, product_id, service_id, description, quantity, unit_price, total)
      values (p_org, v_id, v_type, v_prod, v_serv, v_desc, v_qty, v_price, round(v_qty*v_price,2));
    else
      insert into invoice_items(organization_id, invoice_id, item_type, product_id, service_id, description, quantity, unit_price, unit_cost, total)
      values (p_org, v_id, v_type, v_prod, v_serv, v_desc, v_qty, v_price, coalesce(v_cost,0), round(v_qty*v_price,2));
      if v_type = 'product' then
        perform _move_stock(p_org, v_prod, -v_qty, 'invoice', 'invoice', v_id, null, false, v_cost);
      end if;
    end if;
    v_sub := v_sub + round(v_qty*v_price,2);
  end loop;

  if coalesce(p_discount,0) < 0 or coalesce(p_discount,0) > v_sub then raise exception 'Remise invalide'; end if;
  v_tax := round((v_sub - coalesce(p_discount,0)) * coalesce(p_tax_rate,0) / 100, 2);
  v_total := v_sub - coalesce(p_discount,0) + v_tax;
  if p_kind = 'quote' then
    update quotes set subtotal = v_sub, discount = coalesce(p_discount,0), tax = v_tax, total = v_total where id = v_id;
  else
    update invoices set subtotal = v_sub, discount = coalesce(p_discount,0), tax = v_tax, total = v_total where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function convert_quote_to_invoice(p_quote uuid, p_due_date date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_q record; v_inv uuid; v_i record;
begin
  select * into v_q from quotes where id = p_quote for update;
  if not found then raise exception 'Devis introuvable'; end if;
  perform assert_role(v_q.organization_id, array['owner','admin','manager','cashier']::app_role[]);
  if v_q.status = 'converted' then return v_q.converted_invoice_id; end if;
  if v_q.status = 'rejected' then raise exception 'Un devis refusé ne peut pas être converti'; end if;
  insert into invoices(organization_id, number, customer_id, quote_id, issue_date, due_date, subtotal, discount, tax_rate, tax, total, notes, created_by)
  values (v_q.organization_id, next_number(v_q.organization_id,'invoice','FAC'), v_q.customer_id, v_q.id, current_date,
    coalesce(p_due_date, current_date + 30), v_q.subtotal, v_q.discount, v_q.tax_rate, v_q.tax, v_q.total, v_q.notes, auth.uid())
  returning id into v_inv;
  for v_i in select * from quote_items where quote_id = p_quote loop
    insert into invoice_items(organization_id, invoice_id, item_type, product_id, service_id, description, quantity, unit_price, unit_cost, total)
    values (v_q.organization_id, v_inv, v_i.item_type, v_i.product_id, v_i.service_id, v_i.description, v_i.quantity, v_i.unit_price,
      coalesce((select purchase_price from products where id = v_i.product_id),0), v_i.total);
    if v_i.item_type = 'product' and v_i.product_id is not null then
      perform _move_stock(v_q.organization_id, v_i.product_id, -v_i.quantity, 'invoice', 'invoice', v_inv, 'Depuis devis ' || v_q.number, false, null);
    end if;
  end loop;
  update quotes set status = 'converted', converted_invoice_id = v_inv where id = p_quote;
  return v_inv;
end $$;

create or replace function update_quote_status(p_quote uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_status text;
begin
  select organization_id, status into v_org, v_status from quotes where id = p_quote;
  if v_org is null then raise exception 'Devis introuvable'; end if;
  perform assert_role(v_org, array['owner','admin','manager','cashier']::app_role[]);
  if p_status not in ('draft','sent','accepted','rejected') then raise exception 'Statut invalide'; end if;
  if v_status = 'converted' then raise exception 'Devis déjà converti'; end if;
  update quotes set status = p_status where id = p_quote;
end $$;

create or replace function cancel_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_inv record; v_i record;
begin
  select * into v_inv from invoices where id = p_invoice for update;
  if not found then raise exception 'Facture introuvable'; end if;
  perform assert_role(v_inv.organization_id, array['owner','admin','manager']::app_role[]);
  if v_inv.status = 'cancelled' then return; end if;
  if v_inv.amount_paid > 0 then raise exception 'Impossible d''annuler une facture avec des paiements'; end if;
  if v_inv.sale_id is null then
    for v_i in select * from invoice_items where invoice_id = p_invoice and item_type = 'product' and product_id is not null loop
      perform _move_stock(v_inv.organization_id, v_i.product_id, v_i.quantity, 'sale_cancel', 'invoice', p_invoice, 'Annulation facture', true, null);
    end loop;
  end if;
  update service_orders set invoice_id = null where invoice_id = p_invoice;
  update invoices set status = 'cancelled' where id = p_invoice;
end $$;

-- Facture d'une intervention
create or replace function invoice_service_order(p_order uuid, p_tax_rate numeric default 0, p_due_date date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_o record; v_inv uuid; v_tax numeric;
begin
  select * into v_o from service_orders where id = p_order for update;
  if not found then raise exception 'Intervention introuvable'; end if;
  perform assert_role(v_o.organization_id, array['owner','admin','manager','cashier']::app_role[]);
  if v_o.invoice_id is not null then return v_o.invoice_id; end if;
  if v_o.status = 'cancelled' then raise exception 'Intervention annulée'; end if;
  if v_o.price <= 0 then raise exception 'Le prix de l''intervention doit être supérieur à 0'; end if;
  v_tax := round(v_o.price * coalesce(p_tax_rate,0) / 100, 2);
  insert into invoices(organization_id, number, customer_id, service_order_id, due_date, subtotal, tax_rate, tax, total, created_by)
  values (v_o.organization_id, next_number(v_o.organization_id,'invoice','FAC'), v_o.customer_id, v_o.id,
    coalesce(p_due_date, current_date + 30), v_o.price, coalesce(p_tax_rate,0), v_tax, v_o.price + v_tax, auth.uid())
  returning id into v_inv;
  insert into invoice_items(organization_id, invoice_id, item_type, service_id, description, quantity, unit_price, unit_cost, total)
  values (v_o.organization_id, v_inv, 'service', v_o.service_id, v_o.title, 1, v_o.price, v_o.cost, v_o.price);
  update service_orders set invoice_id = v_inv where id = p_order;
  return v_inv;
end $$;

create or replace function create_service_order(p_org uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform assert_role(p_org, array['owner','admin','manager','cashier']::app_role[]);
  if coalesce(trim(p_data->>'title'),'') = '' then raise exception 'Le titre est obligatoire'; end if;
  if nullif(p_data->>'assigned_to','') is not null and not exists (
    select 1 from organization_members where organization_id = p_org and user_id = (p_data->>'assigned_to')::uuid) then
    raise exception 'Employé assigné invalide'; end if;
  insert into service_orders(organization_id, number, customer_id, service_id, title, description, assigned_to, status,
    scheduled_date, price, cost, created_by)
  values (p_org, next_number(p_org,'service_order','INT'), nullif(p_data->>'customer_id','')::uuid, nullif(p_data->>'service_id','')::uuid,
    trim(p_data->>'title'), p_data->>'description', nullif(p_data->>'assigned_to','')::uuid, coalesce(nullif(p_data->>'status',''),'pending'),
    nullif(p_data->>'scheduled_date','')::date, coalesce((p_data->>'price')::numeric,0), coalesce((p_data->>'cost')::numeric,0), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- RPC : Paiements (partiels, idempotents, verrouillés)
-- ---------------------------------------------------------------------
create or replace function record_payment(p_org uuid, p_target_type text, p_target_id uuid, p_amount numeric,
  p_method text, p_reference text, p_paid_at timestamptz, p_idempotency_key text,
  p_description text default null, p_category uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_pay uuid; v_total numeric; v_paid numeric; v_customer uuid; v_supplier uuid; v_status text;
begin
  perform assert_role(p_org, array['owner','admin','manager','cashier']::app_role[]);
  if p_idempotency_key is not null then
    select id into v_pay from payments where organization_id = p_org and idempotency_key = p_idempotency_key;
    if found then return v_pay; end if;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Montant invalide'; end if;

  if p_target_type = 'sale' then
    select total, amount_paid, customer_id, status into v_total, v_paid, v_customer, v_status from sales
     where id = p_target_id and organization_id = p_org for update;
    if not found then raise exception 'Vente introuvable'; end if;
    if v_status <> 'confirmed' then raise exception 'La vente doit être confirmée'; end if;
  elsif p_target_type = 'invoice' then
    select total, amount_paid, customer_id, status into v_total, v_paid, v_customer, v_status from invoices
     where id = p_target_id and organization_id = p_org for update;
    if not found then raise exception 'Facture introuvable'; end if;
    if v_status = 'cancelled' then raise exception 'Facture annulée'; end if;
  elsif p_target_type = 'purchase_order' then
    perform assert_role(p_org, array['owner','admin','manager']::app_role[]);
    select total, amount_paid, supplier_id, status into v_total, v_paid, v_supplier, v_status from purchase_orders
     where id = p_target_id and organization_id = p_org for update;
    if not found then raise exception 'Commande introuvable'; end if;
    if v_status = 'cancelled' then raise exception 'Commande annulée'; end if;
  elsif p_target_type = 'income' then
    insert into payments(organization_id, direction, amount, method, reference, description, category_id, paid_at, idempotency_key, created_by)
    values (p_org, 'in', p_amount, coalesce(p_method,'cash'), p_reference, coalesce(p_description,'Revenu divers'), p_category,
      coalesce(p_paid_at, now()), p_idempotency_key, auth.uid()) returning id into v_pay;
    return v_pay;
  else raise exception 'Type de paiement invalide'; end if;

  if p_amount > (v_total - v_paid) + 0.001 then
    raise exception 'Le montant dépasse le solde restant (%)', v_total - v_paid; end if;

  insert into payments(organization_id, direction, customer_id, supplier_id, sale_id, invoice_id, purchase_order_id,
    amount, method, reference, description, paid_at, idempotency_key, created_by)
  values (p_org, case when p_target_type = 'purchase_order' then 'out' else 'in' end, v_customer, v_supplier,
    case when p_target_type='sale' then p_target_id end, case when p_target_type='invoice' then p_target_id end,
    case when p_target_type='purchase_order' then p_target_id end,
    p_amount, coalesce(p_method,'cash'), p_reference, p_description, coalesce(p_paid_at, now()), p_idempotency_key, auth.uid())
  returning id into v_pay;

  v_paid := v_paid + p_amount;
  v_status := case when v_paid >= v_total then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end;
  if p_target_type = 'sale' then update sales set amount_paid = v_paid, payment_status = v_status where id = p_target_id;
  elsif p_target_type = 'invoice' then update invoices set amount_paid = v_paid, payment_status = v_status where id = p_target_id;
  else update purchase_orders set amount_paid = v_paid, payment_status = v_status where id = p_target_id; end if;
  return v_pay;
end $$;

-- ---------------------------------------------------------------------
-- RPC : Achats fournisseurs
-- ---------------------------------------------------------------------
create or replace function create_purchase_order(p_org uuid, p_supplier uuid, p_items jsonb, p_notes text, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_item jsonb; v_qty numeric; v_cost numeric; v_total numeric := 0;
begin
  perform assert_role(p_org, array['owner','admin','manager']::app_role[]);
  if p_idempotency_key is not null then
    select id into v_id from purchase_orders where organization_id = p_org and idempotency_key = p_idempotency_key;
    if found then return v_id; end if;
  end if;
  if p_supplier is null or not exists (select 1 from suppliers where id = p_supplier and organization_id = p_org) then
    raise exception 'Fournisseur invalide'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'La commande doit contenir au moins un produit'; end if;
  insert into purchase_orders(organization_id, number, supplier_id, notes, idempotency_key, created_by)
  values (p_org, next_number(p_org,'purchase','BC'), p_supplier, p_notes, p_idempotency_key, auth.uid()) returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::numeric; v_cost := (v_item->>'unit_cost')::numeric;
    if v_qty is null or v_qty <= 0 or v_cost is null or v_cost < 0 then raise exception 'Ligne invalide'; end if;
    if not exists (select 1 from products where id = (v_item->>'product_id')::uuid and organization_id = p_org) then
      raise exception 'Produit introuvable'; end if;
    insert into purchase_order_items(organization_id, purchase_order_id, product_id, quantity, unit_cost, total)
    values (p_org, v_id, (v_item->>'product_id')::uuid, v_qty, v_cost, round(v_qty*v_cost,2));
    v_total := v_total + round(v_qty*v_cost,2);
  end loop;
  update purchase_orders set total = v_total where id = v_id;
  return v_id;
end $$;

create or replace function receive_purchase_order(p_po uuid, p_update_cost boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare v_po record; v_i record;
begin
  select * into v_po from purchase_orders where id = p_po for update;
  if not found then raise exception 'Commande introuvable'; end if;
  perform assert_role(v_po.organization_id, array['owner','admin','manager']::app_role[]);
  if v_po.status = 'received' then return; end if;
  if v_po.status = 'cancelled' then raise exception 'Commande annulée'; end if;
  for v_i in select * from purchase_order_items where purchase_order_id = p_po loop
    perform _move_stock(v_po.organization_id, v_i.product_id, v_i.quantity, 'purchase', 'purchase_order', p_po, 'Réception ' || v_po.number, false, v_i.unit_cost);
    if p_update_cost then update products set purchase_price = v_i.unit_cost where id = v_i.product_id; end if;
  end loop;
  update purchase_orders set status = 'received', received_at = now() where id = p_po;
end $$;

create or replace function cancel_purchase_order(p_po uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_po record;
begin
  select * into v_po from purchase_orders where id = p_po for update;
  if not found then raise exception 'Commande introuvable'; end if;
  perform assert_role(v_po.organization_id, array['owner','admin','manager']::app_role[]);
  if v_po.status = 'received' then raise exception 'Commande déjà réceptionnée'; end if;
  if v_po.amount_paid > 0 then raise exception 'Commande avec paiements'; end if;
  update purchase_orders set status = 'cancelled' where id = p_po;
end $$;

-- ---------------------------------------------------------------------
-- RPC : Tableau de bord & rapports (données réelles)
-- ---------------------------------------------------------------------
create or replace function dashboard_stats(p_org uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Africa/Ouagadougou'; r jsonb;
  v_sales numeric; v_sales_count int; v_inv numeric; v_service numeric; v_exp numeric; v_cogs numeric; v_scost numeric;
  v_outstanding numeric; v_customers int; v_low int; v_other_income numeric; v_collected numeric; v_so numeric;
begin
  if not is_member(p_org) then raise exception 'Accès refusé'; end if;

  select coalesce(sum(total),0), count(*) into v_sales, v_sales_count from sales
   where organization_id = p_org and status = 'confirmed' and (sale_date at time zone tz)::date between p_from and p_to;

  select coalesce(sum(total),0) into v_inv from invoices
   where organization_id = p_org and status = 'issued' and sale_id is null and issue_date between p_from and p_to;

  select coalesce(sum(ii.total),0) into v_service from invoice_items ii join invoices i on i.id = ii.invoice_id
   where i.organization_id = p_org and i.status = 'issued' and ii.item_type = 'service' and i.issue_date between p_from and p_to;

  select coalesce(sum(price),0) into v_so from service_orders
   where organization_id = p_org and status = 'completed' and invoice_id is null
     and (completed_at at time zone tz)::date between p_from and p_to;
  v_service := v_service + v_so;

  select coalesce(sum(amount),0) into v_exp from expenses where organization_id = p_org and expense_date between p_from and p_to;

  select coalesce(sum(si.quantity * si.unit_cost),0) into v_cogs from sale_items si join sales s on s.id = si.sale_id
   where s.organization_id = p_org and s.status = 'confirmed' and (s.sale_date at time zone tz)::date between p_from and p_to;
  select v_cogs + coalesce(sum(ii.quantity * ii.unit_cost),0) into v_cogs from invoice_items ii join invoices i on i.id = ii.invoice_id
   where i.organization_id = p_org and i.status = 'issued' and i.sale_id is null and i.issue_date between p_from and p_to;

  select coalesce(sum(cost),0) into v_scost from service_orders
   where organization_id = p_org and status = 'completed' and (completed_at at time zone tz)::date between p_from and p_to;

  select coalesce(sum(amount),0) into v_other_income from payments
   where organization_id = p_org and direction = 'in' and sale_id is null and invoice_id is null
     and (paid_at at time zone tz)::date between p_from and p_to;

  select coalesce(sum(amount),0) into v_collected from payments
   where organization_id = p_org and direction = 'in' and (paid_at at time zone tz)::date between p_from and p_to;

  select coalesce((select sum(total - amount_paid) from sales where organization_id = p_org and status = 'confirmed'),0)
       + coalesce((select sum(total - amount_paid) from invoices where organization_id = p_org and status = 'issued'),0)
    into v_outstanding;

  select count(*) into v_customers from customers where organization_id = p_org;
  select count(*) into v_low from products where organization_id = p_org and is_active and quantity <= min_stock and min_stock > 0;

  r := jsonb_build_object(
    'total_revenue', v_sales + v_inv + v_so + v_other_income,
    'sales_total', v_sales, 'sales_count', v_sales_count, 'invoice_total', v_inv,
    'service_revenue', v_service, 'expenses', v_exp, 'cogs', v_cogs, 'service_costs', v_scost,
    'other_income', v_other_income, 'collected', v_collected,
    'outstanding', v_outstanding, 'customers', v_customers, 'low_stock', v_low
  );
  r := r || jsonb_build_object('profit', (r->>'total_revenue')::numeric - v_cogs - v_exp - v_scost);

  r := r || jsonb_build_object('series', coalesce((
    select jsonb_agg(jsonb_build_object('date', d::date, 'revenue', coalesce(rv.amt,0), 'expenses', coalesce(ex.amt,0), 'collected', coalesce(pc.amt,0)) order by d)
    from generate_series(p_from, p_to, interval '1 day') d
    left join lateral (select sum(x.amt) amt from (
        select sum(total) amt from sales where organization_id = p_org and status='confirmed' and (sale_date at time zone tz)::date = d::date
        union all select sum(total) from invoices where organization_id = p_org and status='issued' and sale_id is null and issue_date = d::date) x) rv on true
    left join lateral (select sum(amount) amt from expenses where organization_id = p_org and expense_date = d::date) ex on true
    left join lateral (select sum(amount) amt from payments where organization_id = p_org and direction='in' and (paid_at at time zone tz)::date = d::date) pc on true
  ), '[]'::jsonb));

  r := r || jsonb_build_object('top_products', coalesce((
    select jsonb_agg(t) from (select si.description as name, sum(si.quantity) qty, sum(si.total) amount
      from sale_items si join sales s on s.id = si.sale_id
      where s.organization_id = p_org and s.status='confirmed' and (s.sale_date at time zone tz)::date between p_from and p_to
      group by si.description order by sum(si.total) desc limit 5) t), '[]'::jsonb));

  r := r || jsonb_build_object('expense_by_category', coalesce((
    select jsonb_agg(t) from (select coalesce(c.name,'Sans catégorie') as name, sum(e.amount) amount
      from expenses e left join categories c on c.id = e.category_id
      where e.organization_id = p_org and e.expense_date between p_from and p_to
      group by 1 order by 2 desc) t), '[]'::jsonb));
  return r;
end $$;

create or replace function customer_balances(p_org uuid) returns table(customer_id uuid, total_billed numeric, total_paid numeric, balance numeric)
language sql stable security definer set search_path = public as $$
  select c.id,
    coalesce(s.t,0) + coalesce(i.t,0), coalesce(s.p,0) + coalesce(i.p,0),
    coalesce(s.t,0) + coalesce(i.t,0) - coalesce(s.p,0) - coalesce(i.p,0)
  from customers c
  left join (select customer_id, sum(total) t, sum(amount_paid) p from sales where organization_id = p_org and status='confirmed' group by 1) s on s.customer_id = c.id
  left join (select customer_id, sum(total) t, sum(amount_paid) p from invoices where organization_id = p_org and status='issued' group by 1) i on i.customer_id = c.id
  where c.organization_id = p_org and is_member(p_org);
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table organizations enable row level security;
alter table profiles enable row level security;
alter table organization_members enable row level security;
alter table document_counters enable row level security;

drop policy if exists org_select on organizations;
create policy org_select on organizations for select using (is_member(id));
drop policy if exists org_update on organizations;
create policy org_update on organizations for update using (has_role(id, array['owner','admin']::app_role[]))
  with check (has_role(id, array['owner','admin']::app_role[]));

drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select using (
  id = auth.uid() or exists (select 1 from organization_members m1 join organization_members m2 on m1.organization_id = m2.organization_id
    where m1.user_id = auth.uid() and m2.user_id = profiles.id));
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists members_select on organization_members;
create policy members_select on organization_members for select using (is_member(organization_id));
-- (écriture des membres uniquement via RPC sécurisées)

-- Politiques génériques par table métier
do $$
declare t text;
begin
  foreach t in array array['categories','customers','suppliers','products','stock_movements','services','sales','sale_items',
    'quotes','quote_items','service_orders','invoices','invoice_items','purchase_orders','purchase_order_items','payments','expenses','notifications'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists tenant_select on %I', t);
    execute format('create policy tenant_select on %I for select using (is_member(organization_id))', t);
  end loop;
end $$;

-- Clients : caissier et plus
drop policy if exists w_insert on customers; drop policy if exists w_update on customers; drop policy if exists w_delete on customers;
create policy w_insert on customers for insert with check (has_role(organization_id, array['owner','admin','manager','cashier']::app_role[]));
create policy w_update on customers for update using (has_role(organization_id, array['owner','admin','manager','cashier']::app_role[]))
  with check (has_role(organization_id, array['owner','admin','manager','cashier']::app_role[]));
create policy w_delete on customers for delete using (has_role(organization_id, array['owner','admin','manager']::app_role[]));

-- Catalogue (catégories, fournisseurs, produits, services) : manager et plus
do $$
declare t text;
begin
  foreach t in array array['categories','suppliers','products','services'] loop
    execute format('drop policy if exists w_insert on %I', t);
    execute format('drop policy if exists w_update on %I', t);
    execute format('drop policy if exists w_delete on %I', t);
    execute format($p$create policy w_insert on %I for insert with check (has_role(organization_id, array['owner','admin','manager']::app_role[]))$p$, t);
    execute format($p$create policy w_update on %I for update using (has_role(organization_id, array['owner','admin','manager']::app_role[])) with check (has_role(organization_id, array['owner','admin','manager']::app_role[]))$p$, t);
    execute format($p$create policy w_delete on %I for delete using (has_role(organization_id, array['owner','admin','manager']::app_role[]))$p$, t);
  end loop;
end $$;
-- Les produits ne peuvent être créés qu'avec quantité 0 en direct (stock initial via RPC)
drop policy if exists w_insert on products;
create policy w_insert on products for insert with check (has_role(organization_id, array['owner','admin','manager']::app_role[]) and quantity = 0);

-- Dépenses : caissier peut créer, manager+ modifie/supprime
drop policy if exists w_insert on expenses; drop policy if exists w_update on expenses; drop policy if exists w_delete on expenses;
create policy w_insert on expenses for insert with check (has_role(organization_id, array['owner','admin','manager','cashier']::app_role[]));
create policy w_update on expenses for update using (has_role(organization_id, array['owner','admin','manager']::app_role[]))
  with check (has_role(organization_id, array['owner','admin','manager']::app_role[]));
create policy w_delete on expenses for delete using (has_role(organization_id, array['owner','admin','manager']::app_role[]));

-- Interventions : manager+/caissier modifient, l'employé assigné peut mettre à jour
drop policy if exists w_update on service_orders; drop policy if exists w_delete on service_orders;
create policy w_update on service_orders for update using (
  has_role(organization_id, array['owner','admin','manager','cashier']::app_role[]) or (assigned_to = auth.uid() and is_member(organization_id)))
  with check (has_role(organization_id, array['owner','admin','manager','cashier']::app_role[]) or (assigned_to = auth.uid() and is_member(organization_id)));
create policy w_delete on service_orders for delete using (has_role(organization_id, array['owner','admin','manager']::app_role[]) and invoice_id is null);

-- Notifications : lecture/màj par les membres
drop policy if exists w_update on notifications;
create policy w_update on notifications for update using (is_member(organization_id)) with check (is_member(organization_id));

-- Journal d'audit : lecture propriétaires/admins uniquement
alter table audit_logs enable row level security;
drop policy if exists audit_select on audit_logs;
create policy audit_select on audit_logs for select using (has_role(organization_id, array['owner','admin']::app_role[]));

-- NOTE : sales, sale_items, invoices, invoice_items, quotes, quote_items, payments,
-- stock_movements, purchase_orders(+items) n'ont AUCUNE politique d'écriture :
-- toute modification passe par les fonctions RPC transactionnelles ci-dessus.

grant execute on function create_organization, set_current_organization, add_member_by_email, update_member_role, remove_member,
  adjust_stock, create_product, create_sale, confirm_sale, cancel_sale, create_document, convert_quote_to_invoice, update_quote_status,
  cancel_invoice, invoice_service_order, create_service_order, record_payment, create_purchase_order, receive_purchase_order,
  cancel_purchase_order, dashboard_stats, customer_balances, is_member, has_role to authenticated;

-- Les fonctions internes ne sont pas appelables par les clients
revoke execute on function next_number(uuid,text,text) from public, anon, authenticated;
revoke execute on function audit_trigger() from public, anon, authenticated;
revoke execute on function low_stock_notify() from public, anon, authenticated;
revoke execute on function handle_new_user() from public, anon, authenticated;

-- Temps réel pour les notifications (cloche de l'en-tête)
do $$ begin
  alter publication supabase_realtime add table notifications;
exception when others then null; end $$;

-- ---------------------------------------------------------------------
-- Licences (une licence par entreprise, codes à usage unique)
-- ---------------------------------------------------------------------
create table if not exists organization_licenses (
  organization_id uuid primary key references organizations(id) on delete cascade,
  activated_at timestamptz not null default now(),
  duration_key text not null default '30_days' check (duration_key in ('14_days','30_days','1_year')),
  duration_days integer not null default 30 check (duration_days > 0),
  max_users integer not null default 5 check (max_users > 0),
  expires_at timestamptz not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table organization_licenses add column if not exists activated_at timestamptz not null default now();
alter table organization_licenses add column if not exists duration_key text not null default '30_days'
  check (duration_key in ('14_days','30_days','1_year'));
alter table organization_licenses add column if not exists is_active boolean not null default true;
alter table organization_licenses add column if not exists duration_days integer;
alter table organization_licenses add column if not exists max_users integer;
update organization_licenses set duration_days = case duration_key
  when '14_days' then 14 when '1_year' then 365 else 30 end where duration_days is null;
update organization_licenses set max_users = 2147483647 where max_users is null;
alter table organization_licenses alter column duration_days set default 30;
alter table organization_licenses alter column duration_days set not null;
alter table organization_licenses alter column max_users set default 5;
alter table organization_licenses alter column max_users set not null;
alter table organization_licenses drop constraint if exists organization_licenses_duration_days_check;
alter table organization_licenses add constraint organization_licenses_duration_days_check check (duration_days > 0);
alter table organization_licenses drop constraint if exists organization_licenses_max_users_check;
alter table organization_licenses add constraint organization_licenses_max_users_check check (max_users > 0);

create table if not exists license_codes (
  id uuid primary key default gen_random_uuid(),
  code_value text,
  code_hash text not null unique,
  duration_key text not null check (duration_key in ('14_days','30_days','1_year')),
  duration_days integer not null default 30 check (duration_days > 0),
  max_users integer not null default 5 check (max_users > 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  redeemed_by uuid references auth.users(id),
  redeemed_at timestamptz,
  organization_id uuid references organizations(id) on delete set null,
  expires_at timestamptz,
  check ((redeemed_at is null and redeemed_by is null and organization_id is null)
      or (redeemed_at is not null and redeemed_by is not null))
);
alter table license_codes add column if not exists code_value text;
alter table license_codes add column if not exists expires_at timestamptz;
alter table license_codes add column if not exists duration_days integer;
alter table license_codes add column if not exists max_users integer;
update license_codes set duration_days = case duration_key
  when '14_days' then 14 when '1_year' then 365 else 30 end where duration_days is null;
update license_codes set max_users = 2147483647 where max_users is null;
alter table license_codes alter column duration_days set default 30;
alter table license_codes alter column duration_days set not null;
alter table license_codes alter column max_users set default 5;
alter table license_codes alter column max_users set not null;
alter table license_codes drop constraint if exists license_codes_duration_days_check;
alter table license_codes add constraint license_codes_duration_days_check check (duration_days > 0);
alter table license_codes drop constraint if exists license_codes_max_users_check;
alter table license_codes add constraint license_codes_max_users_check check (max_users > 0);
create index if not exists idx_license_codes_created on license_codes(created_at desc);

alter table organization_licenses enable row level security;
alter table license_codes enable row level security;
drop policy if exists organization_licenses_select on organization_licenses;
create policy organization_licenses_select on organization_licenses
  for select using (is_member(organization_id));

revoke all on table organization_licenses, license_codes from anon, authenticated;
grant select on table organization_licenses to authenticated;

create or replace function has_active_license(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_licenses
    where organization_id = p_org and is_active and expires_at > now()
  );
$$;
revoke all on function has_active_license(uuid) from public, anon, authenticated;

drop function if exists create_license_code(text, text);
create or replace function create_license_code(p_code text, p_duration_days integer, p_max_users integer) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_duration_key text;
  v_id uuid;
begin
  if lower(coalesce(auth.jwt()->>'email', '')) <> 'lamiendonaldo179@gmail.com' then
    raise exception 'Accès réservé' using errcode = '42501';
  end if;
  if v_code !~ '^GESTIA-[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$' then
    raise exception 'Format de code invalide';
  end if;
  if p_duration_days is null or p_duration_days < 1 then
    raise exception 'Nombre de jours invalide';
  end if;
  if p_max_users is null or p_max_users < 1 then
    raise exception 'Nombre d''utilisateurs invalide';
  end if;
  v_duration_key := case p_duration_days when 14 then '14_days' when 365 then '1_year' else '30_days' end;
  insert into license_codes(code_value, code_hash, duration_key, duration_days, max_users, created_by)
  values (v_code, encode(digest(v_code, 'sha256'), 'hex'), v_duration_key, p_duration_days, p_max_users, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function redeem_license_code(p_code text, p_org uuid) returns timestamptz
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_license license_codes%rowtype;
  v_expires_at timestamptz;
  v_extension interval;
begin
  if auth.uid() is null then raise exception 'Non authentifié'; end if;
  perform assert_role(p_org, array['owner','admin']::app_role[]);
  perform 1 from organizations where id = p_org for update;
  if not found then raise exception 'Entreprise introuvable'; end if;

  select * into v_license
  from license_codes
  where code_hash = encode(digest(v_code, 'sha256'), 'hex')
    and redeemed_at is null
  for update;
  if not found then raise exception 'Code invalide ou déjà utilisé'; end if;

  v_extension := make_interval(days => v_license.duration_days);
  select greatest(expires_at, now()) into v_expires_at
  from organization_licenses
  where organization_id = p_org
  for update;
  v_expires_at := coalesce(v_expires_at, now()) + v_extension;

  insert into organization_licenses(organization_id, activated_at, duration_key, duration_days, max_users, expires_at, is_active)
  values (p_org, now(), v_license.duration_key, v_license.duration_days, v_license.max_users, v_expires_at, true)
  on conflict (organization_id) do update
    set activated_at = excluded.activated_at, duration_key = excluded.duration_key,
        duration_days = excluded.duration_days, max_users = excluded.max_users,
        expires_at = excluded.expires_at, is_active = true, updated_at = now();

  update license_codes
  set redeemed_by = auth.uid(), redeemed_at = now(), organization_id = p_org, expires_at = v_expires_at
  where id = v_license.id;
  return v_expires_at;
end $$;

drop function if exists admin_list_license_codes();
create or replace function admin_list_license_codes()
returns table (
  license_id uuid,
  code_value text,
  duration_days integer,
  max_users integer,
  created_at timestamptz,
  redeemed_at timestamptz,
  organization_name text,
  expires_at timestamptz
)
language plpgsql security definer set search_path = public as $$
begin
  if lower(coalesce(auth.jwt()->>'email', '')) <> 'lamiendonaldo179@gmail.com' then
    raise exception 'Accès réservé' using errcode = '42501';
  end if;
  return query
    select c.id, c.code_value, c.duration_days, c.max_users, c.created_at, c.redeemed_at, o.name, c.expires_at
    from license_codes c
    left join organizations o on o.id = c.organization_id
    order by c.created_at desc;
end $$;

revoke all on function create_license_code(text,integer,integer) from public, anon, authenticated;
revoke all on function redeem_license_code(text,uuid) from public, anon, authenticated;
revoke all on function admin_list_license_codes() from public, anon, authenticated;
grant execute on function create_license_code(text,integer,integer), redeem_license_code(text,uuid),
  admin_list_license_codes() to authenticated;

drop function if exists admin_list_organization_licenses();
create or replace function admin_list_organization_licenses()
returns table (
  organization_id uuid,
  organization_name text,
  organization_email text,
  organization_phone text,
  organization_city text,
  activated_at timestamptz,
  duration_days integer,
  max_users integer,
  expires_at timestamptz,
  is_active boolean
)
language plpgsql security definer set search_path = public as $$
begin
  if lower(coalesce(auth.jwt()->>'email', '')) <> 'lamiendonaldo179@gmail.com' then
    raise exception 'Accès réservé' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, o.email, o.phone, o.city, l.activated_at, l.duration_days,
      l.max_users, l.expires_at, coalesce(l.is_active, false)
    from organizations o
    left join organization_licenses l on l.organization_id = o.id
    order by o.name;
end $$;

drop function if exists admin_assign_organization_license(uuid, text);
create or replace function admin_assign_organization_license(p_org uuid, p_duration_days integer, p_max_users integer)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_existing_expiry timestamptz;
  v_existing_active boolean;
  v_extension interval;
  v_expires_at timestamptz;
  v_duration_key text;
begin
  if lower(coalesce(auth.jwt()->>'email', '')) <> 'lamiendonaldo179@gmail.com' then
    raise exception 'Accès réservé' using errcode = '42501';
  end if;
  if p_duration_days is null or p_duration_days < 1 then
    raise exception 'Nombre de jours invalide';
  end if;
  if p_max_users is null or p_max_users < 1 then
    raise exception 'Nombre d''utilisateurs invalide';
  end if;
  perform 1 from organizations where id = p_org for update;
  if not found then raise exception 'Entreprise introuvable'; end if;

  select expires_at, is_active into v_existing_expiry, v_existing_active
  from organization_licenses where organization_id = p_org for update;
  v_duration_key := case p_duration_days when 14 then '14_days' when 365 then '1_year' else '30_days' end;
  v_extension := make_interval(days => p_duration_days);
  v_expires_at := case
    when coalesce(v_existing_active, false) and v_existing_expiry > now()
      then v_existing_expiry + v_extension
    else now() + v_extension
  end;

  insert into organization_licenses(organization_id, activated_at, duration_key, duration_days, max_users, expires_at, is_active)
  values (p_org, now(), v_duration_key, p_duration_days, p_max_users, v_expires_at, true)
  on conflict (organization_id) do update
    set activated_at = excluded.activated_at, duration_key = excluded.duration_key,
        duration_days = excluded.duration_days, max_users = excluded.max_users,
        expires_at = excluded.expires_at, is_active = true, updated_at = now();
  return v_expires_at;
end $$;

create or replace function admin_set_organization_license_active(p_org uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_expires_at timestamptz;
begin
  if lower(coalesce(auth.jwt()->>'email', '')) <> 'lamiendonaldo179@gmail.com' then
    raise exception 'Accès réservé' using errcode = '42501';
  end if;
  if p_active is null then raise exception 'État de licence invalide'; end if;
  select expires_at into v_expires_at
  from organization_licenses where organization_id = p_org for update;
  if not found then raise exception 'Aucune licence pour cette entreprise'; end if;
  if p_active and v_expires_at <= now() then
    raise exception 'Cette licence a expiré. Attribuez une nouvelle durée.';
  end if;
  update organization_licenses set is_active = p_active, updated_at = now()
  where organization_id = p_org;
end $$;

create or replace function admin_delete_organization_license(p_org uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if lower(coalesce(auth.jwt()->>'email', '')) <> 'lamiendonaldo179@gmail.com' then
    raise exception 'Accès réservé' using errcode = '42501';
  end if;
  delete from organization_licenses where organization_id = p_org;
  if not found then raise exception 'Aucune licence pour cette entreprise'; end if;
end $$;

revoke all on function admin_list_organization_licenses() from public, anon, authenticated;
revoke all on function admin_assign_organization_license(uuid,integer,integer) from public, anon, authenticated;
revoke all on function admin_set_organization_license_active(uuid,boolean) from public, anon, authenticated;
revoke all on function admin_delete_organization_license(uuid) from public, anon, authenticated;
grant execute on function admin_list_organization_licenses(), admin_assign_organization_license(uuid,integer,integer),
  admin_set_organization_license_active(uuid,boolean), admin_delete_organization_license(uuid) to authenticated;

create or replace function enforce_active_license() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  if coalesce(current_setting('app.license_setup', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_table_name = 'organizations' then
    if tg_op = 'DELETE' then v_org := old.id; else v_org := new.id; end if;
  else
    if tg_op = 'DELETE' then v_org := old.organization_id; else v_org := new.organization_id; end if;
  end if;

  if not has_active_license(v_org) then
    raise exception 'Licence expirée ou absente : les données sont en lecture seule'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;

create or replace function enforce_license_user_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := new.organization_id;
  v_limit integer;
  v_member_count bigint;
begin
  if coalesce(current_setting('app.license_setup', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' and (not new.is_active or (old.is_active and old.organization_id = v_org)) then
    return new;
  end if;

  perform 1 from organizations where id = v_org for update;
  select max_users into v_limit
  from organization_licenses
  where organization_id = v_org and is_active and expires_at > now();
  if v_limit is null then
    raise exception 'Licence expirée ou absente : les données sont en lecture seule'
      using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    select count(*) into v_member_count from organization_members
    where organization_id = v_org and is_active and id <> old.id;
  else
    select count(*) into v_member_count from organization_members
    where organization_id = v_org and is_active;
  end if;
  if v_member_count >= v_limit then
    raise exception 'La licence limite cette entreprise à % utilisateur(s)', v_limit
      using errcode = '23514';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','organization_members','document_counters','categories','customers','suppliers','products',
    'stock_movements','services','sales','sale_items','quotes','quote_items','service_orders','invoices',
    'invoice_items','purchase_orders','purchase_order_items','payments','expenses'
  ] loop
    execute format('drop trigger if exists trg_active_license on %I', t);
    execute format(
      'create trigger trg_active_license before insert or update or delete on %I for each row execute function enforce_active_license()',
      t
    );
  end loop;
end $$;

drop trigger if exists trg_license_user_limit on organization_members;
create trigger trg_license_user_limit
  before insert or update of organization_id, is_active on organization_members
  for each row execute function enforce_license_user_limit();

revoke all on function enforce_active_license() from public, anon, authenticated;
revoke all on function enforce_license_user_limit() from public, anon, authenticated;
