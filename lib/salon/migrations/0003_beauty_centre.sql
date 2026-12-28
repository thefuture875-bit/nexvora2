-- The beauty centre: a booking no longer holds a barber, it holds a set of
-- resources that must all be free at once - a chair, a therapist, a room, the
-- sauna, the jacuzzi, the VIP room - and a package is several of those sold as
-- one price. The cafe is its own catalogue with its own revenue category.
create table if not exists salon.resources (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  branch_id uuid not null references salon.branches(id) on delete cascade,
  kind text not null check (kind in ('chair', 'room', 'sauna', 'jacuzzi', 'vip', 'therapist', 'station')),
  name text not null,
  staff_id uuid references salon.staff(id) on delete set null,
  active boolean not null default true,
  color text not null default '#0f766e',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (salon_id, kind, name)
);

create table if not exists salon.service_resources (
  salon_id uuid not null references salon.salons(id) on delete cascade,
  service_id uuid not null references salon.services(id) on delete cascade,
  kind text not null check (kind in ('chair', 'room', 'sauna', 'jacuzzi', 'vip', 'therapist', 'station')),
  primary key (service_id, kind)
);

create table if not exists salon.booking_resources (
  salon_id uuid not null references salon.salons(id) on delete cascade,
  booking_id uuid not null references salon.bookings(id) on delete cascade,
  resource_id uuid not null references salon.resources(id) on delete cascade,
  primary key (booking_id, resource_id)
);

create table if not exists salon.packages (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  name_ar text not null,
  name_en text not null,
  price numeric(10,2) not null check (price >= 0),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists salon.package_items (
  salon_id uuid not null references salon.salons(id) on delete cascade,
  package_id uuid not null references salon.packages(id) on delete cascade,
  service_id uuid not null references salon.services(id) on delete cascade,
  qty integer not null default 1 check (qty > 0),
  primary key (package_id, service_id)
);

alter table salon.products add column if not exists category text not null default 'retail';
alter table salon.invoice_items add column if not exists revenue_category text not null default 'service';
alter table salon.bookings add column if not exists package_id uuid references salon.packages(id) on delete set null;

create index if not exists salon_resources_kind on salon.resources (salon_id, kind, active);
create index if not exists salon_booking_resources on salon.booking_resources (salon_id, booking_id);

do $$
declare
  t text;
  expr text := $x$salon_id = nullif(current_setting('salon.current', true), '')::uuid$x$;
begin
  foreach t in array array['resources', 'service_resources', 'booking_resources', 'packages', 'package_items'] loop
    execute format('alter table salon.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on salon.%I', t);
    execute format('create policy tenant_isolation on salon.%I using (%s) with check (%s)', t, expr, expr);
    execute format('grant select, insert, update, delete on salon.%I to salon_app', t);
  end loop;
end $$;
