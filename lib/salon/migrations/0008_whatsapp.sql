-- WhatsApp Business Cloud API, per salon: each tenant connects its own number
-- and its own credentials, and the outbox keeps the provider's own state.
create table if not exists salon.whatsapp_accounts (
  salon_id uuid primary key references salon.salons(id) on delete cascade,
  waba_id text not null default '',
  phone_number_id text not null default '',
  display_phone text not null default '',
  token_encrypted text not null default '',
  template_name text not null default 'booking_confirmation',
  template_lang text not null default 'ar',
  connected_at timestamptz,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table salon.messages add column if not exists template_name text not null default '';
alter table salon.messages add column if not exists template_lang text not null default '';
alter table salon.messages add column if not exists template_params jsonb not null default '[]'::jsonb;
alter table salon.messages add column if not exists attempts integer not null default 0;
alter table salon.messages add column if not exists next_attempt_at timestamptz;
alter table salon.messages add column if not exists provider_message_id text not null default '';
alter table salon.messages add column if not exists status_updated_at timestamptz;

alter table salon.messages drop constraint if exists messages_status_check;
alter table salon.messages add constraint messages_status_check
  check (status in ('queued', 'sent', 'delivered', 'read', 'failed'));

create index if not exists salon_messages_pending on salon.messages (salon_id, status, next_attempt_at);
create index if not exists salon_messages_provider_id on salon.messages (provider_message_id) where provider_message_id <> '';

alter table salon.whatsapp_accounts enable row level security;
drop policy if exists tenant_isolation on salon.whatsapp_accounts;
create policy tenant_isolation on salon.whatsapp_accounts
  using (salon_id = nullif(current_setting('salon.current', true), '')::uuid)
  with check (salon_id = nullif(current_setting('salon.current', true), '')::uuid);
grant select, insert, update, delete on salon.whatsapp_accounts to salon_app;

-- A delivery receipt arrives with no tenant in hand, so it resolves through a
-- definer function that matches the provider's own message id.
create or replace function salon.apply_whatsapp_status(p_provider_id text, p_status text, p_error text)
returns integer language plpgsql security definer set search_path = salon, public as $$
declare n integer;
begin
  if p_provider_id is null or p_provider_id = '' then return 0; end if;
  if p_status not in ('sent', 'delivered', 'read', 'failed') then return 0; end if;
  update salon.messages
     set status = p_status,
         error = case when p_status = 'failed' then coalesce(nullif(p_error, ''), error) else error end,
         status_updated_at = now()
   where provider_message_id = p_provider_id
     and (status not in ('failed') or p_status = 'failed');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function salon.apply_whatsapp_status(text, text, text) from public;
grant execute on function salon.apply_whatsapp_status(text, text, text) to salon_app;
