-- GGTECH ERP · Fase 1 · Bedrijfsgegevens en activiteitenlog

-- ---------------------------------------------------------------------------
-- Activiteitenlog: wie heeft wat wanneer gewijzigd (alleen directeur leest)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,                       -- null = systeem / service role
  table_name text not null,
  record_id  text,
  action     text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data   jsonb,
  new_data   jsonb
);

create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_table_record_idx on public.audit_log (table_name, record_id);

-- Algemene trigger; hang hem aan elke tabel die gelogd moet worden:
--   create trigger <tabel>_audit after insert or update or delete on public.<tabel>
--     for each row execute function public.audit_trigger();
create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  -- Een update die niets verandert, niet loggen.
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;

  insert into public.audit_log (actor, table_name, record_id, action, old_data, new_data)
  values (
    auth.uid(),
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id'),
    tg_op,
    v_old,
    v_new
  );
  return coalesce(new, old);
end;
$$;

alter table public.audit_log enable row level security;

create policy "activiteitenlog lezen" on public.audit_log
  for select to authenticated
  using (public.has_perm('instellingen', 'B'));

-- Niemand mag het log via de API schrijven, wijzigen of wissen; alleen de trigger.
revoke insert, update, delete on public.audit_log from authenticated, anon;
revoke all on public.audit_log from anon;

create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function public.audit_trigger();

create trigger role_permissions_audit
  after insert or update or delete on public.role_permissions
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------------
-- Bedrijfsgegevens (precies één rij) — gebruikt op offertes, facturen, loonstroken
-- ---------------------------------------------------------------------------
create table public.company_settings (
  id                   boolean primary key default true check (id),
  company_name         text not null default 'German Gio Technical',
  short_name           text not null default 'GGTECH',
  slogan               text not null default 'Meten is weten',
  address              text not null default 'Vredeslust 2 no. 33, Wanica',
  phone                text not null default '',
  email                text not null default '',
  website              text not null default '',
  kkf_number           text not null default '',
  fin_number           text not null default '',
  vat_percentage       numeric(5, 2) not null default 10 check (vat_percentage between 0 and 100),
  bank_name            text not null default '',
  bank_account         text not null default '',
  logo_path            text,
  closing_text         text not null default '',
  payment_terms        text not null default '',
  quote_validity_days  integer not null default 30 check (quote_validity_days between 1 and 365),
  footer_text          text not null default 'German Gio Technical — afgekort GGTECH | est. 2009',
  updated_at           timestamptz not null default now()
);

insert into public.company_settings (id) values (true);

create trigger company_settings_updated_at
  before update on public.company_settings
  for each row execute function public.set_updated_at();

create trigger company_settings_audit
  after insert or update or delete on public.company_settings
  for each row execute function public.audit_trigger();

alter table public.company_settings enable row level security;

create policy "bedrijfsgegevens lezen" on public.company_settings
  for select to authenticated
  using (public.current_app_role() is not null);

create policy "bedrijfsgegevens wijzigen" on public.company_settings
  for update to authenticated
  using (public.has_perm('instellingen', 'B'))
  with check (public.has_perm('instellingen', 'B'));

revoke all on public.company_settings from anon;
revoke insert, delete on public.company_settings from authenticated;

-- ---------------------------------------------------------------------------
-- Opslaggebruik voor de beheermodule (alleen directeur)
-- ---------------------------------------------------------------------------
create or replace function public.storage_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_perm('instellingen', 'B') then
    raise exception 'Geen toegang';
  end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'users_total',    (select count(*) from public.profiles),
    'users_active',   (select count(*) from public.profiles where active)
  );
end;
$$;

revoke execute on function public.storage_usage() from anon, public;
grant execute on function public.storage_usage() to authenticated;
