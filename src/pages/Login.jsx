import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { AnimatedLogo } from '../components/Logo';

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function readSavedEmail() {
  try { return localStorage.getItem('ggtech_email') || ''; } catch { return ''; }
}

// De vier "kabels" van het inlogscherm (het oorspronkelijke patroon; alleen horizontale en verticale stukken).
// De bovenste twee beginnen bij x = 0, onder het witte GGTECH-vlak, zodat ze er op elk scherm netjes uit komen.
const TRACES = [
  'M0 120 H980 V260 H1180 V140 H1440',
  'M820 900 V720 H1040 V560 H1300 V420 H1440',
  'M0 470 H880 V380 H1020',
  'M1100 900 V800 H1260 V640 H1440',
];

// Alle bochten van een kabel (en een los eindpunt), om er een aansluitpunt op te zetten.
// Een eindpunt op de rand van het scherm krijgt geen punt.
function bochten(d) {
  const punten = [];
  let x = 0;
  let y = 0;
  d.match(/[MHV][^MHV]+/g).forEach((stap) => {
    const n = stap.slice(1).trim().split(/\s+/).map(Number);
    if (stap[0] === 'M') { [x, y] = n; return; }
    if (stap[0] === 'H') x = n[0]; else y = n[0];
    punten.push([x, y]);
  });
  const [ex, ey] = punten[punten.length - 1];
  const opRand = ex <= 0 || ex >= 1440 || ey <= 0 || ey >= 900;
  return opRand ? punten.slice(0, -1) : punten;
}

export default function Login() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState('login'); // login | reset
  const [email, setEmail] = useState(readSavedEmail);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(() => Boolean(readSavedEmail()));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { kind: 'err' | 'ok', text }

  useEffect(() => setMsg(null), [mode]);

  if (!loading && session) return <Navigate to={location.state?.from || '/'} replace />;

  async function onLogin(e) {
    e.preventDefault();
    if (!isEmail(email)) return setMsg({ kind: 'err', text: 'Vul een geldig e-mailadres in.' });
    if (!password) return setMsg({ kind: 'err', text: 'Vul uw wachtwoord in.' });

    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);

    if (error) {
      const text = /invalid login/i.test(error.message)
        ? 'E-mailadres of wachtwoord klopt niet.'
        : /banned|disabled/i.test(error.message)
          ? 'Dit account is geblokkeerd. Neem contact op met de directeur.'
          : /rate limit|too many/i.test(error.message)
            ? 'Te veel pogingen. Wacht een paar minuten en probeer het opnieuw.'
            : /not confirmed/i.test(error.message)
              ? 'Uw e-mailadres is nog niet bevestigd. Klik op de link in de uitnodigingsmail.'
              : `Inloggen is niet gelukt. (${error.message})`;
      return setMsg({ kind: 'err', text });
    }

    try {
      if (remember) localStorage.setItem('ggtech_email', email.trim());
      else localStorage.removeItem('ggtech_email');
    } catch { /* geen opslag */ }
    navigate(location.state?.from || '/', { replace: true });
  }

  async function onReset(e) {
    e.preventDefault();
    if (!isEmail(email)) return setMsg({ kind: 'err', text: 'Vul een geldig e-mailadres in.' });
    setBusy(true);
    await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/wachtwoord-instellen`,
    });
    setBusy(false);
    // Altijd dezelfde melding, zodat niemand kan nagaan welke adressen een account hebben.
    setMsg({ kind: 'ok', text: 'Als dit adres bij ons bekend is, ontvangt u binnen enkele minuten een e-mail.' });
  }

  return (
    <div className="lg">
      <main className="lg-stage">
        <div className="lg-field" aria-hidden="true" />
        {/* Stroomlijnen met een aansluitpunt op elke bocht. */}
        <svg className="lg-circuit" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          {TRACES.map((d) => <path key={d} className="trace" d={d} />)}
          {TRACES.flatMap(bochten).map(([x, y]) => <circle key={`${x}-${y}`} className="node" cx={x} cy={y} r="4" />)}
          {TRACES.map((d, i) => <path key={`p${d}`} className={`pulse${i ? ` p${i + 1}` : ''}`} pathLength="1000" d={d} />)}
        </svg>
        <div className="lg-brand-bg" aria-hidden="true" />

        <section className="lg-brand" aria-label="GGTECH">
          <AnimatedLogo />
          <div className="lg-wordrow">
            <p className="lg-wordmark" aria-label="GG TECH">
              <span>G</span><span>G</span><span>&nbsp;T</span><span>E</span><span>C</span><span>H</span>
            </p>
            <span className="lg-ws">Workspace</span>
          </div>
          <p className="lg-slogan">Meten is Weten</p>
        </section>

        <section className="lg-panel">
          <div className="lg-card">
            {mode === 'login' ? (
              <form onSubmit={onLogin} noValidate>
                <h1>Inloggen</h1>
                <p className="lg-lead">Log in met uw eigen account.</p>

                <div className="lg-f">
                  <label htmlFor="email">E-mailadres</label>
                  <input id="email" type="email" autoComplete="username" inputMode="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} required />
                </div>
                <div className="lg-f">
                  <label htmlFor="password">Wachtwoord</label>
                  <div className="lg-inp">
                    <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password"
                      value={password} onChange={(e) => setPassword(e.target.value)} required />
                    <button type="button" className="lg-toggle" onClick={() => setShowPw((s) => !s)} aria-pressed={showPw}
                      aria-label={showPw ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'} title={showPw ? 'Verbergen' : 'Tonen'}>
                      {showPw ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <div className="lg-row">
                  <label className="lg-check">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    E-mail onthouden
                  </label>
                  <button type="button" className="lg-link" onClick={() => setMode('reset')}>Wachtwoord vergeten?</button>
                </div>

                <button className={`lg-btn${busy ? ' charging' : ''}`} type="submit" disabled={busy}>
                  <span>{busy ? 'Bezig met inloggen…' : 'Inloggen'}</span>
                </button>
                {msg && <p className={`lg-msg ${msg.kind}`} role="status">{msg.text}</p>}
              </form>
            ) : (
              <form onSubmit={onReset} noValidate>
                <h1>Wachtwoord vergeten</h1>
                <p className="lg-lead">Vul uw e-mailadres in. U ontvangt een link om een nieuw wachtwoord in te stellen.</p>
                <div className="lg-f">
                  <label htmlFor="resetEmail">E-mailadres</label>
                  <input id="resetEmail" type="email" autoComplete="username" inputMode="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} required autoFocus />
                </div>
                <button className={`lg-btn${busy ? ' charging' : ''}`} type="submit" disabled={busy}>
                  <span>{busy ? 'Bezig met versturen…' : 'Resetlink versturen'}</span>
                </button>
                {msg && <p className={`lg-msg ${msg.kind}`} role="status">{msg.text}</p>}
                <p style={{ margin: '16px 0 0' }}>
                  <button type="button" className="lg-link" onClick={() => setMode('login')}>Terug naar inloggen</button>
                </p>
              </form>
            )}
          </div>
        </section>

        <footer className="lg-foot">
          <span>GGTECH | est. 2009</span>
        </footer>
      </main>
    </div>
  );
}