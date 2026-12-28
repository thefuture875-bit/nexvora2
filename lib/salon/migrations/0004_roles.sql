-- Two roles above manager: the chairman, who has everything, and a partner,
-- who sees the money and nothing operational. Ahmed Youssef is the chairman.
alter table salon.users drop constraint if exists users_role_check;
alter table salon.users add constraint users_role_check
  check (role in ('platform', 'chairman', 'partner', 'owner', 'manager', 'barber', 'reception'));
