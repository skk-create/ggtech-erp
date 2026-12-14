import { useEffect, useRef, useState } from 'react';
import { Camera, KeyRound, LogOut, Pencil, Save, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { GROUPS, ROLE_LABELS, moduleByKey } from '../lib/modules';
import { Message, fmtDate } from '../components/ui';
import Avatar from '../components/Avatar';
import PhoneInput, { phoneError } from '../components/Phoneinput';

const BUCKET = 'profielfotos';
const FOTO_PX = 400;

// Foto vierkant bijsnijden (midden) en verkleinen tot 400×400 JPEG, zodat hij klein en snel blijft.
async function maakProfielfoto(file) {
  const url = window.URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new window.Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Deze foto kan niet worden gelezen. Kies een JPG- of PNG-foto.'));
      i.src = url;
    });
    const kant = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = FOTO_PX;
    canvas.height = FOTO_PX;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, (img.naturalWidth - kant) / 2, (img.naturalHeight - kant) / 2, kant, kant, 0, 0, FOTO_PX, FOTO_PX);
    return await new Promise((resolve, reject) => canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('De foto kon niet worden verwerkt.'))), 'image/jpeg', 0.86,
    ));
  } finally {
    window.URL.revokeObjectURL(url);
  }
}

export default function Profiel() {
  const { access, role, avatarUrl, refreshAccess, signOut } = useAuth();
  const uid = access?.user_id;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mijn profiel</h1>
          <p className="sub">Uw foto, naam en wachtwoord. Functie en e-mailadres wijzigt de directeur.</p>
        </div>
      </div>

      <div className="profile-layout">
        <div className="profile-main">
          <Foto uid={uid} access={access} avatarUrl={avatarUrl} onChanged={refreshAccess} />
          <Gegevens uid={uid} access={access} onChanged={refreshAccess} />
          <Wachtwoord access={access} onChanged={refreshAccess} />
        </div>
        <aside className="profile-side">
          <div className="card">
            <h2 className="section-title">Account</h2>
            <dl className="dl">
              <dt>E-mail</dt><dd>{access?.email}</dd>
              <dt>Functie</dt><dd>{ROLE_LABELS[role] ?? '—'}</dd>
            </dl>
          </div>
          <MijnToegang permissions={access?.permissions ?? {}} isDirecteur={role === 'directeur'} />
          <Uitloggen signOut={signOut} />
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
function Foto({ uid, access, avatarUrl, onChanged }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function kies(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true); setMsg(null);
    try {
      const blob = await maakProfielfoto(file);
      const path = `${uid}/${Date.now()}.jpg`;
      const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const oud = access?.avatar_path;
      const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', uid);
      if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
      if (oud) await supabase.storage.from(BUCKET).remove([oud]);
      await onChanged();
      setMsg({ kind: 'ok', text: 'Profielfoto opgeslagen.' });
    } catch (err) {
      setMsg({ kind: 'err', text: err.message || 'De foto kon niet worden opgeslagen.' });
    } finally {
      setBusy(false);
    }
  }

  async function verwijder() {
    setBusy(true); setMsg(null);
    const oud = access?.avatar_path;
    const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', uid);
    if (!error && oud) await supabase.storage.from(BUCKET).remove([oud]);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: 'Verwijderen is niet gelukt.' }); return; }
    await onChanged();
    setMsg({ kind: 'ok', text: 'Profielfoto verwijderd.' });
  }

  return (
    <section className="card profile-photo">
      <Avatar url={avatarUrl} name={access?.full_name || access?.email} size={96} />
      <div className="profile-photo-txt">
        <h2 className="section-title">Profielfoto</h2>
        <p className="small muted">Wordt rechtsboven en in het menu getoond. De foto wordt vierkant bijgesneden.</p>
        <div className="actions">
          <button className="btn secondary" onClick={() => input.current?.click()} disabled={busy}>
            <Camera size={16} /> {busy ? 'Bezig…' : access?.avatar_path ? 'Andere foto' : 'Foto kiezen'}
          </button>
          {access?.avatar_path && (
            <button className="btn secondary" onClick={verwijder} disabled={busy}><Trash2 size={15} /> Verwijderen</button>
          )}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/*" hidden onChange={kies} />
        <Message msg={msg} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
function Gegevens({ uid, access, onChanged }) {
  const [form, setForm] = useState({ full_name: '', nickname: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    setForm({ full_name: access?.full_name ?? '', nickname: access?.nickname ?? '', phone: access?.phone ?? '' });
  }, [access?.full_name, access?.nickname, access?.phone]);

  const gewijzigd = form.full_name !== (access?.full_name ?? '') || form.nickname !== (access?.nickname ?? '') || form.phone !== (access?.phone ?? '');

  async function save(e) {
    e.preventDefault();
    if (!form.full_name.trim()) { setMsg({ kind: 'err', text: 'Vul uw volledige naam in.' }); return; }
    if (phoneError(form.phone)) { setMsg({ kind: 'err', text: phoneError(form.phone) }); return; }
    setBusy(true); setMsg(null);
    const { error } = await supabase.from('profiles').update({
      full_name: form.full_name.trim(), nickname: form.nickname.trim(), phone: form.phone.trim(),
    }).eq('id', uid);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: /roepnaam/i.test(error.message) ? 'Kies een nette roepnaam.' : 'Opslaan is niet gelukt.' }); return; }
    await onChanged();
    setMsg({ kind: 'ok', text: 'Gegevens opgeslagen.' });
  }

  return (
    <section className="card">
      <h2 className="section-title"><Pencil size={15} aria-hidden="true" /> Mijn gegevens</h2>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field full"><label htmlFor="p-name">Volledige naam *</label><input id="p-name" value={form.full_name} onChange={set('full_name')} autoComplete="name" /></div>
          <div className="field">
            <label htmlFor="p-nick">Roepnaam</label>
            <input id="p-nick" value={form.nickname} onChange={set('nickname')} maxLength={40} placeholder="Bijv. Drico" />
            <span className="small muted">Zo begroet het dashboard u en zo staat u rechtsboven.</span>
          </div>
          <div className="field">
            <label htmlFor="p-phone">Telefoon</label>
            <PhoneInput id="p-phone" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
          </div>
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy || !gewijzigd}><Save size={15} /> {busy ? 'Opslaan…' : 'Opslaan'}</button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
function Wachtwoord({ access, onChanged }) {
  const [huidig, setHuidig] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const checks = [
    { ok: pw.length >= 10, text: 'Minimaal 10 tekens' },
    { ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw), text: 'Hoofdletters en kleine letters' },
    { ok: /\d/.test(pw), text: 'Minimaal één cijfer' },
  ];
  const gewijzigdOp = access?.password_changed_at;
  const verlooptOp = gewijzigdOp ? new Date(new Date(gewijzigdOp).setMonth(new Date(gewijzigdOp).getMonth() + 6)) : null;

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    if (!huidig) { setMsg({ kind: 'err', text: 'Vul uw huidige wachtwoord in.' }); return; }
    if (!checks.every((c) => c.ok)) { setMsg({ kind: 'err', text: 'Het nieuwe wachtwoord voldoet nog niet aan alle eisen.' }); return; }
    if (pw !== pw2) { setMsg({ kind: 'err', text: 'De twee nieuwe wachtwoorden zijn niet gelijk.' }); return; }
    setBusy(true);
    // Eerst controleren of het huidige wachtwoord klopt.
    const check = await supabase.auth.signInWithPassword({ email: access.email, password: huidig });
    if (check.error) { setBusy(false); setMsg({ kind: 'err', text: 'Uw huidige wachtwoord klopt niet.' }); return; }
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      setMsg({ kind: 'err', text: /same|different from the old/i.test(error.message)
        ? 'Kies een ander wachtwoord dan het huidige.'
        : /weak|pwned|leaked/i.test(error.message) ? 'Dit wachtwoord is te zwak of komt voor in gelekte lijsten. Kies een ander.' : 'Wijzigen is niet gelukt. Probeer het opnieuw.' });
      return;
    }
    setHuidig(''); setPw(''); setPw2('');
    await onChanged();
    setMsg({ kind: 'ok', text: 'Wachtwoord gewijzigd. De 6 maanden beginnen opnieuw.' });
  }

  return (
    <section className="card">
      <h2 className="section-title"><KeyRound size={15} aria-hidden="true" /> Wachtwoord wijzigen</h2>
      {gewijzigdOp && (
        <p className="small muted">Laatst gewijzigd op {fmtDate(gewijzigdOp)}; vóór {fmtDate(verlooptOp.toISOString())} moet u een nieuw wachtwoord kiezen.</p>
      )}
      <form onSubmit={save} noValidate>
        <div className="form-grid">
          <div className="field full"><label htmlFor="p-cur">Huidig wachtwoord</label><input id="p-cur" type="password" autoComplete="current-password" value={huidig} onChange={(e) => setHuidig(e.target.value)} /></div>
          <div className="field"><label htmlFor="p-new">Nieuw wachtwoord</label><input id="p-new" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
          <div className="field"><label htmlFor="p-new2">Herhaal nieuw wachtwoord</label><input id="p-new2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
        </div>
        {pw && (
          <ul className="pw-checks">
            {checks.map((c) => <li key={c.text} className={c.ok ? 'ok' : ''}>{c.ok ? '✓' : '•'} {c.text}</li>)}
          </ul>
        )}
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}><KeyRound size={15} /> {busy ? 'Bezig…' : 'Wachtwoord wijzigen'}</button>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
function MijnToegang({ permissions, isDirecteur }) {
  const rijen = GROUPS.flatMap(([, keys]) => keys).filter((k) => permissions[k] && k !== 'dashboard');
  return (
    <div className="card">
      <h2 className="section-title">Mijn toegang</h2>
      {rijen.length === 0 ? <p className="small muted">Geen onderdelen.</p> : (
        <ul className="access-list">
          {rijen.map((k) => <li key={k}>{moduleByKey[k]?.label ?? k}</li>)}
        </ul>
      )}
      {!isDirecteur && <p className="small muted">Meer toegang nodig? Vraag het de directeur.</p>}
    </div>
  );
}

function Uitloggen({ signOut }) {
  const [busy, setBusy] = useState(false);
  async function overal() {
    setBusy(true);
    await supabase.auth.signOut({ scope: 'global' });
    await signOut();
  }
  return (
    <div className="card">
      <h2 className="section-title"><LogOut size={15} aria-hidden="true" /> Uitloggen</h2>
      <div className="actions">
        <button className="btn secondary full" onClick={signOut}>Uitloggen op dit apparaat</button>
        <button className="btn secondary full" onClick={overal} disabled={busy}>Uitloggen op alle apparaten</button>
      </div>
      <p className="small muted">Kwijt telefoon of laptop? Log dan overal uit en wijzig uw wachtwoord.</p>
    </div>
  );
}