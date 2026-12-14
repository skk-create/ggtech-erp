import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';

const AuthContext = createContext(null);

// Houdt de sessie bij en haalt na het inloggen in één keer functie en rechten op (my_access).
// Let op: wat hier staat, bepaalt alleen wat het scherm toont. De echte beveiliging zit in de database (RLS).
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [access, setAccess] = useState(null);
  const [loading, setLoading] = useState(true);
  const [recovery, setRecovery] = useState(false);
  const [accessError, setAccessError] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(null);

  const loadAccess = useCallback(async (s, stil = false) => {
    if (!s) {
      setAccess(null);
      setAccessError(false);
      return;
    }
    const { data, error } = await supabase.rpc('my_access');
    // Stil verversen op de achtergrond: bij een netwerkstoring de huidige rechten houden.
    if (stil && (error || !data)) return;
    // Alleen bijwerken als er echt iets veranderd is, zodat schermen niet onnodig opnieuw laden.
    setAccess((oud) => (oud && data && JSON.stringify(oud) === JSON.stringify(data) ? oud : (error ? null : data)));
    setAccessError(Boolean(error) || !data);
  }, []);

  // Past de directeur je functie of rechten aan, dan verschijnt dat vanzelf:
  // bij terugkomen in het venster en elke minuut zolang het venster open staat.
  useEffect(() => {
    if (!session) return undefined;
    const ververs = () => { if (document.visibilityState === 'visible') loadAccess(session, true); };
    const t = window.setInterval(ververs, 60000);
    document.addEventListener('visibilitychange', ververs);
    window.addEventListener('focus', ververs);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', ververs);
      window.removeEventListener('focus', ververs);
    };
  }, [session, loadAccess]);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadAccess(data.session);
      if (active) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      // Buiten de callback ophalen, anders kan supabase-js vastlopen.
      setTimeout(() => loadAccess(s), 0);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadAccess]);

  // Profielfoto: tijdelijke beveiligde link (1 uur), opnieuw opgehaald als de foto verandert.
  const avatarPath = access?.avatar_path ?? null;
  useEffect(() => {
    let actief = true;
    if (!avatarPath) { setAvatarUrl(null); return undefined; }
    supabase.storage.from('profielfotos').createSignedUrl(avatarPath, 3600)
      .then(({ data }) => { if (actief) setAvatarUrl(data?.signedUrl ?? null); });
    return () => { actief = false; };
  }, [avatarPath]);

  const value = useMemo(() => {
    const permissions = access?.permissions ?? {};
    return {
      session,
      access,
      accessError,
      loading,
      recovery,
      setRecovery,
      role: access?.role ?? null,
      avatarUrl,
      // Roepnaam, anders de voornaam, anders het e-mailadres.
      displayName: access?.nickname || (access?.full_name || '').split(' ')[0] || access?.email || '',
      // Z = zien, B = bewerken
      level: (module) => permissions[module] ?? null,
      canView: (module) => Boolean(permissions[module]),
      canEdit: (module) => permissions[module] === 'B',
      seesPay: Boolean(access?.sees_pay),
      refreshAccess: () => loadAccess(session),
      signOut: async () => {
        await supabase.auth.signOut();
        setAccess(null);
      },
    };
  }, [session, access, accessError, loading, recovery, loadAccess, avatarUrl]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth moet binnen AuthProvider worden gebruikt');
  return ctx;
}