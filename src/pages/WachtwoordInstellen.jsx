import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { LogoMark } from '../components/Logo';

// Wordt gebruikt voor: uitnodiging (eerste wachtwoord), "wachtwoord vergeten"-link,
// en de verplichte wijziging na 6 maanden.
export default function WachtwoordInstellen() {
  const { session, loading, refreshAccess, setRecovery, signOut } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const verlopen = params.get('verlopen') === '1';

  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  if (loading) return null;
  // Geen sessie: de link is verlopen of al gebruikt.
  if (!session) {
    return (
      <div className="center-screen">
        <div className="mini-card">
          <h1>Link verlopen</h1>
          <p>Deze link is niet meer geldig. Vraag op het inlogscherm een nieuwe link aan via "Wachtwoord vergeten?".</p>
          <a className="btn" href="/inloggen">Naar inloggen</a>
        </div>
      </div>
    );
  }

  const checks = [
    { ok: pw.length >= 10, text: 'Minimaal 10 tekens' },
    { ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw), text: 'Hoofdletters en kleine letters' },
    { ok: /\d/.test(pw), text: 'Minimaal één cijfer' },
  ];

  async function onSubmit(e) {
    e.preventDefault();
    if (!checks.every((c) => c.ok)) return setMsg({ kind: 'err', text: 'Het wachtwoord voldoet nog niet aan alle eisen.' });
    if (pw !== pw2) return setMsg({ kind: 'err', text: 'De twee wachtwoorden zijn niet gelijk.' });

    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      const text = /same|different from the old/i.test(error.message)
        ? 'Kies een ander wachtwoord dan het vorige.'
        : /weak|pwned|leaked/i.test(error.message)
          ? 'Dit wachtwoord is te zwak of komt voor in gelekte lijsten. Kies een ander.'
          : 'Opslaan is niet gelukt. Probeer het opnieuw.';
      return setMsg({ kind: 'err', text });
    }
    setRecovery(false);
    await refreshAccess(); // de database heeft de 6-maandenteller al opnieuw gezet
    navigate('/', { replace: true });
  }

  return (
    <div className="center-screen pw-screen">
      <form className="mini-card" onSubmit={onSubmit} noValidate>
        <div className="mini-logo"><LogoMark /></div>
        <h1>{verlopen ? 'Tijd voor een nieuw wachtwoord' : 'Wachtwoord instellen'}</h1>
        <p>
          {verlopen
            ? 'Uw wachtwoord is ouder dan 6 maanden. Kies een nieuw wachtwoord om verder te gaan.'
            : 'Kies een wachtwoord voor uw GGTECH-account.'}
        </p>

        <div className="field">
          <label htmlFor="pw">Nieuw wachtwoord</label>
          <input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        <ul className="pw-checks">
          {checks.map((c) => (
            <li key={c.text} className={c.ok ? 'ok' : ''}>{c.ok ? '✓' : '•'} {c.text}</li>
          ))}
        </ul>
        <div className="field">
          <label htmlFor="pw2">Herhaal wachtwoord</label>
          <input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </div>

        <button className="btn full" type="submit" disabled={busy}>
          <KeyRound size={16} aria-hidden="true" /> {busy ? 'Opslaan…' : 'Wachtwoord opslaan'}
        </button>
        {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
        <p className="muted small">
          <button type="button" className="link" onClick={signOut}>Uitloggen</button>
        </p>
      </form>
    </div>
  );
}
