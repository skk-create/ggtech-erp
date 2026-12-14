import { createClient } from '@supabase/supabase-js';

// Spaties, aanhalingstekens en een "/" aan het eind weghalen; anders klopt het pad naar Supabase niet.
const url = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim().replace(/^["']|["']$/g, '');

// Ontbreekt de instelling, dan toont main.jsx een uitleg op het scherm in plaats van een wit scherm.
export const configError =
  !url || !anonKey
    ? 'VITE_SUPABASE_URL en/of VITE_SUPABASE_ANON_KEY ontbreken.'
    : !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)
      ? `VITE_SUPABASE_URL lijkt niet te kloppen: "${url}". Verwacht precies: https://xxxx.supabase.co (zonder /rest/v1 of iets anders erachter).`
      : null;

export const supabase = configError
  ? null
  : createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true, // nodig voor de links in uitnodigings- en resetmails
      },
    });