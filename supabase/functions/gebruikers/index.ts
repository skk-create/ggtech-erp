// GGTECH ERP · Edge function "gebruikers"
// Alleen de directeur kan hiermee gebruikers uitnodigen, blokkeren, deblokkeren en verwijderen.
// De service-sleutel blijft op de server; de app stuurt alleen het token van de ingelogde gebruiker mee.
//
// Aanroep vanuit de app:
//   supabase.functions.invoke('gebruikers', { body: { action: 'invite', email, full_name, role } })
//   acties: invite | block | unblock | delete | reset_password

import { createClient } from 'jsr:@supabase/supabase-js@2';

const ROLES = ['directeur', 'finance', 'admin', 'voorman', 'tekenaar'] as const;
type Role = (typeof ROLES)[number];

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Het adres van de app, voor de links in uitnodigings- en resetmails.
const APP_URL = Deno.env.get('APP_URL') ?? '';

const cors = {
  'Access-Control-Allow-Origin': APP_URL || '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

const isEmail = (v: unknown): v is string =>
  typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Alleen POST' });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json(401, { error: 'Niet ingelogd' });

  // Client namens de ingelogde gebruiker: hier gelden RLS en de beveiligingstriggers.
  const asUser = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  // Client met service-sleutel: alleen voor Auth-beheer.
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const { data: access, error: accessError } = await asUser.rpc('my_access');
  if (accessError || !access) return json(401, { error: 'Niet ingelogd' });
  if (access.role !== 'directeur' || !access.active) {
    return json(403, { error: 'Alleen de directeur kan gebruikers beheren' });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Ongeldige aanvraag' });
  }

  const action = body.action;

  try {
    switch (action) {
      case 'invite': {
        const { email, full_name, role } = body;
        if (!isEmail(email)) return json(400, { error: 'Ongeldig e-mailadres' });
        if (!ROLES.includes(role as Role)) return json(400, { error: 'Ongeldige functie' });
        const name = typeof full_name === 'string' ? full_name.trim().slice(0, 120) : '';

        const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
          data: { full_name: name },
          redirectTo: APP_URL ? `${APP_URL}/wachtwoord-instellen` : undefined,
        });
        if (error) return json(400, { error: vertaal(error.message) });

        // Functie in app_metadata (alleen de server kan dit zetten) én in het profiel.
        await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { role } });
        const { error: profErr } = await admin
          .from('profiles')
          .update({ role, full_name: name })
          .eq('id', data.user.id);
        if (profErr) return json(500, { error: 'Profiel kon niet worden bijgewerkt' });

        return json(200, { ok: true, user_id: data.user.id });
      }

      case 'block':
      case 'unblock': {
        const { user_id } = body;
        if (!isUuid(user_id)) return json(400, { error: 'Ongeldige gebruiker' });
        if (action === 'block' && user_id === access.user_id) {
          return json(400, { error: 'U kunt uzelf niet blokkeren' });
        }
        // Via de gebruiker-client, zodat de regel "minstens één directeur" geldt.
        const { error: profErr } = await asUser
          .from('profiles')
          .update({ active: action === 'unblock' })
          .eq('id', user_id);
        if (profErr) return json(400, { error: profErr.message });

        // Sessies direct ongeldig maken bij blokkeren.
        const { error } = await admin.auth.admin.updateUserById(user_id, {
          ban_duration: action === 'block' ? '876000h' : 'none',
        });
        if (error) return json(400, { error: vertaal(error.message) });
        return json(200, { ok: true });
      }

      case 'delete': {
        const { user_id } = body;
        if (!isUuid(user_id)) return json(400, { error: 'Ongeldige gebruiker' });
        if (user_id === access.user_id) return json(400, { error: 'U kunt uzelf niet verwijderen' });

        const { data: target } = await admin
          .from('profiles').select('role, active').eq('id', user_id).single();
        if (target?.role === 'directeur' && target.active) {
          const { count } = await admin
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('role', 'directeur').eq('active', true);
          if ((count ?? 0) <= 1) return json(400, { error: 'Er moet minstens één actieve directeur blijven' });
        }

        const { error } = await admin.auth.admin.deleteUser(user_id);
        if (error) return json(400, { error: vertaal(error.message) });
        return json(200, { ok: true });
      }

      case 'reset_password': {
        const { email } = body;
        if (!isEmail(email)) return json(400, { error: 'Ongeldig e-mailadres' });
        const { error } = await asUser.auth.resetPasswordForEmail(email, {
          redirectTo: APP_URL ? `${APP_URL}/wachtwoord-instellen` : undefined,
        });
        if (error) return json(400, { error: vertaal(error.message) });
        return json(200, { ok: true });
      }

      default:
        return json(400, { error: 'Onbekende actie' });
    }
  } catch (_e) {
    return json(500, { error: 'Er ging iets mis. Probeer het opnieuw.' });
  }
});

function vertaal(msg: string): string {
  if (/already been registered|already exists/i.test(msg)) return 'Dit e-mailadres heeft al een account';
  if (/rate limit/i.test(msg)) return 'Te veel aanvragen. Probeer het over een paar minuten opnieuw.';
  return msg;
}
