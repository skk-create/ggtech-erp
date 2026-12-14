import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Phone, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, LEAVE_KIND, Message, Modal, dbError, fmtDate, money, today } from '../components/ui';
import { ROLE_LABELS } from '../lib/modules';

const LEEG = {
  employee_number: '', full_name: '', nickname: '', phone: '', address: '', education: '',
  job_title: '', profile_id: '', active: true, notes: '',
};
const PRIVE_LEEG = { id_number: '', bank_name: '', bank_account: '', hourly_wage: '', wage_currency: 'SRD' };

// Volgend personeelsnummer voorstellen op basis van het hoogste bestaande nummer.
function volgendNummer(rows) {
  let prefix = 'GG-';
  let max = 0;
  let width = 3;
  rows.forEach((r) => {
    const m = /^(.*?)(\d+)$/.exec(r.employee_number || '');
    if (m && Number(m[2]) >= max) { prefix = m[1]; max = Number(m[2]); width = m[2].length; }
  });
  return `${prefix}${String(max + 1).padStart(width, '0')}`;
}

export default function Personeel() {
  const { canEdit, seesPay, role } = useAuth();
  const [rows, setRows] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [wages, setWages] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('actief');
  const [open, setOpen] = useState(null); // 'nieuw' | employee

  const load = useCallback(async () => {
    setLoading(true);
    const [e, p, w] = await Promise.all([
      supabase.from('employees').select('*').order('full_name'),
      supabase.from('profiles').select('id, full_name, email, role, active').order('full_name'),
      seesPay ? supabase.from('employee_private').select('employee_id, hourly_wage, wage_currency') : Promise.resolve({ data: [] }),
    ]);
    if (e.error) setMsg({ kind: 'err', text: 'Personeel kon niet worden geladen.' });
    setRows(e.data ?? []);
    setProfiles(p.data ?? []);
    setWages(Object.fromEntries((w.data ?? []).map((x) => [x.employee_id, x])));
    setLoading(false);
  }, [seesPay]);

  useEffect(() => { load(); }, [load]);

  const profById = useMemo(() => Object.fromEntries(profiles.map((p) => [p.id, p])), [profiles]);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'actief' && !r.active) return false;
      if (filter === 'inactief' && r.active) return false;
      if (!s) return true;
      return [r.employee_number, r.full_name, r.nickname, r.job_title, r.phone].filter(Boolean).some((v) => v.toLowerCase().includes(s));
    });
  }, [rows, q, filter]);

  const geenLoon = seesPay ? rows.filter((r) => r.active && !(Number(wages[r.id]?.hourly_wage) > 0)).length : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Personeel</h1>
          <p className="sub"></p>
        </div>
        {canEdit('personeel') && (
          <button className="btn" onClick={() => setOpen('nieuw')}><Plus size={16} /> Nieuwe medewerker</button>
        )}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Actieve medewerkers</div><div className="stat-value">{rows.filter((r) => r.active).length}</div></div>
        <div className="card"><div className="stat-label">Met eigen login</div><div className="stat-value">{rows.filter((r) => r.profile_id).length}</div></div>
        {seesPay && <div className="card"><div className="stat-label">Actief zonder uurloon</div><div className={`stat-value${geenLoon ? ' warn' : ''}`}>{geenLoon}</div></div>}
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op nummer, naam, roepnaam, functie of telefoon" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek medewerker" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="actief">Actief</option>
          <option value="inactief">Niet meer in dienst</option>
          <option value="alle">Iedereen</option>
        </select>
      </div>

      <Message msg={msg} />

      {loading ? (
        <p className="muted">Laden…</p>
      ) : visible.length === 0 ? (
        <div className="card empty-state">
          <UserRound size={28} aria-hidden="true" />
          <p>{rows.length === 0 ? 'Er zijn nog geen medewerkers.' : 'Geen medewerkers gevonden.'}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="clickable">
            <thead>
              <tr>
                <th>Nr.</th><th>Naam</th><th>Functie</th><th>Telefoon</th><th>Login</th>
                {seesPay && <th className="num">Uurloon</th>}
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const prof = profById[r.profile_id];
                const w = wages[r.id];
                return (
                  <tr key={r.id} onClick={() => setOpen(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}>
                    <td><span className="pc-code">{r.employee_number}</span></td>
                    <td><strong>{r.full_name}</strong>{r.nickname && <span className="muted"> ({r.nickname})</span>}</td>
                    <td>{r.job_title || '—'}</td>
                    <td>{r.phone ? <a href={`tel:${r.phone}`} onClick={(e) => e.stopPropagation()}><Phone size={12} aria-hidden="true" /> {r.phone}</a> : '—'}</td>
                    <td>{prof ? <Badge tone="blue">{ROLE_LABELS[prof.role] ?? prof.role}</Badge> : <span className="muted">—</span>}</td>
                    {seesPay && <td className="num">{Number(w?.hourly_wage) > 0 ? money(w.hourly_wage, w.wage_currency) : <Badge tone="amber">Niet ingesteld</Badge>}</td>}
                    <td>{r.active ? <Badge tone="green">In dienst</Badge> : <Badge tone="grey">Uit dienst</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <EmployeeModal
          employee={open === 'nieuw' ? null : open}
          suggestedNumber={volgendNummer(rows)}
          profiles={profiles}
          linked={new Set(rows.filter((r) => r.profile_id && r.id !== open?.id).map((r) => r.profile_id))}
          canEdit={canEdit('personeel')}
          seesPay={seesPay}
          isDirecteur={role === 'directeur'}
          onClose={() => setOpen(null)}
          onSaved={() => { setOpen(null); load(); }}
        />
      )}
    </>
  );
}

function EmployeeModal({ employee, suggestedNumber, profiles, linked, canEdit, seesPay, isDirecteur, onClose, onSaved }) {
  const nieuw = !employee;
  const [form, setForm] = useState(() => (employee ? { ...LEEG, ...clean(employee) } : { ...LEEG, employee_number: suggestedNumber }));
  const [prive, setPrive] = useState(PRIVE_LEEG);
  const [leave, setLeave] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ro = !canEdit;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const setP = (k) => (e) => setPrive({ ...prive, [k]: e.target.value });

  useEffect(() => {
    if (!employee) return;
    (async () => {
      const [p, l] = await Promise.all([
        seesPay ? supabase.from('employee_private').select('*').eq('employee_id', employee.id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('leave').select('*').eq('employee_id', employee.id).order('start_date', { ascending: false }).limit(5),
      ]);
      if (p.data) setPrive({ ...PRIVE_LEEG, ...clean(p.data) });
      setLeave(l.data ?? []);
    })();
  }, [employee, seesPay]);

  async function save(e) {
    e.preventDefault();
    if (ro) return;
    setBusy(true); setMsg(null);
    const data = {
      employee_number: form.employee_number.trim(),
      full_name: form.full_name.trim(),
      nickname: form.nickname.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      education: form.education.trim(),
      job_title: form.job_title.trim(),
      profile_id: form.profile_id || null,
      active: form.active,
      notes: form.notes.trim(),
    };
    const res = nieuw
      ? await supabase.from('employees').insert(data).select('id').single()
      : await supabase.from('employees').update(data).eq('id', employee.id).select('id').single();
    if (res.error) {
      setBusy(false);
      const m = res.error.message || '';
      setMsg({ kind: 'err', text: /employee_number/.test(m) ? 'Dit personeelsnummer bestaat al.' : /profile_id/.test(m) ? 'Deze login is al aan een andere medewerker gekoppeld.' : dbError(res.error) });
      return;
    }
    if (seesPay) {
      const { error } = await supabase.from('employee_private').upsert({
        employee_id: res.data.id,
        id_number: prive.id_number.trim(),
        bank_name: prive.bank_name.trim(),
        bank_account: prive.bank_account.trim(),
        hourly_wage: prive.hourly_wage === '' ? null : Number(prive.hourly_wage),
        wage_currency: prive.wage_currency,
      }, { onConflict: 'employee_id' });
      if (error) { setBusy(false); setMsg({ kind: 'err', text: `Dossier opgeslagen, maar loongegevens niet: ${dbError(error)}` }); return; }
    }
    setBusy(false);
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('employees').delete().eq('id', employee.id);
    setBusy(false);
    if (error) {
      setConfirmDelete(false);
      setMsg({ kind: 'err', text: /foreign key|payslips/i.test(error.message) ? 'Deze medewerker heeft al loonstroken en kan niet worden verwijderd. Zet hem of haar op "uit dienst".' : dbError(error) });
      return;
    }
    onSaved();
  }

  const vrijeProfielen = profiles.filter((p) => !linked.has(p.id) && (p.active || p.id === form.profile_id));

  return (
    <Modal title={nieuw ? 'Nieuwe medewerker' : employee.full_name} onClose={onClose} wide>
      <form onSubmit={save}>
        <fieldset disabled={ro} className="plain">
          <div className="form-grid">
            <div className="field"><label htmlFor="e-nr">Personeelsnummer *</label><input id="e-nr" required value={form.employee_number} onChange={set('employee_number')} /></div>
            <div className="field"><label htmlFor="e-func">Functie</label><input id="e-func" value={form.job_title} onChange={set('job_title')} placeholder="Bijv. elektricien, hulpkracht, voorman" /></div>
            <div className="field"><label htmlFor="e-naam">Volledige naam *</label><input id="e-naam" required value={form.full_name} onChange={set('full_name')} /></div>
            <div className="field"><label htmlFor="e-roep">Roepnaam</label><input id="e-roep" value={form.nickname} onChange={set('nickname')} /></div>
            <div className="field"><label htmlFor="e-tel">Telefoon</label><input id="e-tel" type="tel" value={form.phone} onChange={set('phone')} /></div>
            <div className="field"><label htmlFor="e-opl">Opleiding</label><input id="e-opl" value={form.education} onChange={set('education')} placeholder="Bijv. NATIN elektrotechniek" /></div>
            <div className="field full"><label htmlFor="e-adres">Adres</label><input id="e-adres" value={form.address} onChange={set('address')} /></div>
            <div className="field">
              <label htmlFor="e-login">Gekoppelde login (optioneel)</label>
              <select id="e-login" value={form.profile_id} onChange={set('profile_id')}>
                <option value="">Geen login</option>
                {vrijeProfielen.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email} · {ROLE_LABELS[p.role] ?? p.role}</option>)}
              </select>
            </div>
            <div className="field field-end">
              <label className="check"><input type="checkbox" checked={form.active} onChange={set('active')} /> In dienst (actief)</label>
            </div>
            <div className="field full"><label htmlFor="e-notes">Notities</label><textarea id="e-notes" value={form.notes} onChange={set('notes')} /></div>
          </div>
        </fieldset>

        {seesPay && (
          <fieldset disabled={ro} className="plain private-box">
            <legend><Lock size={14} aria-hidden="true" /></legend>
            <div className="form-grid">
              <div className="field"><label htmlFor="p-id">ID-nummer</label><input id="p-id" value={prive.id_number} onChange={setP('id_number')} /></div>
              <div className="field"><label htmlFor="p-bank">Bank</label><input id="p-bank" value={prive.bank_name} onChange={setP('bank_name')} placeholder="Bijv. DSB, Hakrinbank, Finabank" /></div>
              <div className="field"><label htmlFor="p-rek">Rekeningnummer</label><input id="p-rek" value={prive.bank_account} onChange={setP('bank_account')} /></div>
              <div className="field">
                <label htmlFor="p-loon">Uurloon</label>
                <div className="input-pair">
                  <select aria-label="Valuta" value={prive.wage_currency} onChange={setP('wage_currency')}>
                    <option>SRD</option><option>USD</option><option>EUR</option>
                  </select>
                  <input id="p-loon" type="number" min="0" step="0.01" inputMode="decimal" value={prive.hourly_wage} onChange={setP('hourly_wage')} />
                </div>
              </div>
            </div>
          </fieldset>
        )}

        {!nieuw && (
          <div className="mini-section">
            <h3>Laatste verlof en ziekte</h3>
            {leave.length === 0 ? <p className="muted small">Geen verlof of ziekte geregistreerd.</p> : (
              <ul className="plain-list">
                {leave.map((l) => (
                  <li key={l.id}>
                    <Badge tone={LEAVE_KIND[l.kind].tone}>{LEAVE_KIND[l.kind].label}</Badge>{' '}
                    {fmtDate(l.start_date)}{l.end_date !== l.start_date && ` t/m ${fmtDate(l.end_date)}`}
                    {l.end_date >= today() && l.start_date <= today() && <> <Badge tone="amber">Nu</Badge></>}
                    {l.note && <span className="muted"> · {l.note}</span>}
                  </li>
                ))}
              </ul>
            )}
            <Link to="/presentie?tab=verlof" className="small">Verlof en ziekte beheren bij Presentie & loon</Link>
          </div>
        )}

        <Message msg={msg} />
        <div className="actions modal-actions">
          {!ro && <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>}
          <button type="button" className="btn secondary" onClick={onClose}>{ro ? 'Sluiten' : 'Annuleren'}</button>
          {!nieuw && isDirecteur && !confirmDelete && (
            <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Verwijderen</button>
          )}
          {confirmDelete && (
            <>
              <span className="small">Echt verwijderen? Planning en uren van deze medewerker verdwijnen ook.</span>
              <button type="button" className="btn danger" onClick={remove} disabled={busy}>Ja, verwijderen</button>
              <button type="button" className="btn secondary" onClick={() => setConfirmDelete(false)}>Nee</button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}

function clean(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v ?? '']));
}