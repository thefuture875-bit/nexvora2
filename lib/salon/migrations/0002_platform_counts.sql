-- The platform lists salons and needs a couple of counts, but it must not be
-- able to read a salon's rows. These two definer functions return the numbers
-- and nothing else.
create or replace function salon.platform_tenant_staff(p_salon uuid)
returns integer language sql security definer set search_path = salon, public as $$
  select count(*)::int from salon.staff s where s.salon_id = p_salon;
$$;
revoke all on function salon.platform_tenant_staff(uuid) from public;
grant execute on function salon.platform_tenant_staff(uuid) to salon_app;

create or replace function salon.platform_tenant_services(p_salon uuid)
returns integer language sql security definer set search_path = salon, public as $$
  select count(*)::int from salon.services s where s.salon_id = p_salon and s.active;
$$;
revoke all on function salon.platform_tenant_services(uuid) from public;
grant execute on function salon.platform_tenant_services(uuid) to salon_app;
