# GGTECH ERP


Bedrijfsbeheersysteem voor GGTECH (German Gio Technical, Wanica).
Specificatie: zie het document "GGTECH ERP – Systeemspecificatie".

## Stand van zaken

| Fase | Onderdeel | Status |
| --- | --- | --- |
| 1 | Database: rollen, rechten, profielen, bedrijfsgegevens, activiteitenlog | Klaar en getest (27 tests) |
| 1 | Edge function `gebruikers` (uitnodigen, blokkeren, verwijderen) | Klaar, nog te testen op Supabase |
| 1 | Webapp: inloggen, wachtwoordregel, menu per functie, beheer, app-icoon | Code klaar, nog te testen op je computer |
| 2 | Database: klanten, projecten, planning, personeel, presentie & loon, dagrapporten, projectbestanden | Klaar en getest (37 tests) |
| 2 | Schermen voor deze modules | Volgende stap |
| 3–5 | Overige modules | Nog te bouwen |

## De webapp op je computer starten

1. Installeer **Node.js 20 of nieuwer** (https://nodejs.org, kies "LTS").
2. Open een terminal in de map `ggtech-erp`.
3. Kopieer `.env.example` naar `.env.local` en vul de twee waarden in
   (Supabase → Project Settings → API: "Project URL" en de "anon public" sleutel).
4. Installeer en start:
   ```
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 en log in met het directeursaccount.
   Zet in Supabase bij Authentication → URL Configuration tijdelijk ook
   `http://localhost:5173/wachtwoord-instellen` bij de Redirect URLs.

## Online zetten (Cloudflare Pages)

1. Zet de map in een GitHub-repository op naam van GGTECH (zonder `node_modules` en `.env.local`).
2. Cloudflare → Workers & Pages → Create → Pages → koppel de repository.
3. Build command: `npm run build` · Output directory: `dist`.
4. Environment variables: `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY`.
5. Na het publiceren: zet het nieuwe adres in Supabase als Site URL en Redirect URL,
   en als `APP_URL` bij de secrets van de edge function.

`public/_redirects` zorgt dat pagina's zoals `/beheer` ook werken als je ze direct opent.

## Mappen

```
src/
  lib/                        Supabase-verbinding, inlogstatus, modules en menu
  components/                 Menu en logo
  pages/                      Inloggen, wachtwoord, dashboard, beheer, modules (fase 2+)
  styles/                     Huisstijl en inlogscherm
public/                       App-iconen, manifest (app-icoon op iPhone)
supabase/
  migrations/                 SQL, in volgorde uitvoeren
  functions/gebruikers/       Edge function voor gebruikersbeheer (alleen directeur)
dev/
  supabase_shim.sql           Alleen voor lokaal testen, NIET in Supabase uitvoeren
  test_fase1.sql              Beveiligingstests fase 1
```

## Supabase inrichten

1. Maak een Supabase-project aan **op naam van GGTECH** (organisatie "GGTECH"), regio zo dicht mogelijk bij Suriname (bijv. `us-east-1`).
2. **Authentication → Sign In / Providers → Email**
   - "Allow new users to sign up": **uit**. Alleen de directeur maakt accounts aan.
   - Minimale wachtwoordlengte: **10**.
3. **Authentication → URL Configuration**
   - Site URL: het adres van de app (eerst `https://<project>.pages.dev`, later het eigen domein).
   - Redirect URLs: `https://<adres>/wachtwoord-instellen`.
4. **Authentication → Emails**: zet de uitnodigings- en resetmail in het Nederlands.
5. **SQL Editor**: voer de bestanden in `supabase/migrations/` uit, in volgorde van naam.
   Of met de Supabase CLI: `supabase link --project-ref <ref>` en daarna `supabase db push`.
6. **Edge function** publiceren:
   ```
   supabase functions deploy gebruikers
   supabase secrets set APP_URL=https://<adres-van-de-app>
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` zet Supabase zelf.
7. **Eerste directeur** aanmaken:
   - Authentication → Users → "Add user" → e-mail en tijdelijk wachtwoord.
   - SQL Editor:
     ```sql
     update public.profiles
        set role = 'directeur', full_name = 'Naam Directeur'
      where email = 'directeur@voorbeeld.sr';
     ```
   Daarna maakt de directeur alle andere gebruikers aan vanuit de app.

## Beveiliging in het kort

- Elke tabel heeft Row Level Security; de database bepaalt wat iemand ziet.
- De functie van een gebruiker staat in `profiles.role` en kan alleen door de directeur worden gewijzigd.
  Wat iemand zelf bij aanmelden meestuurt, telt nooit als functie.
- Rechten per functie en module staan in `role_permissions` (Z = zien, B = bewerken).
  Nieuwe tabellen gebruiken `public.has_perm('<module>', 'Z'|'B')` in hun policies.
- Lonen, bank en ID-nummer: alleen als `public.sees_pay()` waar is (directeur en finance).
- Wachtwoord ouder dan 6 maanden → `my_access().password_expired = true`; de app vraagt dan eerst een nieuw wachtwoord.
  De teller wordt door de database zelf gezet bij een wachtwoordwijziging en kan niet handmatig worden aangepast.
- Er blijft altijd minstens één actieve directeur.
- `audit_log` legt elke wijziging vast; alleen de directeur kan het lezen, niemand kan het wissen.

## Lokaal testen (database)

Met een lokale PostgreSQL 16:

```
createdb ggtech_test
psql -d ggtech_test -f dev/supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -d ggtech_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d ggtech_test -f dev/test_fase1.sql
psql -d ggtech_test -f dev/test_fase2.sql
```

Verwacht resultaat: `geslaagd 27, mislukt 0` en `geslaagd 37, mislukt 0`.
Bedrijfsbeheersysteem voor GGTECH (German Gio Technical, Wanica).
Specificatie: zie het document "GGTECH ERP – Systeemspecificatie".

## Stand van zaken

| Fase | Onderdeel | Status |
| --- | --- | --- |
| 1 | Database: rollen, rechten, profielen, bedrijfsgegevens, activiteitenlog | Klaar en getest (27 tests) |
| 1 | Edge function `gebruikers` (uitnodigen, blokkeren, verwijderen) | Klaar, nog te testen op Supabase |
| 1 | Webapp: inloggen, wachtwoordregel, menu per functie, beheer, app-icoon | Code klaar, nog te testen op je computer |
| 2–5 | Modules | Nog te bouwen |

## De webapp op je computer starten

1. Installeer **Node.js 20 of nieuwer** (https://nodejs.org, kies "LTS").
2. Open een terminal in de map `ggtech-erp`.
3. Kopieer `.env.example` naar `.env.local` en vul de twee waarden in
   (Supabase → Project Settings → API: "Project URL" en de "anon public" sleutel).
4. Installeer en start:
   ```
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 en log in met het directeursaccount.
   Zet in Supabase bij Authentication → URL Configuration tijdelijk ook
   `http://localhost:5173/wachtwoord-instellen` bij de Redirect URLs.

## Online zetten (Cloudflare Pages)

1. Zet de map in een GitHub-repository op naam van GGTECH (zonder `node_modules` en `.env.local`).
2. Cloudflare → Workers & Pages → Create → Pages → koppel de repository.
3. Build command: `npm run build` · Output directory: `dist`.
4. Environment variables: `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY`.
5. Na het publiceren: zet het nieuwe adres in Supabase als Site URL en Redirect URL,
   en als `APP_URL` bij de secrets van de edge function.

`public/_redirects` zorgt dat pagina's zoals `/beheer` ook werken als je ze direct opent.

## Mappen

```
src/
  lib/                        Supabase-verbinding, inlogstatus, modules en menu
  components/                 Menu en logo
  pages/                      Inloggen, wachtwoord, dashboard, beheer, modules (fase 2+)
  styles/                     Huisstijl en inlogscherm
public/                       App-iconen, manifest (app-icoon op iPhone)
supabase/
  migrations/                 SQL, in volgorde uitvoeren
  functions/gebruikers/       Edge function voor gebruikersbeheer (alleen directeur)
dev/
  supabase_shim.sql           Alleen voor lokaal testen, NIET in Supabase uitvoeren
  test_fase1.sql              Beveiligingstests fase 1
```

## Supabase inrichten

1. Maak een Supabase-project aan **op naam van GGTECH** (organisatie "GGTECH"), regio zo dicht mogelijk bij Suriname (bijv. `us-east-1`).
2. **Authentication → Sign In / Providers → Email**
   - "Allow new users to sign up": **uit**. Alleen de directeur maakt accounts aan.
   - Minimale wachtwoordlengte: **10**.
3. **Authentication → URL Configuration**
   - Site URL: het adres van de app (eerst `https://<project>.pages.dev`, later het eigen domein).
   - Redirect URLs: `https://<adres>/wachtwoord-instellen`.
4. **Authentication → Emails**: zet de uitnodigings- en resetmail in het Nederlands.
5. **SQL Editor**: voer de bestanden in `supabase/migrations/` uit, in volgorde van naam.
   Of met de Supabase CLI: `supabase link --project-ref <ref>` en daarna `supabase db push`.
6. **Edge function** publiceren:
   ```
   supabase functions deploy gebruikers
   supabase secrets set APP_URL=https://<adres-van-de-app>
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` zet Supabase zelf.
7. **Eerste directeur** aanmaken:
   - Authentication → Users → "Add user" → e-mail en tijdelijk wachtwoord.
   - SQL Editor:
     ```sql
     update public.profiles
        set role = 'directeur', full_name = 'Naam Directeur'
      where email = 'directeur@voorbeeld.sr';
     ```
   Daarna maakt de directeur alle andere gebruikers aan vanuit de app.

## Beveiliging in het kort

- Elke tabel heeft Row Level Security; de database bepaalt wat iemand ziet.
- De functie van een gebruiker staat in `profiles.role` en kan alleen door de directeur worden gewijzigd.
  Wat iemand zelf bij aanmelden meestuurt, telt nooit als functie.
- Rechten per functie en module staan in `role_permissions` (Z = zien, B = bewerken).
  Nieuwe tabellen gebruiken `public.has_perm('<module>', 'Z'|'B')` in hun policies.
- Lonen, bank en ID-nummer: alleen als `public.sees_pay()` waar is (directeur en finance).
- Wachtwoord ouder dan 6 maanden → `my_access().password_expired = true`; de app vraagt dan eerst een nieuw wachtwoord.
  De teller wordt door de database zelf gezet bij een wachtwoordwijziging en kan niet handmatig worden aangepast.
- Er blijft altijd minstens één actieve directeur.
- `audit_log` legt elke wijziging vast; alleen de directeur kan het lezen, niemand kan het wissen.

## Lokaal testen (database)

Met een lokale PostgreSQL 16:

```
createdb ggtech_test
psql -d ggtech_test -f dev/supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -d ggtech_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d ggtech_test -f dev/test_fase1.sql
```

Verwacht resultaat: `geslaagd 27, mislukt 0`.

# GGTECH ERP

Bedrijfsbeheersysteem voor GGTECH (German Gio Technical, Wanica).
Specificatie: zie het document "GGTECH ERP – Systeemspecificatie".

## Stand van zaken

| Fase | Onderdeel | Status |
| --- | --- | --- |
| 1 | Database: rollen, rechten, profielen, bedrijfsgegevens, activiteitenlog | Klaar en getest (27 tests) |
| 1 | Edge function `gebruikers` (uitnodigen, blokkeren, verwijderen) | Klaar, nog te testen op Supabase |
| 1 | Webapp: inloggen, wachtwoordregel, menu per functie, beheer, app-icoon | Code klaar, nog te testen op je computer |
| 2 | Database: klanten, projecten, planning, personeel, presentie & loon, dagrapporten, projectbestanden | Klaar en getest (37 tests) |
| 2 | Schermen voor deze modules | Volgende stap |
| 3–5 | Overige modules | Nog te bouwen |

## De webapp op je computer starten

1. Installeer **Node.js 20 of nieuwer** (https://nodejs.org, kies "LTS").
2. Open een terminal in de map `ggtech-erp`.
3. Kopieer `.env.example` naar `.env.local` en vul de twee waarden in
   (Supabase → Project Settings → API: "Project URL" en de "anon public" sleutel).
4. Installeer en start:
   ```
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 en log in met het directeursaccount.
   Zet in Supabase bij Authentication → URL Configuration tijdelijk ook
   `http://localhost:5173/wachtwoord-instellen` bij de Redirect URLs.

## Online zetten (Cloudflare Pages)

1. Zet de map in een GitHub-repository op naam van GGTECH (zonder `node_modules` en `.env.local`).
2. Cloudflare → Workers & Pages → Create → Pages → koppel de repository.
3. Build command: `npm run build` · Output directory: `dist`.
4. Environment variables: `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY`.
5. Na het publiceren: zet het nieuwe adres in Supabase als Site URL en Redirect URL,
   en als `APP_URL` bij de secrets van de edge function.

`public/_redirects` zorgt dat pagina's zoals `/beheer` ook werken als je ze direct opent.

## Mappen

```
src/
  lib/                        Supabase-verbinding, inlogstatus, modules en menu
  components/                 Menu en logo
  pages/                      Inloggen, wachtwoord, dashboard, beheer, modules (fase 2+)
  styles/                     Huisstijl en inlogscherm
public/                       App-iconen, manifest (app-icoon op iPhone)
supabase/
  migrations/                 SQL, in volgorde uitvoeren
  functions/gebruikers/       Edge function voor gebruikersbeheer (alleen directeur)
dev/
  supabase_shim.sql           Alleen voor lokaal testen, NIET in Supabase uitvoeren
  test_fase1.sql              Beveiligingstests fase 1
```

## Supabase inrichten

1. Maak een Supabase-project aan **op naam van GGTECH** (organisatie "GGTECH"), regio zo dicht mogelijk bij Suriname (bijv. `us-east-1`).
2. **Authentication → Sign In / Providers → Email**
   - "Allow new users to sign up": **uit**. Alleen de directeur maakt accounts aan.
   - Minimale wachtwoordlengte: **10**.
3. **Authentication → URL Configuration**
   - Site URL: het adres van de app (eerst `https://<project>.pages.dev`, later het eigen domein).
   - Redirect URLs: `https://<adres>/wachtwoord-instellen`.
4. **Authentication → Emails**: zet de uitnodigings- en resetmail in het Nederlands.
5. **SQL Editor**: voer de bestanden in `supabase/migrations/` uit, in volgorde van naam.
   Of met de Supabase CLI: `supabase link --project-ref <ref>` en daarna `supabase db push`.
6. **Edge function** publiceren:
   ```
   supabase functions deploy gebruikers
   supabase secrets set APP_URL=https://<adres-van-de-app>
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` zet Supabase zelf.
7. **Eerste directeur** aanmaken:
   - Authentication → Users → "Add user" → e-mail en tijdelijk wachtwoord.
   - SQL Editor:
     ```sql
     update public.profiles
        set role = 'directeur', full_name = 'Naam Directeur'
      where email = 'directeur@voorbeeld.sr';
     ```
   Daarna maakt de directeur alle andere gebruikers aan vanuit de app.

## Beveiliging in het kort

- Elke tabel heeft Row Level Security; de database bepaalt wat iemand ziet.
- De functie van een gebruiker staat in `profiles.role` en kan alleen door de directeur worden gewijzigd.
  Wat iemand zelf bij aanmelden meestuurt, telt nooit als functie.
- Rechten per functie en module staan in `role_permissions` (Z = zien, B = bewerken).
  Nieuwe tabellen gebruiken `public.has_perm('<module>', 'Z'|'B')` in hun policies.
- Lonen, bank en ID-nummer: alleen als `public.sees_pay()` waar is (directeur en finance).
- Wachtwoord ouder dan 6 maanden → `my_access().password_expired = true`; de app vraagt dan eerst een nieuw wachtwoord.
  De teller wordt door de database zelf gezet bij een wachtwoordwijziging en kan niet handmatig worden aangepast.
- Er blijft altijd minstens één actieve directeur.
- `audit_log` legt elke wijziging vast; alleen de directeur kan het lezen, niemand kan het wissen.

## Lokaal testen (database)

Met een lokale PostgreSQL 16:

```
createdb ggtech_test
psql -d ggtech_test -f dev/supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -d ggtech_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d ggtech_test -f dev/test_fase1.sql
psql -d ggtech_test -f dev/test_fase2.sql
```

Verwacht resultaat: `geslaagd 27, mislukt 0` en `geslaagd 37, mislukt 0`.

# GGTECH ERP

Bedrijfsbeheersysteem voor GGTECH (German Gio Technical, Wanica).
Specificatie: zie het document "GGTECH ERP – Systeemspecificatie".

## Stand van zaken

| Fase | Onderdeel | Status |
| --- | --- | --- |
| 1 | Database: rollen, rechten, profielen, bedrijfsgegevens, activiteitenlog | Klaar en getest (27 tests) |
| 1 | Edge function `gebruikers` (uitnodigen, blokkeren, verwijderen) | Klaar en getest op Supabase |
| 1 | Webapp: inloggen, wachtwoordregel, menu per functie, beheer, app-icoon | Klaar en getest |
| 2 | Database: klanten, projecten, planning, personeel, presentie & loon, dagrapporten, projectbestanden | Klaar en getest (37 tests) |
| 2 | Scherm Projecten (checklist, kosten, foto's en werkbonnen) | Klaar en getest |
| 2 | Schermen Planning, Personeel, Presentie & loon (uren, verlof, uitbetaling, loonstrook), Dagrapporten | Klaar, nog te testen |
| 3–5 | Overige modules | Nog te bouwen |

## De webapp op je computer starten

1. Installeer **Node.js 20 of nieuwer** (https://nodejs.org, kies "LTS").
2. Open een terminal in de map `ggtech-erp`.
3. Kopieer `.env.example` naar `.env.local` en vul de twee waarden in
   (Supabase → Project Settings → API: "Project URL" en de "anon public" sleutel).
4. Installeer en start:
   ```
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 en log in met het directeursaccount.
   Zet in Supabase bij Authentication → URL Configuration tijdelijk ook
   `http://localhost:5173/wachtwoord-instellen` bij de Redirect URLs.

## Online zetten (Cloudflare Pages)

1. Zet de map in een GitHub-repository op naam van GGTECH (zonder `node_modules` en `.env.local`).
2. Cloudflare → Workers & Pages → Create → Pages → koppel de repository.
3. Build command: `npm run build` · Output directory: `dist`.
4. Environment variables: `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY`.
5. Na het publiceren: zet het nieuwe adres in Supabase als Site URL en Redirect URL,
   en als `APP_URL` bij de secrets van de edge function.

`public/_redirects` zorgt dat pagina's zoals `/beheer` ook werken als je ze direct opent.

## Mappen

```
src/
  lib/                        Supabase-verbinding, inlogstatus, modules en menu
  components/                 Menu en logo
  pages/                      Inloggen, wachtwoord, dashboard, beheer, modules (fase 2+)
  styles/                     Huisstijl en inlogscherm
public/                       App-iconen, manifest (app-icoon op iPhone)
supabase/
  migrations/                 SQL, in volgorde uitvoeren
  functions/gebruikers/       Edge function voor gebruikersbeheer (alleen directeur)
dev/
  supabase_shim.sql           Alleen voor lokaal testen, NIET in Supabase uitvoeren
  test_fase1.sql              Beveiligingstests fase 1
```

## Supabase inrichten

1. Maak een Supabase-project aan **op naam van GGTECH** (organisatie "GGTECH"), regio zo dicht mogelijk bij Suriname (bijv. `us-east-1`).
2. **Authentication → Sign In / Providers → Email**
   - "Allow new users to sign up": **uit**. Alleen de directeur maakt accounts aan.
   - Minimale wachtwoordlengte: **10**.
3. **Authentication → URL Configuration**
   - Site URL: het adres van de app (eerst `https://<project>.pages.dev`, later het eigen domein).
   - Redirect URLs: `https://<adres>/wachtwoord-instellen`.
4. **Authentication → Emails**: zet de uitnodigings- en resetmail in het Nederlands.
5. **SQL Editor**: voer de bestanden in `supabase/migrations/` uit, in volgorde van naam.
   Of met de Supabase CLI: `supabase link --project-ref <ref>` en daarna `supabase db push`.
6. **Edge function** publiceren:
   ```
   supabase functions deploy gebruikers
   supabase secrets set APP_URL=https://<adres-van-de-app>
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` zet Supabase zelf.
7. **Eerste directeur** aanmaken:
   - Authentication → Users → "Add user" → e-mail en tijdelijk wachtwoord.
   - SQL Editor:
     ```sql
     update public.profiles
        set role = 'directeur', full_name = 'Naam Directeur'
      where email = 'directeur@voorbeeld.sr';
     ```
   Daarna maakt de directeur alle andere gebruikers aan vanuit de app.

## Beveiliging in het kort

- Elke tabel heeft Row Level Security; de database bepaalt wat iemand ziet.
- De functie van een gebruiker staat in `profiles.role` en kan alleen door de directeur worden gewijzigd.
  Wat iemand zelf bij aanmelden meestuurt, telt nooit als functie.
- Rechten per functie en module staan in `role_permissions` (Z = zien, B = bewerken).
  Nieuwe tabellen gebruiken `public.has_perm('<module>', 'Z'|'B')` in hun policies.
- Lonen, bank en ID-nummer: alleen als `public.sees_pay()` waar is (directeur en finance).
- Wachtwoord ouder dan 6 maanden → `my_access().password_expired = true`; de app vraagt dan eerst een nieuw wachtwoord.
  De teller wordt door de database zelf gezet bij een wachtwoordwijziging en kan niet handmatig worden aangepast.
- Er blijft altijd minstens één actieve directeur.
- `audit_log` legt elke wijziging vast; alleen de directeur kan het lezen, niemand kan het wissen.

## Lokaal testen (database)

Met een lokale PostgreSQL 16:

```
createdb ggtech_test
psql -d ggtech_test -f dev/supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -d ggtech_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d ggtech_test -f dev/test_fase1.sql
psql -d ggtech_test -f dev/test_fase2.sql
```

Verwacht resultaat: `geslaagd 27, mislukt 0` en `geslaagd 37, mislukt 0`.

# GGTECH ERP

Bedrijfsbeheersysteem voor GGTECH (German Gio Technical, Wanica).
Specificatie: zie het document "GGTECH ERP – Systeemspecificatie".

## Stand van zaken

| Fase | Onderdeel | Status |
| --- | --- | --- |
| 1 | Database: rollen, rechten, profielen, bedrijfsgegevens, activiteitenlog | Klaar en getest (27 tests) |
| 1 | Edge function `gebruikers` (uitnodigen, blokkeren, verwijderen) | Klaar en getest op Supabase |
| 1 | Webapp: inloggen, wachtwoordregel, menu per functie, beheer, app-icoon | Klaar en getest |
| 2 | Database: klanten, projecten, planning, personeel, presentie & loon, dagrapporten, projectbestanden | Klaar en getest (37 tests) |
| 2 | Scherm Projecten (checklist, kosten, foto's en werkbonnen) | Klaar en getest |
| 2 | Schermen Planning, Personeel, Presentie & loon (uren, verlof, uitbetaling, loonstrook), Dagrapporten | Klaar en getest |
| 3 | Database: materialen en voorraad, gereedschap (afschrijving), wagenpark, documenten, meldingen | Klaar en getest (40 tests) |
| 3 | Schermen Materialen, Gereedschap & machines, Wagenpark, Documenten, meldingen op het dashboard | Klaar, nog te testen |
| 4–5 | Offertes, facturen, financiën; test en livegang | Nog te bouwen |

## De webapp op je computer starten

1. Installeer **Node.js 20 of nieuwer** (https://nodejs.org, kies "LTS").
2. Open een terminal in de map `ggtech-erp`.
3. Kopieer `.env.example` naar `.env.local` en vul de twee waarden in
   (Supabase → Project Settings → API: "Project URL" en de "anon public" sleutel).
4. Installeer en start:
   ```
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 en log in met het directeursaccount.
   Zet in Supabase bij Authentication → URL Configuration tijdelijk ook
   `http://localhost:5173/wachtwoord-instellen` bij de Redirect URLs.

## Online zetten (Cloudflare Pages)

1. Zet de map in een GitHub-repository op naam van GGTECH (zonder `node_modules` en `.env.local`).
2. Cloudflare → Workers & Pages → Create → Pages → koppel de repository.
3. Build command: `npm run build` · Output directory: `dist`.
4. Environment variables: `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY`.
5. Na het publiceren: zet het nieuwe adres in Supabase als Site URL en Redirect URL,
   en als `APP_URL` bij de secrets van de edge function.

`public/_redirects` zorgt dat pagina's zoals `/beheer` ook werken als je ze direct opent.

## Mappen

```
src/
  lib/                        Supabase-verbinding, inlogstatus, modules en menu
  components/                 Menu en logo
  pages/                      Inloggen, wachtwoord, dashboard, beheer, modules (fase 2+)
  styles/                     Huisstijl en inlogscherm
public/                       App-iconen, manifest (app-icoon op iPhone)
supabase/
  migrations/                 SQL, in volgorde uitvoeren
  functions/gebruikers/       Edge function voor gebruikersbeheer (alleen directeur)
dev/
  supabase_shim.sql           Alleen voor lokaal testen, NIET in Supabase uitvoeren
  test_fase1.sql              Beveiligingstests fase 1
```

## Supabase inrichten

1. Maak een Supabase-project aan **op naam van GGTECH** (organisatie "GGTECH"), regio zo dicht mogelijk bij Suriname (bijv. `us-east-1`).
2. **Authentication → Sign In / Providers → Email**
   - "Allow new users to sign up": **uit**. Alleen de directeur maakt accounts aan.
   - Minimale wachtwoordlengte: **10**.
3. **Authentication → URL Configuration**
   - Site URL: het adres van de app (eerst `https://<project>.pages.dev`, later het eigen domein).
   - Redirect URLs: `https://<adres>/wachtwoord-instellen`.
4. **Authentication → Emails**: zet de uitnodigings- en resetmail in het Nederlands.
5. **SQL Editor**: voer de bestanden in `supabase/migrations/` uit, in volgorde van naam.
   Of met de Supabase CLI: `supabase link --project-ref <ref>` en daarna `supabase db push`.
6. **Edge function** publiceren:
   ```
   supabase functions deploy gebruikers
   supabase secrets set APP_URL=https://<adres-van-de-app>
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` zet Supabase zelf.
7. **Eerste directeur** aanmaken:
   - Authentication → Users → "Add user" → e-mail en tijdelijk wachtwoord.
   - SQL Editor:
     ```sql
     update public.profiles
        set role = 'directeur', full_name = 'Naam Directeur'
      where email = 'directeur@voorbeeld.sr';
     ```
   Daarna maakt de directeur alle andere gebruikers aan vanuit de app.

## Beveiliging in het kort

- Elke tabel heeft Row Level Security; de database bepaalt wat iemand ziet.
- De functie van een gebruiker staat in `profiles.role` en kan alleen door de directeur worden gewijzigd.
  Wat iemand zelf bij aanmelden meestuurt, telt nooit als functie.
- Rechten per functie en module staan in `role_permissions` (Z = zien, B = bewerken).
  Nieuwe tabellen gebruiken `public.has_perm('<module>', 'Z'|'B')` in hun policies.
- Lonen, bank en ID-nummer: alleen als `public.sees_pay()` waar is (directeur en finance).
- Wachtwoord ouder dan 6 maanden → `my_access().password_expired = true`; de app vraagt dan eerst een nieuw wachtwoord.
  De teller wordt door de database zelf gezet bij een wachtwoordwijziging en kan niet handmatig worden aangepast.
- Er blijft altijd minstens één actieve directeur.
- `audit_log` legt elke wijziging vast; alleen de directeur kan het lezen, niemand kan het wissen.

## Lokaal testen (database)

Met een lokale PostgreSQL 16:

```
createdb ggtech_test
psql -d ggtech_test -f dev/supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -d ggtech_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d ggtech_test -f dev/test_fase1.sql
psql -d ggtech_test -f dev/test_fase2.sql
psql -d ggtech_test -f dev/test_fase3.sql
```

Verwacht resultaat: `geslaagd 27, mislukt 0` en `geslaagd 37, mislukt 0`.

# GGTECH ERP

Bedrijfsbeheersysteem voor GGTECH (German Gio Technical, Wanica).
Specificatie: zie het document "GGTECH ERP – Systeemspecificatie".

## Stand van zaken

| Fase | Onderdeel | Status |
| --- | --- | --- |
| 1 | Database: rollen, rechten, profielen, bedrijfsgegevens, activiteitenlog | Klaar en getest (27 tests) |
| 1 | Edge function `gebruikers` (uitnodigen, blokkeren, verwijderen) | Klaar en getest op Supabase |
| 1 | Webapp: inloggen, wachtwoordregel, menu per functie, beheer, app-icoon | Klaar en getest |
| 2 | Database: klanten, projecten, planning, personeel, presentie & loon, dagrapporten, projectbestanden | Klaar en getest (37 tests) |
| 2 | Scherm Projecten (checklist, kosten, foto's en werkbonnen) | Klaar en getest |
| 2 | Schermen Planning, Personeel, Presentie & loon (uren, verlof, uitbetaling, loonstrook), Dagrapporten | Klaar en getest |
| 3 | Database: materialen en voorraad, gereedschap (afschrijving), wagenpark, documenten, meldingen | Klaar en getest (40 tests) |
| 3 | Schermen Materialen, Gereedschap & machines, Wagenpark, Documenten, meldingen op het dashboard | Klaar en getest |
| 4 | Database: offertes, facturen, ordernummer, goedkeuren, betalingen, financiën, winst per project, dashboardcijfers | Klaar en getest (26 tests) |
| 4 | Schermen Offertes, Facturen (met PDF in GGTECH-huisstijl), Financiën, kerncijfers op het dashboard | Klaar, nog te testen |
| 5 | Excel-import, echte gegevens, test met alle functies, livegang (Cloudflare, Supabase Pro, domein, SMTP) | Nog te doen |

## De webapp op je computer starten

1. Installeer **Node.js 20 of nieuwer** (https://nodejs.org, kies "LTS").
2. Open een terminal in de map `ggtech-erp`.
3. Kopieer `.env.example` naar `.env.local` en vul de twee waarden in
   (Supabase → Project Settings → API: "Project URL" en de "anon public" sleutel).
4. Installeer en start:
   ```
   npm install
   npm run dev
   ```
5. Open http://localhost:5173 en log in met het directeursaccount.
   Zet in Supabase bij Authentication → URL Configuration tijdelijk ook
   `http://localhost:5173/wachtwoord-instellen` bij de Redirect URLs.

## Online zetten (Cloudflare Pages)

1. Zet de map in een GitHub-repository op naam van GGTECH (zonder `node_modules` en `.env.local`).
2. Cloudflare → Workers & Pages → Create → Pages → koppel de repository.
3. Build command: `npm run build` · Output directory: `dist`.
4. Environment variables: `VITE_SUPABASE_URL` en `VITE_SUPABASE_ANON_KEY`.
5. Na het publiceren: zet het nieuwe adres in Supabase als Site URL en Redirect URL,
   en als `APP_URL` bij de secrets van de edge function.

`public/_redirects` zorgt dat pagina's zoals `/beheer` ook werken als je ze direct opent.

## Mappen

```
src/
  lib/                        Supabase-verbinding, inlogstatus, modules en menu
  components/                 Menu en logo
  pages/                      Inloggen, wachtwoord, dashboard, beheer, modules (fase 2+)
  styles/                     Huisstijl en inlogscherm
public/                       App-iconen, manifest (app-icoon op iPhone)
supabase/
  migrations/                 SQL, in volgorde uitvoeren
  functions/gebruikers/       Edge function voor gebruikersbeheer (alleen directeur)
dev/
  supabase_shim.sql           Alleen voor lokaal testen, NIET in Supabase uitvoeren
  test_fase1.sql              Beveiligingstests fase 1
```

## Supabase inrichten

1. Maak een Supabase-project aan **op naam van GGTECH** (organisatie "GGTECH"), regio zo dicht mogelijk bij Suriname (bijv. `us-east-1`).
2. **Authentication → Sign In / Providers → Email**
   - "Allow new users to sign up": **uit**. Alleen de directeur maakt accounts aan.
   - Minimale wachtwoordlengte: **10**.
3. **Authentication → URL Configuration**
   - Site URL: het adres van de app (eerst `https://<project>.pages.dev`, later het eigen domein).
   - Redirect URLs: `https://<adres>/wachtwoord-instellen`.
4. **Authentication → Emails**: zet de uitnodigings- en resetmail in het Nederlands.
5. **SQL Editor**: voer de bestanden in `supabase/migrations/` uit, in volgorde van naam.
   Of met de Supabase CLI: `supabase link --project-ref <ref>` en daarna `supabase db push`.
6. **Edge function** publiceren:
   ```
   supabase functions deploy gebruikers
   supabase secrets set APP_URL=https://<adres-van-de-app>
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` zet Supabase zelf.
7. **Eerste directeur** aanmaken:
   - Authentication → Users → "Add user" → e-mail en tijdelijk wachtwoord.
   - SQL Editor:
     ```sql
     update public.profiles
        set role = 'directeur', full_name = 'Naam Directeur'
      where email = 'directeur@voorbeeld.sr';
     ```
   Daarna maakt de directeur alle andere gebruikers aan vanuit de app.

## Beveiliging in het kort

- Elke tabel heeft Row Level Security; de database bepaalt wat iemand ziet.
- De functie van een gebruiker staat in `profiles.role` en kan alleen door de directeur worden gewijzigd.
  Wat iemand zelf bij aanmelden meestuurt, telt nooit als functie.
- Rechten per functie en module staan in `role_permissions` (Z = zien, B = bewerken).
  Nieuwe tabellen gebruiken `public.has_perm('<module>', 'Z'|'B')` in hun policies.
- Lonen, bank en ID-nummer: alleen als `public.sees_pay()` waar is (directeur en finance).
- Wachtwoord ouder dan 6 maanden → `my_access().password_expired = true`; de app vraagt dan eerst een nieuw wachtwoord.
  De teller wordt door de database zelf gezet bij een wachtwoordwijziging en kan niet handmatig worden aangepast.
- Er blijft altijd minstens één actieve directeur.
- `audit_log` legt elke wijziging vast; alleen de directeur kan het lezen, niemand kan het wissen.

## Lokaal testen (database)

Met een lokale PostgreSQL 16:

```
createdb ggtech_test
psql -d ggtech_test -f dev/supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -d ggtech_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -d ggtech_test -f dev/test_fase1.sql
psql -d ggtech_test -f dev/test_fase2.sql
psql -d ggtech_test -f dev/test_fase3.sql
psql -d ggtech_test -f dev/test_fase4.sql
```

Verwacht resultaat: `geslaagd 27, mislukt 0` en `geslaagd 37, mislukt 0`.