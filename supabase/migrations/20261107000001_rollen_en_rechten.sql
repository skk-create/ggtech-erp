-- GGTECH ERP · Fase 1 · Rollen, profielen en rechten
-- Elke gebruiker heeft precies één functie. De database (RLS) bepaalt wat iemand ziet,
-- nooit het scherm. Deze migratie is de basis waar alle latere tabellen op leunen.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('directeur', 'finance', 'admin', 'voorman', 'tekenaar');

-- Z = alleen zien, B = bekijken en bewerken. Geen rij = geen toegang.
create type public.perm_level as enum ('Z', 'B');

-- ---------------------------------------------------------------------------
-- Hulpfunctie: updated_at bijhouden
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profielen (1-op-1 met auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text not null,
  full_name           text not null default '',
  role                public.app_role,              -- null = nog geen functie, ziet niets
  active              boolean not null default true, -- false = geblokkeerd door directeur
  password_changed_at timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Rechtentabel: functie × module
-- ---------------------------------------------------------------------------
create table public.role_permissions (
  role   public.app_role not null,
  module text not null check (module in (
    'dashboard', 'projecten', 'planning', 'personeel', 'presentie', 'materialen',
    'gereedschap', 'wagenpark', 'offertes', 'facturen', 'financien', 'dagrapporten',
    'documenten', 'rapportages', 'instellingen'
  )),
  level  public.perm_level not null,
  primary key (role, module)
);

-- Rechtentabel volgens de systeemspecificatie (versie 6 nov 2026).
insert into public.role_permissions (role, module, level)
select 'directeur', m, 'B'
from unnest(array[
  'dashboard', 'projecten', 'planning', 'personeel', 'presentie', 'materialen',
  'gereedschap', 'wagenpark', 'offertes', 'facturen', 'financien', 'dagrapporten',
  'documenten', 'rapportages', 'instellingen'
]) as m;

insert into public.role_permissions (role, module, level) values
  -- Finance: ziet alles (behalve instellingen), beheert geld en documenten
  ('finance', 'dashboard',    'B'),
  ('finance', 'projecten',    'Z'),
  ('finance', 'planning',     'Z'),
  ('finance', 'personeel',    'Z'),
  ('finance', 'presentie',    'B'),
  ('finance', 'materialen',   'Z'),
  ('finance', 'gereedschap',  'Z'),
  ('finance', 'wagenpark',    'Z'),
  ('finance', 'offertes',     'B'),
  ('finance', 'facturen',     'B'),
  ('finance', 'financien',    'B'),
  ('finance', 'dagrapporten', 'Z'),
  ('finance', 'documenten',   'B'),
  ('finance', 'rapportages',  'Z'),
  -- Admin
  ('admin', 'dashboard',    'B'),
  ('admin', 'projecten',    'B'),
  ('admin', 'planning',     'B'),
  ('admin', 'personeel',    'B'),
  ('admin', 'presentie',    'B'),
  ('admin', 'materialen',   'B'),
  ('admin', 'gereedschap',  'B'),
  ('admin', 'wagenpark',    'B'),
  ('admin', 'offertes',     'B'),
  ('admin', 'dagrapporten', 'B'),
  ('admin', 'rapportages',  'B'),
  -- Voorman (materialen alleen zien: uitgeven/bestellen is directeur, admin, tekenaar)
  ('voorman', 'dashboard',    'B'),
  ('voorman', 'projecten',    'B'),
  ('voorman', 'planning',     'B'),
  ('voorman', 'personeel',    'B'),
  ('voorman', 'presentie',    'B'),
  ('voorman', 'materialen',   'Z'),
  ('voorman', 'gereedschap',  'B'),
  ('voorman', 'wagenpark',    'B'),
  ('voorman', 'dagrapporten', 'B'),
  ('voorman', 'rapportages',  'B'),
  -- Tekenaar (documenten: alleen technische tekeningen, afgedwongen in fase 3)
  ('tekenaar', 'dashboard',  'B'),
  ('tekenaar', 'projecten',  'B'),
  ('tekenaar', 'planning',   'B'),
  ('tekenaar', 'materialen', 'B'),
  ('tekenaar', 'documenten', 'B');

-- ---------------------------------------------------------------------------
-- Hulpfuncties voor RLS. SECURITY DEFINER zodat ze profiles kunnen lezen
-- zonder dat RLS op profiles in een kringetje loopt.
-- ---------------------------------------------------------------------------

-- Functie van de ingelogde gebruiker; null als niet ingelogd, geblokkeerd of zonder functie.
create or replace function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.active
$$;

-- Heeft de ingelogde gebruiker minimaal dit niveau op deze module?
create or replace function public.has_perm(p_module text, p_level public.perm_level default 'Z')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.role_permissions rp
    where rp.role = public.current_app_role()
      and rp.module = p_module
      and (rp.level = 'B' or p_level = 'Z')
  )
$$;

create or replace function public.is_directeur()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'directeur', false)
$$;

-- Mag lonen, bank, rekeningnummer en ID-nummer zien.
create or replace function public.sees_pay()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('directeur', 'finance'), false)
$$;

-- Moet de gebruiker eerst een nieuw wachtwoord kiezen? (ouder dan 6 maanden)
create or replace function public.password_expired()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.password_changed_at < now() - interval '6 months'
     from public.profiles p where p.id = auth.uid()),
    false)
$$;

-- Alles wat de app na het inloggen nodig heeft, in één aanroep.
create or replace function public.my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id',          p.id,
    'email',            p.email,
    'full_name',        p.full_name,
    'role',             p.role,
    'active',           p.active,
    'password_expired', p.password_changed_at < now() - interval '6 months',
    'sees_pay',         p.active and p.role in ('directeur', 'finance'),
    'permissions',      coalesce((
      select jsonb_object_agg(rp.module, rp.level)
      from public.role_permissions rp
      where p.active and rp.role = p.role
    ), '{}'::jsonb)
  )
  from public.profiles p
  where p.id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Nieuwe gebruiker → profiel. De functie komt uit app_metadata, die alleen de
-- server (service role / edge function van de directeur) kan zetten.
-- Wat iemand zelf in user_metadata zet, telt nooit als functie.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  begin
    v_role := (new.raw_app_meta_data ->> 'role')::public.app_role;
  exception when invalid_text_representation then
    v_role := null;
  end;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    v_role
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Wachtwoord gewijzigd in Supabase Auth → teller voor de 6-maandenregel opnieuw.
-- Dit gebeurt in de database zelf, zodat niemand de regel kan omzeilen.
create or replace function public.handle_password_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.profiles
       set password_changed_at = now()
     where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_password_changed
  after update of encrypted_password on auth.users
  for each row execute function public.handle_password_change();

-- ---------------------------------------------------------------------------
-- Bescherming van profielen
--  * Alleen de directeur wijzigt functie, actief en e-mail.
--  * Gewone gebruikers mogen alleen hun eigen naam aanpassen.
--  * password_changed_at wordt alleen door de trigger hierboven gezet.
--  * Er blijft altijd minstens één actieve directeur.
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- De interne trigger (wachtwoord) en de service role mogen alles.
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.password_changed_at is distinct from old.password_changed_at then
    raise exception 'password_changed_at kan niet handmatig worden gewijzigd';
  end if;

  if not public.is_directeur() then
    if new.id <> auth.uid() then
      raise exception 'Alleen de directeur kan andere gebruikers wijzigen';
    end if;
    if new.role is distinct from old.role
       or new.active is distinct from old.active
       or new.email is distinct from old.email then
      raise exception 'Alleen de directeur kan functie, status of e-mail wijzigen';
    end if;
  end if;

  if old.role = 'directeur' and old.active
     and (new.role is distinct from 'directeur' or not new.active)
     and not exists (
       select 1 from public.profiles p
       where p.role = 'directeur' and p.active and p.id <> old.id
     ) then
    raise exception 'Er moet minstens één actieve directeur blijven';
  end if;

  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.role_permissions enable row level security;

-- Iedereen die actief is ziet de lijst met collega's (naam en functie zijn nodig
-- in keuzelijsten, zoals projectleider). Wie geblokkeerd is, ziet alleen zichzelf.
create policy "profielen lezen" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.current_app_role() is not null);

create policy "profielen wijzigen" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_directeur())
  with check (id = auth.uid() or public.is_directeur());

-- Geen insert/delete-policy: profielen ontstaan via de trigger en verdwijnen
-- als het account wordt verwijderd (edge function van de directeur).

create policy "rechten lezen" on public.role_permissions
  for select to authenticated
  using (true);

-- De directeur past de rechtentabel aan in Instellingen. Zijn eigen rechten zijn vast.
create policy "rechten beheren" on public.role_permissions
  for all to authenticated
  using (public.has_perm('instellingen', 'B') and role <> 'directeur')
  with check (public.has_perm('instellingen', 'B') and role <> 'directeur');

-- Anonieme bezoekers krijgen niets.
revoke all on public.profiles, public.role_permissions from anon;
revoke execute on function public.my_access(), public.has_perm(text, public.perm_level),
  public.current_app_role(), public.is_directeur(), public.sees_pay(),
  public.password_expired() from anon, public;
grant execute on function public.my_access(), public.has_perm(text, public.perm_level),
  public.current_app_role(), public.is_directeur(), public.sees_pay(),
  public.password_expired() to authenticated;
