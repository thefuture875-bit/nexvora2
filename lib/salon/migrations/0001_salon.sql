-- Salon management, phase one. Every tenant-owned table carries salon_id and is
-- policed by row level security, so a missing WHERE clause cannot leak a row
-- from one salon into another: the database refuses to show it.
create extension if not exists pgcrypto;
create schema if not exists salon;

-- The role the application switches into for every tenant query. It owns
-- nothing and bypasses nothing, so the policies below apply to it in full.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'salon_app') then
    create role salon_app nologin;
  end if;
  execute format('grant salon_app to %I', current_user);
end $$;

grant usage on schema salon to salon_app;

-- ---------------------------------------------------------------------------
-- Tenants
-- ---------------------------------------------------------------------------
create table if not exists salon.salons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  address text not null default '',
  phone text not null default '',
  currency text not null default 'EGP',
  tax_enabled boolean not null default false,
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0),
  printer_name text not null default '',
  paper_size text not null default '80mm',
  discount_limit_percent numeric(5,2) not null default 10 check (discount_limit_percent >= 0),
  subscription_state text not null default 'trial'
    check (subscription_state in ('trial', 'active', 'grace', 'suspended')),
  subscription_price numeric(10,2) not null default 1500,
  subscription_renews_on date,
  created_at timestamptz not null default now()
);

create table if not exists salon.branches (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  code text not null,
  name text not null,
  address text not null default '',
  phone text not null default '',
  open_time time not null default '10:00',
  close_time time not null default '23:00',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (salon_id, code)
);

create table if not exists salon.users (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid references salon.salons(id) on delete cascade,
  username text not null unique,
  password_hash text not null,
  display_name text not null,
  role text not null check (role in ('platform', 'owner', 'manager', 'barber', 'reception')),
  staff_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table if not exists salon.services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  name_ar text not null,
  name_en text not null,
  category text not null default 'حلاقة',
  price numeric(10,2) not null check (price >= 0),
  duration_min integer not null default 30 check (duration_min > 0),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists salon.products (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  name_ar text not null,
  name_en text not null,
  price numeric(10,2) not null check (price >= 0),
  cost numeric(10,2) not null default 0,
  qty integer not null default 0 check (qty >= 0),
  low_threshold integer not null default 3 check (low_threshold >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists salon.staff (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  name text not null,
  phone text not null default '',
  weekly_days smallint[] not null default '{0,1,2,3,4}',
  start_time time not null default '10:00',
  end_time time not null default '22:00',
  active boolean not null default true,
  color text not null default '#0f766e',
  created_at timestamptz not null default now()
);

create table if not exists salon.staff_services (
  salon_id uuid not null references salon.salons(id) on delete cascade,
  staff_id uuid not null references salon.staff(id) on delete cascade,
  service_id uuid not null references salon.services(id) on delete cascade,
  primary key (staff_id, service_id)
);

create table if not exists salon.staff_leave (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  staff_id uuid not null references salon.staff(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

-- ---------------------------------------------------------------------------
-- Clients, bookings, money
-- ---------------------------------------------------------------------------
create table if not exists salon.clients (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  name text not null,
  phone text not null,
  birth_date date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (salon_id, phone)
);

create table if not exists salon.bookings (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  branch_id uuid not null references salon.branches(id) on delete cascade,
  client_id uuid not null references salon.clients(id) on delete cascade,
  staff_id uuid not null references salon.staff(id) on delete cascade,
  service_id uuid not null references salon.services(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'checked_in', 'in_service', 'done', 'no_show', 'canceled', 'canceled_after_start', 'walk_in')),
  source text not null default 'reception' check (source in ('reception', 'phone', 'walk_in', 'owner')),
  price numeric(10,2) not null default 0,
  notes text not null default '',
  cancel_reason text not null default '',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists salon.counters (
  salon_id uuid not null references salon.salons(id) on delete cascade,
  name text not null,
  value integer not null default 0,
  primary key (salon_id, name)
);

create table if not exists salon.invoices (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  branch_id uuid not null references salon.branches(id) on delete cascade,
  number integer not null,
  client_id uuid references salon.clients(id) on delete set null,
  client_name text not null default '',
  staff_id uuid references salon.staff(id) on delete set null,
  booking_id uuid references salon.bookings(id) on delete set null,
  subtotal numeric(10,2) not null default 0,
  discount_type text not null default 'none' check (discount_type in ('none', 'percent', 'amount')),
  discount_value numeric(10,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  payment_method text not null default 'cash' check (payment_method in ('cash', 'card', 'wallet')),
  status text not null default 'paid' check (status in ('paid', 'refunded', 'partially_refunded', 'void')),
  cashier_id uuid,
  approved_by uuid,
  client_uuid text,
  offline boolean not null default false,
  created_at timestamptz not null default now(),
  unique (salon_id, number)
);

create table if not exists salon.invoice_items (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  invoice_id uuid not null references salon.invoices(id) on delete cascade,
  kind text not null check (kind in ('service', 'product')),
  ref_id uuid,
  name_ar text not null,
  name_en text not null,
  unit_price numeric(10,2) not null default 0,
  qty integer not null default 1 check (qty > 0),
  line_total numeric(10,2) not null default 0,
  staff_id uuid references salon.staff(id) on delete set null
);

create table if not exists salon.refunds (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  invoice_id uuid not null references salon.invoices(id) on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'card', 'wallet')),
  reference text not null default '',
  reason text not null default '',
  user_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists salon.shifts (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  branch_id uuid not null references salon.branches(id) on delete cascade,
  user_id uuid not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_float numeric(10,2) not null default 0,
  counted_cash numeric(10,2),
  expected_cash numeric(10,2),
  difference numeric(10,2),
  note text not null default '',
  status text not null default 'open' check (status in ('open', 'closed', 'closed_mismatch'))
);

create index if not exists salon_bookings_day on salon.bookings (salon_id, starts_at);
create index if not exists salon_invoices_day on salon.invoices (salon_id, created_at);
create index if not exists salon_clients_phone on salon.clients (salon_id, phone);
create index if not exists salon_items_invoice on salon.invoice_items (invoice_id);
create index if not exists salon_shifts_open on salon.shifts (salon_id, status);

-- ---------------------------------------------------------------------------
-- Row level security: the tenancy boundary is enforced here, not in each screen
-- ---------------------------------------------------------------------------
alter table salon.salons enable row level security;

create policy salons_tenant_read on salon.salons for select using (
  current_setting('salon.platform', true) = 'on'
  or id = nullif(current_setting('salon.current', true), '')::uuid
);
create policy salons_tenant_update on salon.salons for update using (
  current_setting('salon.platform', true) = 'on'
  or id = nullif(current_setting('salon.current', true), '')::uuid
) with check (
  current_setting('salon.platform', true) = 'on'
  or id = nullif(current_setting('salon.current', true), '')::uuid
);
create policy salons_platform_insert on salon.salons for insert with check (
  current_setting('salon.platform', true) = 'on'
);

do $$
declare
  t text;
  expr text := $x$salon_id = nullif(current_setting('salon.current', true), '')::uuid$x$;
begin
  foreach t in array array['branches', 'users', 'services', 'products', 'staff', 'staff_services', 'staff_leave',
                           'clients', 'bookings', 'counters', 'invoices', 'invoice_items', 'refunds', 'shifts'] loop
    execute format('alter table salon.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on salon.%I', t);
    execute format('create policy tenant_isolation on salon.%I using (%s) with check (%s)', t, expr, expr);
    execute format('grant select, insert, update, delete on salon.%I to salon_app', t);
  end loop;
end $$;

grant select, insert, update, delete on salon.salons to salon_app;

-- Sign-in needs the user row before a salon is known, so it runs through this
-- one narrow definer function instead of a policy that would open the table.
create or replace function salon.login_lookup(p_username text)
returns table (id uuid, salon_id uuid, username text, password_hash text, role text, display_name text, active boolean, staff_id uuid)
language sql security definer set search_path = salon, public as $$
  select u.id, u.salon_id, u.username, u.password_hash, u.role, u.display_name, u.active, u.staff_id
  from salon.users u
  where lower(u.username) = lower(p_username)
  limit 1;
$$;
revoke all on function salon.login_lookup(text) from public;
grant execute on function salon.login_lookup(text) to salon_app;

-- The platform (NEXVORA) lists and creates salons; it still cannot read a
-- salon's clients, money or staff, because those tables only honour salon.current.
create or replace function salon.platform_tenant_count(p_salon uuid)
returns integer language sql security definer set search_path = salon, public as $$
  select count(*)::int from salon.clients c where c.salon_id = p_salon;
$$;
revoke all on function salon.platform_tenant_count(uuid) from public;
grant execute on function salon.platform_tenant_count(uuid) to salon_app;

create or replace function salon.login_lookup_by_id(p_id uuid)
returns table (id uuid, salon_id uuid, username text, role text, display_name text, staff_id uuid, active boolean)
language sql security definer set search_path = salon, public as $$
  select u.id, u.salon_id, u.username, u.role, u.display_name, u.staff_id, u.active
  from salon.users u where u.id = p_id limit 1;
$$;
revoke all on function salon.login_lookup_by_id(uuid) from public;
grant execute on function salon.login_lookup_by_id(uuid) to salon_app;
