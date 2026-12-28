-- A package books as one block, and every booking leaves a message the client
-- can keep. Two changes, both additive.
alter table salon.bookings add column if not exists group_id uuid;
create index if not exists salon_bookings_group on salon.bookings (group_id) where group_id is not null;

create table if not exists salon.messages (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references salon.salons(id) on delete cascade,
  booking_id uuid references salon.bookings(id) on delete set null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'sms', 'page')),
  to_phone text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  provider text not null default 'none',
  error text not null default '',
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists salon_messages_recent on salon.messages (salon_id, created_at desc);

-- A client's link shows every line of a bundled booking, not just the first one.
create or replace function salon.public_booking_lines(p_token text)
returns table (id uuid, salon_id uuid, starts_at timestamptz, ends_at timestamptz, status text,
               service_ar text, service_en text, price numeric, group_id uuid)
language sql security definer set search_path = salon, public as $$
  with anchor as (select b.id, b.salon_id, b.group_id from salon.bookings b where b.public_token = p_token limit 1)
  select b.id, b.salon_id, b.starts_at, b.ends_at, b.status, s.name_ar, s.name_en, b.price, b.group_id
  from salon.bookings b
  join anchor a on a.salon_id = b.salon_id and (b.id = a.id or (a.group_id is not null and b.group_id = a.group_id))
  join salon.services s on s.id = b.service_id
  order by b.starts_at;
$$;
revoke all on function salon.public_booking_lines(text) from public;
grant execute on function salon.public_booking_lines(text) to salon_app;

-- Cancelling a bundle cancels every line in it, so a package never leaves a
-- stray jacuzzi booked after the client cancelled.
create or replace function salon.public_cancel_group(p_token text, p_reason text)
returns integer language plpgsql security definer set search_path = salon, public as $$
declare n integer;
begin
  with anchor as (select b.id, b.salon_id, b.group_id from salon.bookings b where b.public_token = p_token limit 1)
  update salon.bookings b set status = 'canceled', cancel_reason = p_reason, updated_at = now()
    from anchor a
   where b.salon_id = a.salon_id
     and b.status = 'confirmed'
     and b.starts_at > now()
     and (b.id = a.id or (a.group_id is not null and b.group_id = a.group_id));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function salon.public_cancel_group(text, text) from public;
grant execute on function salon.public_cancel_group(text, text) to salon_app;

alter table salon.messages enable row level security;
drop policy if exists tenant_isolation on salon.messages;
create policy tenant_isolation on salon.messages
  using (salon_id = nullif(current_setting('salon.current', true), '')::uuid)
  with check (salon_id = nullif(current_setting('salon.current', true), '')::uuid);
grant select, insert, update, delete on salon.messages to salon_app;
