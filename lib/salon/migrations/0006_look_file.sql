-- The look file: what a client had, what they liked, and the photos that prove
-- it. The app is where it gets used, the desk is where it gets filled.
create table if not exists salon.client_looks (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  client_id uuid not null references salon.clients(id) on delete cascade,
  title text not null default '',
  notes text not null default '',
  photo_url text not null default '',
  service_id uuid references salon.services(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now()
);

-- Loyalty is designed now and built later: a balance on the client and a ledger
-- that explains every point of it.
alter table salon.clients add column if not exists loyalty_points integer not null default 0;
create table if not exists salon.loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  client_id uuid not null references salon.clients(id) on delete cascade,
  points integer not null,
  reason text not null default '',
  invoice_id uuid references salon.invoices(id) on delete set null,
  created_at timestamptz not null default now()
);

-- What a client won, and when: the wheels need a record even before they exist.
create table if not exists salon.client_wins (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  client_id uuid not null references salon.clients(id) on delete cascade,
  prize text not null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists salon_looks_client on salon.client_looks (salon_id, client_id);

do $$
declare
  t text;
  expr text := $x$salon_id = nullif(current_setting('salon.current', true), '')::uuid$x$;
begin
  foreach t in array array['client_looks', 'loyalty_ledger', 'client_wins'] loop
    execute format('alter table salon.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on salon.%I', t);
    execute format('create policy tenant_isolation on salon.%I using (%s) with check (%s)', t, expr, expr);
    execute format('grant select, insert, update, delete on salon.%I to salon_app', t);
  end loop;
end $$;
