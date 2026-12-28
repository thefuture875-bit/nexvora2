-- The customer app: a public page per salon, a booking a client can look up
-- with a link and cancel without an account, and the few things a salon wants
-- on its own front door.
alter table salon.bookings add column if not exists public_token text;
create unique index if not exists salon_bookings_token on salon.bookings (public_token) where public_token is not null;

alter table salon.salons add column if not exists tagline text not null default '';
alter table salon.salons add column if not exists hero_image text not null default '';
alter table salon.salons add column if not exists about text not null default '';

-- Resolving a public page happens before any tenant is known, so the slug to id
-- lookup runs as a definer function that returns nothing but the public facts.
create or replace function salon.public_salon(p_slug text)
returns table (id uuid, slug text, name text, phone text, address text, tagline text, hero_image text, about text,
               open_time text, close_time text, tax_enabled boolean)
language sql security definer set search_path = salon, public as $$
  select s.id, s.slug, s.name, s.phone, s.address, s.tagline, s.hero_image, s.about,
         coalesce(b.open_time::text, '10:00'), coalesce(b.close_time::text, '23:00'), s.tax_enabled
  from salon.salons s
  left join lateral (select * from salon.branches br where br.salon_id = s.id order by br.is_default desc limit 1) b on true
  where s.slug = p_slug and s.subscription_state <> 'suspended'
  limit 1;
$$;
revoke all on function salon.public_salon(text) from public;
grant execute on function salon.public_salon(text) to salon_app;

-- A client's link has to find its booking before any tenant is known.
create or replace function salon.public_booking(p_token text)
returns table (id uuid, salon_id uuid, starts_at timestamptz, ends_at timestamptz, status text, client_name text,
               service_ar text, service_en text, price numeric)
language sql security definer set search_path = salon, public as $$
  select b.id, b.salon_id, b.starts_at, b.ends_at, b.status, c.name, s.name_ar, s.name_en, b.price
  from salon.bookings b
  join salon.clients c on c.id = b.client_id
  join salon.services s on s.id = b.service_id
  where b.public_token = p_token
  limit 1;
$$;
revoke all on function salon.public_booking(text) from public;
grant execute on function salon.public_booking(text) to salon_app;
