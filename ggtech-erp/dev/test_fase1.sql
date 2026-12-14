-- Tests voor fase 1. Draai na de shim en de migraties. Stopt bij de eerste fout.
\set ON_ERROR_STOP on
\pset footer off

-- Gebruikers aanmaken zoals de edge function dat doet (functie in app_metadata)
insert into auth.users (id, email, encrypted_password, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'directeur@ggtech.test', 'x', '{"full_name":"Directeur"}', '{"role":"directeur"}'),
  ('00000000-0000-0000-0000-000000000002', 'finance@ggtech.test',   'x', '{"full_name":"Finance"}',   '{"role":"finance"}'),
  ('00000000-0000-0000-0000-000000000003', 'admin@ggtech.test',     'x', '{"full_name":"Admin"}',     '{"role":"admin"}'),
  ('00000000-0000-0000-0000-000000000004', 'voorman@ggtech.test',   'x', '{"full_name":"Voorman"}',   '{"role":"voorman"}'),
  ('00000000-0000-0000-0000-000000000005', 'tekenaar@ggtech.test',  'x', '{"full_name":"Tekenaar"}',  '{"role":"tekenaar"}'),
  -- Iemand die zichzelf directeur probeert te maken via user_metadata
  ('00000000-0000-0000-0000-000000000006', 'hacker@ggtech.test',    'x', '{"full_name":"X","role":"directeur"}', '{}'),
  -- Ongeldige functie in app_metadata
  ('00000000-0000-0000-0000-000000000007', 'fout@ggtech.test',      'x', '{}', '{"role":"baas"}');

create temp table results (nr int, test text, ok boolean, detail text);
grant all on results to authenticated, anon;

-- Helper om als een gebruiker te handelen
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

-- 1. Functie alleen uit app_metadata
insert into results select 1, 'Zelf-aangemelde gebruiker krijgt geen functie',
  (select role is null from public.profiles where email = 'hacker@ggtech.test'), '';
insert into results select 2, 'Ongeldige functie wordt geen functie',
  (select role is null from public.profiles where email = 'fout@ggtech.test'), '';
insert into results select 3, 'Directeur krijgt functie directeur',
  (select role = 'directeur' from public.profiles where email = 'directeur@ggtech.test'), '';

-- 4. Rechten volgens de matrix
select pg_temp.as_user('00000000-0000-0000-0000-000000000004'); -- voorman
insert into results select 4, 'Voorman: materialen alleen zien',
  public.has_perm('materialen', 'Z') and not public.has_perm('materialen', 'B'), '';
insert into results select 5, 'Voorman: geen facturen, geen lonen',
  not public.has_perm('facturen', 'Z') and not public.sees_pay(), '';
insert into results select 6, 'Voorman ziet het activiteitenlog niet',
  (select count(*) = 0 from public.audit_log), '';
insert into results select 7, 'Voorman ziet collega''s in keuzelijsten',
  (select count(*) >= 5 from public.profiles), '';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

-- 8. Tekenaar probeert zichzelf directeur te maken
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
do $$
begin
  begin
    update public.profiles set role = 'directeur' where id = auth.uid();
    insert into results values (8, 'Tekenaar kan eigen functie niet wijzigen', false, 'update gelukt!');
  exception when others then
    insert into results values (8, 'Tekenaar kan eigen functie niet wijzigen', true, sqlerrm);
  end;
end $$;
-- 9. Tekenaar mag wel eigen naam wijzigen
update public.profiles set full_name = 'Tekenaar T.' where id = auth.uid();
insert into results select 9, 'Tekenaar kan eigen naam wijzigen',
  (select full_name = 'Tekenaar T.' from public.profiles where id = auth.uid()), '';
-- 10. Tekenaar kan andermans profiel niet wijzigen (RLS: 0 rijen)
update public.profiles set full_name = 'Gehackt' where email = 'admin@ggtech.test';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset
insert into results select 10, 'Tekenaar kan andermans naam niet wijzigen',
  (select full_name = 'Admin' from public.profiles where email = 'admin@ggtech.test'), '';

-- 11. Tekenaar kan password_changed_at niet terugzetten om de regel te omzeilen
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
do $$
begin
  begin
    update public.profiles set password_changed_at = now() + interval '5 years' where id = auth.uid();
    insert into results values (11, 'Wachtwoorddatum niet handmatig te wijzigen', false, 'update gelukt!');
  exception when others then
    insert into results values (11, 'Wachtwoorddatum niet handmatig te wijzigen', true, sqlerrm);
  end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

-- 12. Finance mag bedrijfsgegevens niet wijzigen, ziet wel lonen
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
update public.company_settings set kkf_number = 'X';
insert into results select 12, 'Finance ziet lonen', public.sees_pay(), '';
insert into results select 13, 'Finance heeft geen toegang tot instellingen',
  not public.has_perm('instellingen', 'Z'), '';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset
insert into results select 14, 'Finance kan bedrijfsgegevens niet wijzigen',
  (select kkf_number = '' from public.company_settings), '';

-- 15–17. Directeur wijzigt functie en bedrijfsgegevens; log wordt bijgehouden
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
update public.profiles set role = 'admin' where email = 'voorman@ggtech.test';
update public.company_settings set kkf_number = '87829';
insert into results select 15, 'Directeur kan functie wijzigen',
  (select role = 'admin' from public.profiles where email = 'voorman@ggtech.test'), '';
insert into results select 16, 'Directeur kan bedrijfsgegevens wijzigen',
  (select kkf_number = '87829' from public.company_settings), '';
insert into results select 17, 'Activiteitenlog legt wie-wat-wanneer vast',
  (select count(*) >= 2 from public.audit_log
    where actor = '00000000-0000-0000-0000-000000000001'
      and table_name in ('profiles', 'company_settings')), '';

-- 18. Laatste directeur kan zichzelf niet blokkeren
do $$
begin
  begin
    update public.profiles set active = false where id = auth.uid();
    insert into results values (18, 'Laatste directeur kan niet worden geblokkeerd', false, 'update gelukt!');
  exception when others then
    insert into results values (18, 'Laatste directeur kan niet worden geblokkeerd', true, sqlerrm);
  end;
end $$;

-- 19. Directeur kan eigen rechten niet aanpassen; wel die van anderen
update public.role_permissions set level = 'Z' where role = 'directeur' and module = 'facturen';
update public.role_permissions set level = 'B' where role = 'voorman' and module = 'materialen';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset
insert into results select 19, 'Rechten directeur liggen vast',
  (select level = 'B' from public.role_permissions where role = 'directeur' and module = 'facturen'), '';
insert into results select 20, 'Directeur kan rechten voorman aanpassen',
  (select level = 'B' from public.role_permissions where role = 'voorman' and module = 'materialen'), '';
update public.role_permissions set level = 'Z' where role = 'voorman' and module = 'materialen';

-- 21. Geblokkeerde gebruiker verliest alle toegang
update public.profiles set active = false where email = 'admin@ggtech.test';
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
insert into results select 21, 'Geblokkeerde gebruiker heeft geen rechten',
  public.current_app_role() is null and not public.has_perm('dashboard', 'Z'), '';
insert into results select 22, 'Geblokkeerde gebruiker ziet alleen zichzelf',
  (select count(*) = 1 from public.profiles), '';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

-- 23–24. Wachtwoordregel van 6 maanden
update public.profiles set password_changed_at = now() - interval '7 months' where email = 'finance@ggtech.test';
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
insert into results select 23, 'Wachtwoord ouder dan 6 maanden wordt gemeld',
  public.password_expired() and (public.my_access() ->> 'password_expired')::boolean, '';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset
update auth.users set encrypted_password = 'nieuw' where email = 'finance@ggtech.test';
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
insert into results select 24, 'Nieuw wachtwoord zet de teller opnieuw',
  not public.password_expired(), '';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

-- 25. Anonieme bezoeker ziet niets
set role anon;
do $$
begin
  begin
    perform count(*) from public.profiles;
    insert into results values (25, 'Anoniem heeft geen toegang tot profielen', false, 'select gelukt!');
  exception when insufficient_privilege then
    insert into results values (25, 'Anoniem heeft geen toegang tot profielen', true, sqlerrm);
  end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

-- 26. my_access geeft functie en rechten in één keer
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
insert into results select 26, 'my_access: tekenaar met 5 modules',
  (public.my_access() ->> 'role') = 'tekenaar'
  and (select count(*) from jsonb_object_keys(public.my_access() -> 'permissions')) = 5, '';
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

-- 27. Activiteitenlog niet te wissen of te vervalsen via de API
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$
begin
  begin
    delete from public.audit_log;
    insert into results values (27, 'Activiteitenlog niet te wissen', false, 'delete gelukt!');
  exception when insufficient_privilege then
    insert into results values (27, 'Activiteitenlog niet te wissen', true, sqlerrm);
  end;
end $$;
reset role; select set_config('request.jwt.claim.sub', '', false) \gset

select nr, test, case when ok then 'OK' else 'FOUT' end as resultaat, detail from results order by nr;
select count(*) filter (where ok) as geslaagd, count(*) filter (where not ok or ok is null) as mislukt from results;
