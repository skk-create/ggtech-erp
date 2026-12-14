import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { LogoMark } from '../components/Logo';
import PhoneInput, { phoneError } from '../components/PhoneInput';

// Eerste keer na de uitnodiging: activeringscode invullen (van de directeur), naam en roepnaam bevestigen
// en een wachtwoord kiezen. Pas daarna krijgt het account toegang.
// Komt de persoon in Personeel, dan vragen we ook telefoon en adres (de medewerker wordt dan aangemaakt of gekoppeld).
export default function AccountActiveren() {
  const { session, access, loading, refreshAccess, signOut } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // Code al geaccepteerd in deze sessie (bijv. als alleen het wachtwoord nog mislukte).
  const [geactiveerd, setGeactiveerd] = useState(false);

  useEffect(() => {
    if (access) {
      setFullName((v) => v || access.full_name || '');
      setNickname((v) => v || access.nickname || '');
      setPhone((v) => v || access.phone || '');
    }
  }, [access]);

  if (loading || (session && !access)) return null;
  if (!session) {
    return (
      <div className="center-screen">
        <div className="mini-card">
          <h1>Link verlopen</h1>
          <p>Deze uitnodigingslink is niet meer geldig. Vraag de directeur om de uitnodiging opnieuw te sturen.</p>
          <a className="btn" href="/inloggen">Naar inloggen</a>
        </div>
      </div>
    );
  }
  // Niets meer te doen: door naar het platform.
  if (!geactiveerd && !access.activation_pending && !access.must_set_password) return <Navigate to="/" replace />;

  const vraagCode = access.activation_pending && !geactiveerd;
  // Bij de eerste activering altijd een wachtwoord laten kiezen. Supabase kan een uitgenodigd account al een
  // (onbekend) wachtwoord geven, dus we vertrouwen daar niet alleen op must_set_password.
  const vraagWachtwoord = access.must_set_password || access.activation_pending || geactiveerd;
  const vraagPersoneel = vraagCode && access.activation_employee;
  const checks = [
    { ok: pw.length >= 10, text: 'Minimaal 10 tekens' },
    { ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw), text: 'Hoofdletters en kleine letters' },
    { ok: /\d/.test(pw), text: 'Minimaal één cijfer' },
  ];

  async function onSubmit(e) {
    e.preventDefault();
    setMsg(null);
    if (vraagCode && !/^\d{6}$/.test(code.replace(/\s/g, ''))) return setMsg({ kind: 'err', text: 'Vul de activeringscode van 6 cijfers in.' });
    if (!fullName.trim()) return setMsg({ kind: 'err', text: 'Vul uw volledige naam in.' });
    if (vraagPersoneel && !phone) return setMsg({ kind: 'err', text: 'Vul uw telefoonnummer in.' });
    if (phoneError(phone)) return setMsg({ kind: 'err', text: phoneError(phone) });
    if (vraagWachtwoord) {
      if (!checks.every((c) => c.ok)) return setMsg({ kind: 'err', text: 'Het wachtwoord voldoet nog niet aan alle eisen.' });
      if (pw !== pw2) return setMsg({ kind: 'err', text: 'De twee wachtwoorden zijn niet gelijk.' });
    }

    setBusy(true);
    // 1. Code controleren en naam opslaan (de database bepaalt of de code klopt).
    const { data, error } = geactiveerd ? { data: { ok: true }, error: null } : await supabase.rpc('activate_account', {
      p_code: code, p_full_name: fullName, p_nickname: nickname, p_phone: phone, p_address: address,
    });
    if (error || !data?.ok) {
      setBusy(false);
      const r = data?.reason;
      return setMsg({
        kind: 'err',
        text: r === 'code'
          ? `Deze code klopt niet. Nog ${data.left} ${data.left === 1 ? 'poging' : 'pogingen'}.`
          : r === 'geblokkeerd' ? 'Te vaak een verkeerde code ingevuld. Vraag de directeur om een nieuwe code.'
            : r === 'verlopen' ? 'Deze code is verlopen. Vraag de directeur om een nieuwe code.'
              : r === 'roepnaam' ? 'Kies een nette roepnaam.'
                : r === 'naam' ? 'Vul uw volledige naam in.'
                  : r === 'telefoon' ? 'Vul uw telefoonnummer in.'
                  : 'Activeren is niet gelukt. Probeer het opnieuw.',
      });
    }
    setGeactiveerd(true);
    // 2. Wachtwoord instellen. Lukt dat niet, dan blijft dit scherm staan zodat het opnieuw kan.
    if (vraagWachtwoord) {
      const { error: pwErr } = await supabase.auth.updateUser({ password: pw });
      if (pwErr) {
        setBusy(false);
        return setMsg({
          kind: 'err',
          text: /weak|pwned|leaked/i.test(pwErr.message)
            ? 'Dit wachtwoord is te zwak of komt voor in gelekte lijsten. Kies een ander.'
            : /different|same/i.test(pwErr.message)
              ? 'Kies een ander wachtwoord dan uw huidige.'
              : 'Uw code en naam zijn opgeslagen, maar het wachtwoord niet. Probeer het opnieuw.',
        });
      }
    }
    await refreshAccess();
    setBusy(false);
    navigate('/', { replace: true });
  }

  return (
    <div className="center-screen pw-screen">
      <form className="mini-card activate-card" onSubmit={onSubmit} noValidate>
        <div className="mini-logo"><LogoMark /></div>
        <h1>Account activeren</h1>
        <p>Welkom bij het GGTECH-platform. Maak uw account in één stap klaar voor gebruik.</p>

        {vraagCode && (
          <div className="field">
            <label htmlFor="act-code">Activeringscode</label>
            <input id="act-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="6 cijfers"
              className="code-input" value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} />
            <span className="small muted">Deze code krijgt u van de directeur.</span>
          </div>
        )}

        <div className="field">
          <label htmlFor="act-name">Volledige naam</label>
          <input id="act-name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="act-nick">Roepnaam</label>
          <input id="act-nick" maxLength={40} placeholder="Hoe wilt u genoemd worden?" value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </div>

        {vraagPersoneel && (
          <>
            <div className="field">
              <label htmlFor="act-phone">Telefoonnummer</label>
              <PhoneInput id="act-phone" value={phone} onChange={setPhone} />
            </div>
            <div className="field">
              <label htmlFor="act-addr">Adres</label>
              <input id="act-addr" autoComplete="street-address" maxLength={200} placeholder="Straat en nummer, wijk"
                value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </>
        )}

        {vraagWachtwoord && (
          <>
            <div className="field">
              <label htmlFor="act-pw">Kies een wachtwoord</label>
              <input id="act-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </div>
            <ul className="pw-checks">
              {checks.map((c) => <li key={c.text} className={c.ok ? 'ok' : ''}>{c.ok ? '✓' : '•'} {c.text}</li>)}
            </ul>
            <div className="field">
              <label htmlFor="act-pw2">Herhaal wachtwoord</label>
              <input id="act-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
          </>
        )}

        <button className="btn full" type="submit" disabled={busy}>
          <CheckCircle2 size={16} aria-hidden="true" /> {busy ? 'Bezig…' : 'Account activeren'}
        </button>
        {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
        <p className="muted small">
          Niet voor u bedoeld? <button type="button" className="link" onClick={signOut}>Uitloggen</button>
        </p>
      </form>
    </div>
  );
}