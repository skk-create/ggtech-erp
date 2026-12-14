import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Gauge, Plus, Trash2, Truck, UserRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { DOC_KIND, DueBadge, Message, Modal, daysUntil, dbError, employeeLabel, fmtDate, loadLookups, money, today } from '../components/ui';

export default function Wagenpark() {
  const { canEdit, role } = useAuth();
  const mag = canEdit('wagenpark');
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [toonInactief, setToonInactief] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('vehicles').select('*').order('plate');
    if (error) setMsg({ kind: 'err', text: 'Voertuigen konden niet worden geladen.' });
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); loadLookups(supabase, { projects: false }).then((l) => setEmployees(l.employees)); }, [load]);

  const empById = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, e])), [employees]);
  const actief = rows.filter((r) => r.active);
  const binnen30 = (d) => d && daysUntil(d) <= 30;
  const aandacht = actief.filter((r) => binnen30(r.inspection_until) || binnen30(r.insurance_until)).length;
  const visible = toonInactief ? rows : actief;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Wagenpark</h1>
          <p className="sub"></p>
        </div>
        {mag && <button className="btn" onClick={() => setOpen('nieuw')}><Plus size={16} /> Nieuw voertuig</button>}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Voertuigen in gebruik</div><div className="stat-value">{actief.length}</div></div>
        <div className="card"><div className="stat-label">Keuring of verzekering binnen 30 dagen of verlopen</div><div className={`stat-value${aandacht ? ' warn' : ''}`}>{aandacht}</div></div>
      </div>

      {rows.some((r) => !r.active) && (
        <div className="toolbar"><label className="check"><input type="checkbox" checked={toonInactief} onChange={(e) => setToonInactief(e.target.checked)} /> Ook voertuigen die niet meer in gebruik zijn</label></div>
      )}

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state">
          <Truck size={28} aria-hidden="true" />
          <p>Er zijn nog geen voertuigen.</p>
        </div>
      ) : (
        <div className="vehicle-list">
          {visible.map((v) => (
            <button key={v.id} className={`card vehicle-card${v.active ? '' : ' dim'}`} onClick={() => setOpen(v)}>
              <div className="vc-top">
                <span className="plate">{v.plate}</span>
                <span className="muted small">{[v.make_model, v.build_year].filter(Boolean).join(' · ') || 'Merk en type onbekend'}</span>
              </div>
              <div className="vc-meta">
                <span><UserRound size={14} aria-hidden="true" /> {empById[v.driver_employee_id]?.full_name ?? 'Geen vaste bestuurder'}</span>
                <span><Gauge size={14} aria-hidden="true" /> {v.odometer_km === null ? 'km-stand onbekend' : `${v.odometer_km.toLocaleString('nl-NL')} km`}</span>
              </div>
              <div className="vc-due">
                <DueBadge date={v.inspection_until} label="Keuring" />
                <DueBadge date={v.insurance_until} label="Verzekering" />
              </div>
            </button>
          ))}
        </div>
      )}

      {open && (
        <VehicleModal
          vehicle={open === 'nieuw' ? null : open}
          employees={employees}
          mag={mag}
          isDirecteur={role === 'directeur'}
          onClose={() => setOpen(null)}
          onSaved={(close = true) => { if (close) setOpen(null); load(); }}
        />
      )}
    </>
  );
}

function VehicleModal({ vehicle, employees, mag, isDirecteur, onClose, onSaved }) {
  const { canView } = useAuth();
  const nieuw = !vehicle;
  const [form, setForm] = useState(() => ({
    plate: vehicle?.plate ?? '',
    make_model: vehicle?.make_model ?? '',
    build_year: vehicle?.build_year ?? '',
    driver_employee_id: vehicle?.driver_employee_id ?? '',
    odometer_km: vehicle?.odometer_km ?? '',
    inspection_until: vehicle?.inspection_until ?? '',
    insurance_until: vehicle?.insurance_until ?? '',
    insurer: vehicle?.insurer ?? '',
    policy_number: vehicle?.policy_number ?? '',
    active: vehicle?.active ?? true,
    notes: vehicle?.notes ?? '',
  }));
  const [tab, setTab] = useState('gegevens');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const data = {
      ...form,
      plate: form.plate.trim().toUpperCase(), make_model: form.make_model.trim(), insurer: form.insurer.trim(),
      policy_number: form.policy_number.trim(), notes: form.notes.trim(),
      build_year: form.build_year === '' ? null : Number(form.build_year),
      odometer_km: form.odometer_km === '' ? null : Number(form.odometer_km),
      driver_employee_id: form.driver_employee_id || null,
      inspection_until: form.inspection_until || null,
      insurance_until: form.insurance_until || null,
    };
    const { error } = nieuw
      ? await supabase.from('vehicles').insert(data)
      : await supabase.from('vehicles').update(data).eq('id', vehicle.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('vehicles').delete().eq('id', vehicle.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title={nieuw ? 'Nieuw voertuig' : `${vehicle.plate}${vehicle.make_model ? ` · ${vehicle.make_model}` : ''}`} onClose={onClose} wide>
      {!nieuw && (
        <div className="tabs" role="tablist">
          {[['gegevens', 'Gegevens'], ['onderhoud', 'Onderhoud en reparaties'], ...(canView('documenten') ? [['documenten', 'Documenten']] : [])].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      )}

      {tab === 'gegevens' && (
        <form onSubmit={save}>
          <fieldset disabled={!mag} className="plain">
            <div className="form-grid">
              <div className="field"><label htmlFor="v-plate">Kenteken *</label><input id="v-plate" required value={form.plate} onChange={set('plate')} placeholder="Bijv. PH-12-34" /></div>
              <div className="field"><label htmlFor="v-mm">Merk en type</label><input id="v-mm" value={form.make_model} onChange={set('make_model')} placeholder="Bijv. Toyota Hilux" /></div>
              <div className="field"><label htmlFor="v-year">Bouwjaar</label><input id="v-year" type="number" min="1950" max="2100" value={form.build_year} onChange={set('build_year')} /></div>
              <div className="field"><label htmlFor="v-km">Km-stand</label><input id="v-km" type="number" min="0" value={form.odometer_km} onChange={set('odometer_km')} /></div>
              <div className="field full">
                <label htmlFor="v-drv">Vaste bestuurder</label>
                <select id="v-drv" value={form.driver_employee_id} onChange={set('driver_employee_id')}>
                  <option value="">Geen vaste bestuurder</option>
                  {employees.filter((e) => e.active || e.id === form.driver_employee_id).map((e) => <option key={e.id} value={e.id}>{employeeLabel(e)}</option>)}
                </select>
              </div>
              <div className="field"><label htmlFor="v-insp">Keuring geldig t/m</label><input id="v-insp" type="date" value={form.inspection_until} onChange={set('inspection_until')} /></div>
              <div className="field"><label htmlFor="v-ins">Verzekering geldig t/m</label><input id="v-ins" type="date" value={form.insurance_until} onChange={set('insurance_until')} /></div>
              <div className="field"><label htmlFor="v-insurer">Verzekeraar</label><input id="v-insurer" value={form.insurer} onChange={set('insurer')} placeholder="Bijv. Assuria, Fatum, Self Reliance" /></div>
              <div className="field"><label htmlFor="v-pol">Polisnummer</label><input id="v-pol" value={form.policy_number} onChange={set('policy_number')} /></div>
              <div className="field full"><label htmlFor="v-notes">Notities</label><textarea id="v-notes" value={form.notes} onChange={set('notes')} /></div>
              <div className="field full"><label className="check"><input type="checkbox" checked={form.active} onChange={set('active')} /> Voertuig in gebruik</label></div>
            </div>
          </fieldset>
          <p className="small muted">U krijgt een melding op het dashboard 30 dagen voordat keuring of verzekering verloopt.</p>
          <Message msg={msg} />
          <div className="actions modal-actions">
            {mag && <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>}
            <button type="button" className="btn secondary" onClick={onClose}>{mag ? 'Annuleren' : 'Sluiten'}</button>
            {!nieuw && isDirecteur && !confirmDelete && <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Verwijderen</button>}
            {confirmDelete && (
              <>
                <span className="small">Ook alle onderhoud van dit voertuig verdwijnt. Zeker?</span>
                <button type="button" className="btn danger" onClick={remove} disabled={busy}>Ja, verwijderen</button>
                <button type="button" className="btn secondary" onClick={() => setConfirmDelete(false)}>Nee</button>
              </>
            )}
          </div>
        </form>
      )}

      {tab === 'onderhoud' && <Onderhoud vehicle={vehicle} mag={mag} onChanged={() => onSaved(false)} />}
      {tab === 'documenten' && <VoertuigDocumenten vehicle={vehicle} />}
    </Modal>
  );
}

function Onderhoud({ vehicle, mag, onChanged }) {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ service_date: today(), odometer_km: '', description: '', garage: '', cost: '', currency: 'SRD' });
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const load = useCallback(async () => {
    const { data } = await supabase.from('vehicle_maintenance').select('*').eq('vehicle_id', vehicle.id).order('service_date', { ascending: false });
    setRows(data ?? []);
  }, [vehicle.id]);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault();
    if (!form.description.trim()) { setMsg({ kind: 'err', text: 'Beschrijf wat er gedaan is.' }); return; }
    const { error } = await supabase.from('vehicle_maintenance').insert({
      vehicle_id: vehicle.id, service_date: form.service_date, description: form.description.trim(), garage: form.garage.trim(),
      odometer_km: form.odometer_km === '' ? null : Number(form.odometer_km),
      cost: form.cost === '' ? null : Number(form.cost), currency: form.currency,
    });
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setMsg(null);
    setForm({ ...form, odometer_km: '', description: '', garage: '', cost: '' });
    load(); onChanged();
  }
  async function remove(r) {
    const { error } = await supabase.from('vehicle_maintenance').delete().eq('id', r.id);
    if (error) setMsg({ kind: 'err', text: dbError(error) });
    load();
  }

  const jaar = String(new Date().getFullYear());
  const ditJaar = {};
  rows.filter((r) => r.service_date.startsWith(jaar) && r.cost !== null).forEach((r) => { ditJaar[r.currency] = (ditJaar[r.currency] ?? 0) + Number(r.cost); });

  return (
    <>
      <p className="small muted">Kosten dit jaar: {Object.keys(ditJaar).length ? Object.entries(ditJaar).map(([c, v]) => money(v, c)).join(' + ') : '—'}</p>
      {mag && (
        <form onSubmit={add} className="maint-form">
          <div className="form-grid">
            <div className="field"><label htmlFor="o-date">Datum</label><input id="o-date" type="date" value={form.service_date} onChange={set('service_date')} /></div>
            <div className="field"><label htmlFor="o-km">Km-stand</label><input id="o-km" type="number" min="0" value={form.odometer_km} onChange={set('odometer_km')} /></div>
            <div className="field full"><label htmlFor="o-desc">Wat is er gedaan? *</label><input id="o-desc" value={form.description} onChange={set('description')} placeholder="Bijv. olie en filters vervangen, remblokken voor" /></div>
            <div className="field"><label htmlFor="o-gar">Garage</label><input id="o-gar" value={form.garage} onChange={set('garage')} /></div>
            <div className="field">
              <label htmlFor="o-cost">Kosten</label>
              <div className="input-pair">
                <select aria-label="Valuta" value={form.currency} onChange={set('currency')}><option>SRD</option><option>USD</option><option>EUR</option></select>
                <input id="o-cost" type="number" min="0" step="0.01" value={form.cost} onChange={set('cost')} />
              </div>
            </div>
          </div>
          <Message msg={msg} />
          <div className="actions modal-actions"><button className="btn"><Plus size={15} /> Toevoegen</button></div>
        </form>
      )}
      <div className="table-wrap">
        <table className="compact">
          <thead><tr><th>Datum</th><th className="num">Km</th><th>Omschrijving</th><th>Garage</th><th className="num">Kosten</th>{mag && <th />}</tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="muted">Nog geen onderhoud vastgelegd.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{fmtDate(r.service_date)}</td>
                <td className="num">{r.odometer_km === null ? '—' : r.odometer_km.toLocaleString('nl-NL')}</td>
                <td>{r.description}</td>
                <td>{r.garage || '—'}</td>
                <td className="num">{r.cost === null ? '—' : money(r.cost, r.currency)}</td>
                {mag && <td className="num"><button className="icon-btn" onClick={() => remove(r)} aria-label="Verwijderen"><Trash2 size={15} /></button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function VoertuigDocumenten({ vehicle }) {
  const [docs, setDocs] = useState(null);
  useEffect(() => {
    supabase.from('documents').select('id, kind, title, created_at').eq('vehicle_id', vehicle.id).order('created_at', { ascending: false })
      .then(({ data }) => setDocs(data ?? []));
  }, [vehicle.id]);
  if (docs === null) return <p className="muted small">Laden…</p>;
  return (
    <>
      {docs.length === 0 ? <p className="muted small">Nog geen documenten bij dit voertuig (bijv. keuringsrapport of polis).</p> : (
        <ul className="plain-list">
          {docs.map((d) => <li key={d.id}><FileText size={14} aria-hidden="true" /> {d.title} <span className="muted">· {DOC_KIND[d.kind]} · {fmtDate(d.created_at)}</span></li>)}
        </ul>
      )}
      <Link to={`/documenten?voertuig=${vehicle.id}`} className="small">Naar Documenten (uploaden en bekijken)</Link>
    </>
  );
}