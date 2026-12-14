import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Download, ImageUp, KeyRound, Pencil, RefreshCw, Send, Trash2, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { MODULES, ROLE_LABELS } from '../lib/modules';
import { Modal } from '../components/ui';
import PhoneInput, { phoneError } from '../components/PhoneInput';
import { makeXlsx } from '../lib/xlsx';

const ROLES = Object.keys(ROLE_LABELS);
const TABS = [
  ['gebruikers', 'Gebruikers'],
  ['rechten', 'Rechten'],
  ['bedrijf', 'Bedrijfsgegevens'],
  ['log', 'Activiteitenlog'],
  ['backup', 'Back-up'],
];

// Fout uit een edge function leesbaar maken, met de echte reden erbij.
async function functionError(error) {
  const ctx = error?.context;
  if (ctx && typeof ctx.json === 'function') {
    let text = '';
    try { text = await ctx.text(); } catch { /* leeg */ }
    try {
      const body = JSON.parse(text);
      if (body.error) return body.error;
      if (body.message) return `Supabase: ${body.message} (status ${ctx.status})`;
    } catch { /* geen JSON */ }
    return `Functie gaf status ${ctx.status}${text ? `: ${text.slice(0, 200)}` : ''}`;
  }
  // Geen antwoord ontvangen: netwerk, CORS, of de functie start niet op.
  return `De functie "gebruikers" kon niet worden bereikt (${error?.message || 'onbekende fout'}). `
    + 'Controleer in Supabase → Edge Functions → gebruikers → Logs, en of APP_URL klopt.';
}

export default function Beheer() {
  const [tab, setTab] = useState('gebruikers');
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Beheer</h1>
          <p className="sub">Alleen zichtbaar voor de directeur</p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'gebruikers' && <Gebruikers />}
      {tab === 'rechten' && <Rechten />}
      {tab === 'bedrijf' && <Bedrijf />}
      {tab === 'log' && <Activiteitenlog />}
      {tab === 'backup' && <Backup />}
    </>
  );
}

/* ------------------------------------------------------------------ */
function Gebruikers() {
  const { access } = useAuth();
  const [users, setUsers] = useState([]);
  const [codes, setCodes] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [edit, setEdit] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [form, setForm] = useState({ email: '', full_name: '', role: 'voorman', employee: 'nieuw' });

  const load = useCallback(async () => {
    const [{ data, error }, { data: act }, { data: emp }] = await Promise.all([
      supabase.rpc('beheer_gebruikers'),
      supabase.from('account_activations').select('user_id, code, attempts, expires_at, employee_mode, employee_id'),
      supabase.from('employees').select('id, employee_number, full_name, profile_id, active').order('full_name'),
    ]);
    if (error) setMsg({ kind: 'err', text: 'Gebruikers konden niet worden geladen.' });
    else setUsers(data);
    setCodes(Object.fromEntries((act ?? []).map((a) => [a.user_id, a])));
    setEmployees(emp ?? []);
  }, []);

  // Medewerkers zonder account (en niet al gekozen bij een openstaande uitnodiging) kunnen worden gekoppeld.
  const gereserveerd = new Set(Object.values(codes).map((a) => a.employee_id).filter(Boolean));
  const zonderAccount = employees.filter((m) => m.active && !m.profile_id && !gereserveerd.has(m.id));
  const gekoppeld = new Set(employees.map((m) => m.profile_id).filter(Boolean));

  useEffect(() => { load(); }, [load]);

  async function call(body, okText) {
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.functions.invoke('gebruikers', { body });
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: await functionError(error) }); return null; }
    setMsg({ kind: 'ok', text: typeof okText === 'function' ? okText(data) : okText });
    load();
    return data ?? {};
  }

  const codeTekst = (code) => `Activeringscode: ${code}. Geef deze code door aan de persoon (bijv. via WhatsApp of telefoon). `
    + 'Zonder deze code kan het account niet worden gebruikt.';

  async function invite(e) {
    e.preventDefault();
    const ok = await call({ action: 'invite', ...form },
      (d) => `Uitnodiging verstuurd naar ${form.email}. ${d?.code ? codeTekst(d.code) : ''}`);
    if (ok) setForm({ email: '', full_name: '', role: 'voorman', employee: 'nieuw' });
  }

  async function naarPersoneel(user) {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc('add_profile_to_personnel', { p_user_id: user.id });
    setBusy(false);
    if (error) setMsg({ kind: 'err', text: error.message });
    else setMsg({ kind: 'ok', text: `${user.full_name || user.email} staat nu in Personeel. Vul daar eventueel adres en loongegevens aan.` });
    load();
  }

  async function changeRole(user, role) {
    setMsg(null);
    const { error } = await supabase.from('profiles').update({ role }).eq('id', user.id);
    if (error) setMsg({ kind: 'err', text: error.message });
    else setMsg({ kind: 'ok', text: `${user.full_name || user.email} is nu ${ROLE_LABELS[role]}.` });
    load();
  }

  return (
    <div className="grid">
      <form className="card" onSubmit={invite}>
        <h2 className="section-title">Nieuwe gebruiker uitnodigen</h2>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="inv-name">Volledige naam</label>
            <input id="inv-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="inv-email">E-mailadres</label>
            <input id="inv-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="inv-role">Functie</label>
            <select id="inv-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="inv-emp">Personeel</label>
            <select id="inv-emp" value={form.employee} onChange={(e) => {
              const m = employees.find((x) => x.id === e.target.value);
              setForm({ ...form, employee: e.target.value, full_name: form.full_name || m?.full_name || '' });
            }}>
              <option value="nieuw">Nieuwe medewerker aanmaken</option>
              {zonderAccount.length > 0 && (
                <optgroup label="Koppelen aan bestaande medewerker">
                  {zonderAccount.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.employee_number})</option>)}
                </optgroup>
              )}
              <option value="geen">Niet in Personeel</option>
            </select>
          </div>
          <div className="field field-end">
            <button className="btn" type="submit" disabled={busy}><UserPlus size={16} /> Uitnodigen</button>
          </div>
        </div>
        <p className="muted small">
          De gebruiker krijgt een e-mail met een link. U krijgt een activeringscode.
          Met de link en de code kiest de gebruiker zijn wachtwoord.
        </p>
      </form>

      {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Naam</th><th>E-mailadres</th><th>Functie</th><th>Status</th><th>Acties</th></tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const self = u.id === access.user_id;
              const act = codes[u.id];
              const verlopen = act && new Date(act.expires_at) < new Date();
              return (
                <tr key={u.id}>
                  <td>
                    <strong>{u.full_name || '—'}</strong>{self && <span className="muted"> (u)</span>}
                    {u.nickname && <div className="small muted">Roepnaam: {u.nickname}</div>}
                    {u.phone && <div className="small muted">{u.phone}</div>}
                    {!act && !gekoppeld.has(u.id) && <div className="small muted">Niet gekoppeld aan Personeel</div>}
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <select aria-label={`Functie van ${u.full_name || u.email}`} value={u.role ?? ''} disabled={self}
                      onChange={(e) => changeRole(u, e.target.value)}>
                      {!u.role && <option value="">Geen functie</option>}
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  </td>
                  <td>
                    {!u.active ? <span className="status red">Geblokkeerd</span>
                      : act ? (
                        <div className="act-status">
                          <span className="status amber">Wacht op activering</span>
                          <span className="small">Code: <b className="act-code">{act.code}</b></span>
                          {verlopen && <span className="small warn-text">Verlopen</span>}
                          {act.attempts >= 5 && <span className="small warn-text">Te vaak fout ingevuld</span>}
                        </div>
                      ) : <span className="status green">Actief</span>}
                  </td>
                  <td>
                    <div className="actions">
                      <button className="btn secondary small" disabled={busy} onClick={() => setEdit(u)}>
                        <Pencil size={14} /> Bewerken
                      </button>
                      {!act && !gekoppeld.has(u.id) && (
                        <button className="btn secondary small" disabled={busy} onClick={() => naarPersoneel(u)}>
                          <UserPlus size={14} /> Naar Personeel
                        </button>
                      )}
                      {act && (
                        <>
                          <button className="btn secondary small" disabled={busy}
                            onClick={() => call({ action: 'new_code', user_id: u.id }, (d) => `Nieuwe code voor ${u.email}: ${d?.code}. De oude code werkt niet meer.`)}>
                            <RefreshCw size={14} /> Nieuwe code
                          </button>
                          <button className="btn secondary small" disabled={busy}
                            onClick={() => call({ action: 'reset_password', email: u.email }, `Nieuwe link verstuurd naar ${u.email}. De code blijft hetzelfde.`)}>
                            <Send size={14} /> Link opnieuw sturen
                          </button>
                        </>
                      )}
                      {!self && (
                        <>
                          {u.active ? (
                            <button className="btn secondary small" disabled={busy}
                              onClick={() => call({ action: 'block', user_id: u.id }, `${u.email} is geblokkeerd.`)}>
                              <Ban size={14} /> Blokkeren
                            </button>
                          ) : (
                            <button className="btn secondary small" disabled={busy}
                              onClick={() => call({ action: 'unblock', user_id: u.id }, `${u.email} is weer actief.`)}>
                              <CheckCircle2 size={14} /> Deblokkeren
                            </button>
                          )}
                          {!act && (
                            <button className="btn secondary small" disabled={busy}
                              onClick={() => call({ action: 'reset_password', email: u.email }, `Resetlink verstuurd naar ${u.email}.`)}>
                              <KeyRound size={14} /> Resetlink
                            </button>
                          )}
                          {confirmDelete === u.id ? (
                            <>
                              <button className="btn danger small" disabled={busy}
                                onClick={() => { setConfirmDelete(null); call({ action: 'delete', user_id: u.id }, `${u.email} is verwijderd.`); }}>
                                Zeker verwijderen
                              </button>
                              <button className="btn secondary small" onClick={() => setConfirmDelete(null)}>Annuleren</button>
                            </>
                          ) : (
                            <button className="btn danger small" disabled={busy} onClick={() => setConfirmDelete(u.id)}>
                              <Trash2 size={14} /> {act ? 'Uitnodiging intrekken' : 'Verwijderen'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {edit && (
        <GebruikerBewerken
          user={edit}
          onClose={() => setEdit(null)}
          onSaved={(text) => { setEdit(null); setMsg({ kind: 'ok', text }); load(); }}
        />
      )}
    </div>
  );
}

// Directeur past naam, roepnaam en telefoon van een account aan.
function GebruikerBewerken({ user, onClose, onSaved }) {
  const [form, setForm] = useState({ full_name: user.full_name ?? '', nickname: user.nickname ?? '', phone: user.phone ?? '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function save(e) {
    e.preventDefault();
    if (!form.full_name.trim()) { setMsg({ kind: 'err', text: 'Vul een volledige naam in.' }); return; }
    if (phoneError(form.phone)) { setMsg({ kind: 'err', text: phoneError(form.phone) }); return; }
    setBusy(true);
    const { error } = await supabase.from('profiles').update({
      full_name: form.full_name.trim(), nickname: form.nickname.trim(), phone: form.phone.trim(),
    }).eq('id', user.id);
    setBusy(false);
    if (error) {
      setMsg({ kind: 'err', text: /roepnaam/i.test(error.message) ? 'Kies een nette roepnaam.' : error.message });
      return;
    }
    onSaved(`Gegevens van ${form.full_name.trim()} opgeslagen.`);
  }

  return (
    <Modal title={`Account bewerken · ${user.email}`} onClose={onClose}>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="ed-name">Volledige naam *</label>
            <input id="ed-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="ed-nick">Roepnaam</label>
            <input id="ed-nick" maxLength={40} value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="ed-phone">Telefoon</label>
            <PhoneInput id="ed-phone" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
          </div>
        </div>
        <p className="small muted">E-mailadres en functie wijzigt u in de lijst. Het wachtwoord kiest de gebruiker zelf.</p>
        {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
const LEVEL_TEXT = { '': '– geen toegang (niet zichtbaar)', Z: 'Z · alleen inzien', B: 'B · bekijken en bewerken' };

// Rechten per functie. Wijzigingen worden eerst verzameld en pas na twee bevestigingen opgeslagen.
function Rechten() {
  const [rows, setRows] = useState([]);
  const [aantal, setAantal] = useState({});
  const [pending, setPending] = useState({}); // "rol|module" → nieuw niveau
  const [stap, setStap] = useState(0); // 0 = niets, 1 = overzicht, 2 = laatste bevestiging
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [{ data, error }, { data: prof }] = await Promise.all([
      supabase.from('role_permissions').select('role, module, level'),
      supabase.from('profiles').select('role, active'),
    ]);
    if (error) setMsg({ kind: 'err', text: 'Rechten konden niet worden geladen.' });
    else setRows(data);
    const n = {};
    for (const p of prof ?? []) if (p.active) n[p.role] = (n[p.role] ?? 0) + 1;
    setAantal(n);
  }, []);
  useEffect(() => { load(); }, [load]);

  const huidig = (role, module) => rows.find((r) => r.role === role && r.module === module)?.level ?? '';
  const sleutel = (role, module) => `${role}|${module}`;
  const waarde = (role, module) => pending[sleutel(role, module)] ?? huidig(role, module);

  function kies(role, module, level) {
    setMsg(null);
    const k = sleutel(role, module);
    setPending((p) => {
      const n = { ...p };
      if (level === huidig(role, module)) delete n[k];
      else n[k] = level;
      return n;
    });
  }

  const lijst = Object.entries(pending).map(([k, level]) => {
    const [role, module] = k.split('|');
    return { role, module, van: huidig(role, module), naar: level, label: MODULES.find((m) => m.key === module)?.label ?? module };
  }).sort((a, b) => a.role.localeCompare(b.role) || a.label.localeCompare(b.label));
  const rollen = [...new Set(lijst.map((x) => x.role))];

  async function toepassen() {
    setBusy(true);
    setMsg(null);
    const fouten = [];
    for (const x of lijst) {
      const { error } = x.naar
        ? await supabase.from('role_permissions').upsert({ role: x.role, module: x.module, level: x.naar })
        : await supabase.from('role_permissions').delete().eq('role', x.role).eq('module', x.module);
      if (error) fouten.push(`${ROLE_LABELS[x.role]} · ${x.label}: ${error.message}`);
    }
    setBusy(false);
    setStap(0);
    setPending({});
    await load();
    setMsg(fouten.length
      ? { kind: 'err', text: `Niet alles is opgeslagen: ${fouten.join('; ')}` }
      : { kind: 'ok', text: `${lijst.length} ${lijst.length === 1 ? 'wijziging' : 'wijzigingen'} opgeslagen. Gebruikers zien het binnen een minuut.` });
  }

  return (
    <div className="grid">
      <p className="muted">B = bekijken en bewerken · Z = alleen zien · – = geen toegang. De rechten van de directeur liggen vast.
        Wijzigingen worden pas opgeslagen nadat u ze twee keer bevestigt.</p>
      <p className="muted"><b>B</b>: staat in het menu en kan bewerkt worden, inclusief meldingen op het dashboard.
        <b> Z</b>: staat in het menu met een oogje; inzien kan, wijzigen niet. <b>–</b>: niet zichtbaar.
        Zo ziet bijvoorbeeld een tekenaar alleen wat voor zijn werk nodig is. Een wijziging is binnen een minuut zichtbaar bij de gebruiker.</p>
      {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
      {lijst.length > 0 && (
        <div className="card perm-bar" role="status">
          <span><strong>{lijst.length}</strong> {lijst.length === 1 ? 'wijziging' : 'wijzigingen'} nog niet opgeslagen</span>
          <div className="actions">
            <button className="btn secondary" onClick={() => setPending({})}>Annuleren</button>
            <button className="btn" onClick={() => setStap(1)}>Wijzigingen opslaan…</button>
          </div>
        </div>
      )}
      <div className="table-wrap">
        <table className="matrix">
          <thead>
            <tr><th>Module</th>{ROLES.map((r) => <th key={r}>{ROLE_LABELS[r]}</th>)}</tr>
          </thead>
          <tbody>
            {MODULES.map((m) => (
              <tr key={m.key}>
                <td><strong>{m.label}</strong></td>
                {ROLES.map((r) => (
                  <td key={r} className={pending[sleutel(r, m.key)] !== undefined ? 'perm-changed' : undefined}>
                    {r === 'directeur' ? (
                      <span className="perm B">B</span>
                    ) : (
                      <select aria-label={`${ROLE_LABELS[r]} – ${m.label}`} value={waarde(r, m.key)}
                        onChange={(e) => kies(r, m.key, e.target.value)} disabled={busy}>
                        <option value="">–</option>
                        <option value="Z">Z</option>
                        <option value="B">B</option>
                      </select>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {stap === 1 && (
        <Modal title="Wijzigingen controleren (1 van 2)" onClose={() => setStap(0)}>
          <p>Deze rechten gaan veranderen:</p>
          <ul className="perm-list">
            {lijst.map((x) => (
              <li key={`${x.role}|${x.module}`}>
                <strong>{ROLE_LABELS[x.role]} · {x.label}</strong>
                <span>{LEVEL_TEXT[x.van]} → <b>{LEVEL_TEXT[x.naar]}</b></span>
              </li>
            ))}
          </ul>
          <div className="actions modal-actions">
            <button className="btn secondary" onClick={() => setStap(0)}>Terug</button>
            <button className="btn" onClick={() => setStap(2)}>Klopt, doorgaan</button>
          </div>
        </Modal>
      )}
      {stap === 2 && (
        <Modal title="Laatste bevestiging (2 van 2)" onClose={() => !busy && setStap(0)}>
          <p>De wijzigingen gaan <strong>direct</strong> in voor iedereen met deze {rollen.length === 1 ? 'functie' : 'functies'}:</p>
          <ul className="perm-list">
            {rollen.map((r) => (
              <li key={r}><strong>{ROLE_LABELS[r]}</strong><span>{aantal[r] ?? 0} actieve {(aantal[r] ?? 0) === 1 ? 'gebruiker' : 'gebruikers'}</span></li>
            ))}
          </ul>
          <p className="small muted">Wie een onderdeel niet meer mag zien, verliest daar meteen de toegang toe. U kunt dit later altijd weer terugzetten.</p>
          <div className="actions modal-actions">
            <button className="btn secondary" onClick={() => setStap(1)} disabled={busy}>Terug</button>
            <button className="btn" onClick={toepassen} disabled={busy}>{busy ? 'Bezig…' : `Definitief toepassen (${lijst.length})`}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
const COMPANY_FIELDS = [
  ['company_name', 'Bedrijfsnaam'],
  ['short_name', 'Korte naam'],
  ['slogan', 'Slogan'],
  ['address', 'Adres'],
  ['city', 'Plaats (op offerte en factuur)'],
  ['phone', 'Telefoon'],
  ['email', 'E-mailadres'],
  ['website', 'Website'],
  ['social_media', 'Facebook / TikTok (kopregel)'],
  ['kkf_number', 'KKF-nummer'],
  ['fin_number', 'Fin.-nummer'],
  ['vat_percentage', 'BTW (%)', 'number'],
  ['bank_name', 'Bank'],
  ['bank_account', 'Rekeningnummer'],
  ['quote_validity_days', 'Geldigheid offerte (dagen)', 'number'],
  ['invoice_due_days', 'Betaaltermijn factuur (dagen)', 'number'],
];

function Bedrijf() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from('company_settings').select('*').single().then(({ data: d, error }) => {
      if (error) setMsg({ kind: 'err', text: 'Bedrijfsgegevens konden niet worden geladen.' });
      else setData(d);
    });
  }, []);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    // id, updated_at en logo_path niet meesturen; die beheert de database of het uploadscherm.
    const { id: _id, updated_at: _u, logo_path: _l, ...rest } = data;
    const { error } = await supabase.from('company_settings').update(rest).eq('id', true);
    setBusy(false);
    setMsg(error ? { kind: 'err', text: error.message } : { kind: 'ok', text: 'Bedrijfsgegevens opgeslagen.' });
  }

  if (!data) return msg ? <p className={`form-msg ${msg.kind}`}>{msg.text}</p> : <p className="muted">Laden…</p>;

  const set = (k, v) => setData({ ...data, [k]: v });
  return (
    <div className="grid">
    <LogoBeheer path={data.logo_path} onChanged={(p) => setData((d) => ({ ...d, logo_path: p }))} />
    <form className="card" onSubmit={save}>
      <p className="muted small">Deze gegevens komen op offertes, facturen en loonstroken.</p>
      <div className="form-grid">
        {COMPANY_FIELDS.map(([k, label, type]) => (
          <div className="field" key={k}>
            <label htmlFor={`c-${k}`}>{label}</label>
            <input id={`c-${k}`} type={type || 'text'} value={data[k] ?? ''}
              onChange={(e) => set(k, type === 'number' ? Number(e.target.value) : e.target.value)} />
          </div>
        ))}
        <div className="field full">
          <label htmlFor="c-terms">Betalingsvoorwaarden</label>
          <textarea id="c-terms" value={data.payment_terms} onChange={(e) => set('payment_terms', e.target.value)} />
        </div>
        <div className="field full">
          <label htmlFor="c-closing">Slottekst</label>
          <textarea id="c-closing" value={data.closing_text} onChange={(e) => set('closing_text', e.target.value)} />
        </div>
        <div className="field full">
          <label htmlFor="c-footer">Voetregel</label>
          <input id="c-footer" value={data.footer_text} onChange={(e) => set('footer_text', e.target.value)} />
        </div>
        <fieldset className="field full plain finance-keuzes">
          <legend>Financiën: wat telt mee als uitgave?</legend>
          <p className="small muted">Lonen, betaalde facturen en eigen boekingen tellen altijd mee. Zet deze alleen aan als u die kosten
            níét ook nog als boeking bij Financiën invoert; anders tellen ze dubbel.</p>
          <label className="check">
            <input type="checkbox" checked={Boolean(data.finance_include_maintenance)} onChange={(e) => set('finance_include_maintenance', e.target.checked)} />
            Onderhoud van het wagenpark (bedragen bij Wagenpark → onderhoud)
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(data.finance_include_project_costs)} onChange={(e) => set('finance_include_project_costs', e.target.checked)} />
            Losse projectkosten (bij een project → Kosten en budget)
          </label>
        </fieldset>
      </div>
      <div className="actions" style={{ marginTop: 16 }}>
        <button className="btn" type="submit" disabled={busy}>Opslaan</button>
      </div>
      {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
    </form>
    </div>
  );
}

// Eigen logo voor offertes en facturen. Zonder eigen logo gebruikt de PDF het standaardlogo.
function LogoBeheer({ path, onChanged }) {
  const [url, setUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let actief = true;
    setUrl(null);
    if (path) {
      supabase.storage.from('bedrijfslogo').createSignedUrl(path, 600).then(({ data }) => actief && setUrl(data?.signedUrl ?? null));
    }
    return () => { actief = false; };
  }, [path]);

  async function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMsg(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setMsg({ kind: 'err', text: 'Kies een PNG-, JPG- of WEBP-bestand.' });
    if (file.size > 2 * 1024 * 1024) return setMsg({ kind: 'err', text: 'Het logo mag maximaal 2 MB zijn.' });
    setBusy(true);
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const nieuw = `logo/logo-${Date.now()}.${ext}`;
    const up = await supabase.storage.from('bedrijfslogo').upload(nieuw, file, { contentType: file.type });
    if (up.error) { setBusy(false); return setMsg({ kind: 'err', text: `Uploaden mislukt: ${up.error.message}` }); }
    const { error } = await supabase.from('company_settings').update({ logo_path: nieuw }).eq('id', true);
    if (error) {
      await supabase.storage.from('bedrijfslogo').remove([nieuw]);
      setBusy(false);
      return setMsg({ kind: 'err', text: error.message });
    }
    if (path) await supabase.storage.from('bedrijfslogo').remove([path]);
    setBusy(false);
    onChanged(nieuw);
    setMsg({ kind: 'ok', text: 'Logo opgeslagen. Het staat vanaf nu op nieuwe PDF\'s van offertes en facturen.' });
  }

  async function verwijderen() {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from('company_settings').update({ logo_path: null }).eq('id', true);
    if (!error && path) await supabase.storage.from('bedrijfslogo').remove([path]);
    setBusy(false);
    if (error) return setMsg({ kind: 'err', text: error.message });
    onChanged(null);
    setMsg({ kind: 'ok', text: 'Eigen logo verwijderd. De PDF gebruikt weer het standaardlogo.' });
  }

  return (
    <div className="card logo-card">
      <h2 className="section-title">Logo op offertes en facturen</h2>
      <div className="logo-row">
        <div className="logo-preview">
          {path ? (url ? <img src={url} alt="Huidig logo" /> : <span className="small muted">Laden…</span>) : <span className="small muted">Standaardlogo (GG TECH, Meten is weten)</span>}
        </div>
        <div className="logo-actions">
          <label className={`btn secondary upload-btn${busy ? ' disabled' : ''}`}>
            <ImageUp size={15} /> {path ? 'Ander logo kiezen' : 'Eigen logo uploaden'}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} disabled={busy} hidden />
          </label>
          {path && <button type="button" className="btn secondary" onClick={verwijderen} disabled={busy}><Trash2 size={15} /> Standaardlogo gebruiken</button>}
          <span className="small muted">PNG, JPG of WEBP, maximaal 2 MB. Liefst liggend, bijvoorbeeld 900 × 300 pixels.</span>
        </div>
      </div>
      {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
const TABLE_LABELS = {
  profiles: 'Gebruikers', role_permissions: 'Rechten', company_settings: 'Bedrijfsgegevens',
  customers: 'Klanten', projects: 'Projecten', project_tasks: 'Checklist', project_costs: 'Projectkosten',
  employees: 'Personeel', employee_private: 'Loon- en bankgegevens', planning: 'Planning', attendance: 'Presentie',
  leave: 'Verlof en ziekte', payroll_runs: 'Loonruns', payslips: 'Loonstroken', daily_reports: 'Dagrapporten',
  materials: 'Materialen', stock_locations: 'Magazijnen', stock_movements: 'Voorraadboekingen', tools: 'Gereedschap',
  vehicles: 'Voertuigen', vehicle_maintenance: 'Onderhoud', documents: 'Documenten',
  quotes: 'Offertes', quote_lines: 'Offerteregels', invoices: 'Facturen', invoice_lines: 'Factuurregels',
  payments: 'Betalingen', transactions: 'Inkomsten en uitgaven',
};
const ACTION_LABELS = { INSERT: 'Toegevoegd', UPDATE: 'Gewijzigd', DELETE: 'Verwijderd' };

function changedFields(row) {
  if (row.action !== 'UPDATE' || !row.old_data || !row.new_data) return '';
  return Object.keys(row.new_data)
    .filter((k) => k !== 'updated_at' && JSON.stringify(row.old_data[k]) !== JSON.stringify(row.new_data[k]))
    .join(', ');
}

function Activiteitenlog() {
  const [rows, setRows] = useState([]);
  const [names, setNames] = useState({});
  const [usage, setUsage] = useState(null);

  useEffect(() => {
    (async () => {
      const [{ data: log }, { data: people }, { data: use }] = await Promise.all([
        supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(100),
        supabase.from('profiles').select('id, full_name, email'),
        supabase.rpc('storage_usage'),
      ]);
      setRows(log ?? []);
      setNames(Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name || p.email])));
      setUsage(use);
    })();
  }, []);

  const mb = (b) => `${(b / 1024 / 1024).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} MB`;

  return (
    <div className="grid">
      {usage && (
        <div className="stats">
          <div className="card"><div className="stat-label">Database</div><div className="stat-value">{mb(usage.database_bytes)}</div><div className="muted small">van 8 GB (Pro) of 500 MB (gratis)</div></div>
          <div className="card"><div className="stat-label">Gebruikers</div><div className="stat-value">{usage.users_active} / {usage.users_total}</div><div className="muted small">actief / totaal</div></div>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Wanneer</th><th>Wie</th><th>Onderdeel</th><th>Actie</th><th>Wat</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="empty">Nog geen activiteit.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.at).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td>{r.actor ? names[r.actor] ?? 'Onbekend' : 'Systeem'}</td>
                <td>{TABLE_LABELS[r.table_name] ?? r.table_name}</td>
                <td>{ACTION_LABELS[r.action]}</td>
                <td className="muted">{changedFields(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
// Back-up: alle gegevens in één Excel-bestand, één blad per onderdeel.
// Bestanden (foto's, PDF's) zitten er niet in; alleen hun gegevens.
const BACKUP_TABLES = [
  ['company_settings', 'id'], ['profiles', 'id'], ['role_permissions', 'role'],
  ['customers', 'id'], ['projects', 'id'], ['project_tasks', 'id'], ['project_costs', 'id'],
  ['employees', 'id'], ['employee_private', 'employee_id'], ['planning', 'id'], ['attendance', 'id'], ['leave', 'id'],
  ['payroll_runs', 'id'], ['payslips', 'id'], ['daily_reports', 'id'],
  ['materials', 'id'], ['stock_locations', 'id'], ['stock_movements', 'id'],
  ['tools', 'id'], ['vehicles', 'id'], ['vehicle_maintenance', 'id'], ['documents', 'id'],
  ['quotes', 'id'], ['quote_lines', 'id'], ['invoices', 'id'], ['invoice_lines', 'id'], ['payments', 'id'], ['transactions', 'id'],
];
const PAGE = 1000;

async function fetchAll(table, key) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select('*').order(key).range(from, from + PAGE - 1);
    if (table === 'role_permissions') q = q.order('module');
    const { data, error } = await q;
    if (error) throw new Error(`${TABLE_LABELS[table] ?? table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

function toSheet(name, rows) {
  if (!rows.length) return { name, rows: [['(leeg)']] };
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return { name, rows: [cols, ...rows.map((r) => cols.map((c) => r[c]))] };
}

function Backup() {
  const [metLog, setMetLog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voortgang, setVoortgang] = useState('');
  const [msg, setMsg] = useState(null);

  async function maak() {
    setBusy(true);
    setMsg(null);
    try {
      const lijst = metLog ? [...BACKUP_TABLES, ['audit_log', 'id']] : BACKUP_TABLES;
      const sheets = [];
      let totaal = 0;
      for (let i = 0; i < lijst.length; i += 1) {
        const [table, key] = lijst[i];
        setVoortgang(`${i + 1} van ${lijst.length}: ${TABLE_LABELS[table] ?? (table === 'audit_log' ? 'Activiteitenlog' : table)}`);
        const rows = await fetchAll(table, key);
        totaal += rows.length;
        sheets.push(toSheet(TABLE_LABELS[table] ?? (table === 'audit_log' ? 'Activiteitenlog' : table), rows));
      }
      const nu = new Date();
      const stamp = `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`;
      const blob = makeXlsx([
        { name: 'Over deze back-up', rows: [
          ['GGTECH-platform · back-up'],
          ['Gemaakt op', nu.toLocaleString('nl-NL')],
          ['Aantal regels', totaal],
          ['Let op', 'Bevat lonen, bank- en ID-gegevens. Bewaar dit bestand veilig en deel het niet.'],
          ['Niet inbegrepen', "De bestanden zelf (foto's, PDF's, documenten) en wachtwoorden."],
        ] },
        ...sheets,
      ]);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GGTECH-backup-${stamp}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 10000);
      setMsg({ kind: 'ok', text: `Back-up gedownload: ${sheets.length} bladen, ${totaal.toLocaleString('nl-NL')} regels.` });
    } catch (e) {
      setMsg({ kind: 'err', text: `Back-up mislukt: ${e.message}` });
    } finally {
      setBusy(false);
      setVoortgang('');
    }
  }

  return (
    <div className="card backup-card">
      <h2 className="section-title">Alle gegevens downloaden</h2>
      <p>Eén Excel-bestand met een blad per onderdeel: projecten, personeel, uren, voorraad, offertes, facturen, betalingen en meer.
        Handig als eigen back-up, of om gegevens in Excel te bekijken.</p>
      <ul className="small muted">
        <li>Het bestand bevat <strong>lonen, bank- en ID-gegevens</strong>. Bewaar het veilig en deel het niet.</li>
        <li>Foto&apos;s, PDF&apos;s en documenten zelf zitten er niet in, alleen hun gegevens.</li>
        <li>Koppelingen tussen bladen gaan via de kolom <code>id</code> (bijv. <code>project_id</code> in Facturen = <code>id</code> in Projecten).</li>
      </ul>
      <label className="check">
        <input type="checkbox" checked={metLog} onChange={(e) => setMetLog(e.target.checked)} disabled={busy} />
        Ook het activiteitenlog meenemen (kan groot worden)
      </label>
      <div className="actions">
        <button className="btn" onClick={maak} disabled={busy}><Download size={16} /> {busy ? 'Bezig…' : 'Back-up downloaden (.xlsx)'}</button>
        {busy && <span className="small muted">{voortgang}</span>}
      </div>
      {msg && <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>}
    </div>
  );
}