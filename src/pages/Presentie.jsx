import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, Lock, Pencil, Plus, Printer, RefreshCw, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import {
  ACTIVE_PROJECT, Badge, LEAVE_KIND, MAANDEN, Message, Modal, addDays, currentPayPeriod, daysBetween,
  dbError, employeeLabel, esc, fmtDate, hours, loadLookups, money, payPeriodDates, startOfWeek, today,
} from '../components/ui';

export default function Presentie() {
  const { seesPay } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'uren';
  const [lookups, setLookups] = useState({ employees: [], projects: [] });

  useEffect(() => { loadLookups(supabase).then(setLookups); }, []);

  const tabs = [['uren', 'Uren'], ['verlof', 'Verlof en ziekte']];
  if (seesPay) tabs.push(['loon', 'Uitbetaling']);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Presentie & Loon</h1>
          <p className="sub"></p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setParams({ tab: k })}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'uren' && <Uren lookups={lookups} />}
      {tab === 'verlof' && <Verlof lookups={lookups} />}
      {tab === 'loon' && seesPay && <Uitbetaling />}
    </>
  );
}

// =====================================================================
// Uren
// =====================================================================
function previousPeriod({ year, month, half }) {
  if (half === 2) return { year, month, half: 1 };
  return month === 1 ? { year: year - 1, month: 12, half: 2 } : { year, month: month - 1, half: 2 };
}

function Uren({ lookups }) {
  const { canEdit } = useAuth();
  const mag = canEdit('presentie');
  const huidige = payPeriodDates(...Object.values(currentPayPeriod()));
  const [range, setRange] = useState(huidige);
  const [emp, setEmp] = useState('');
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null); // 'nieuw' | row

  const load = useCallback(async () => {
    if (!range.start || !range.end || range.end < range.start) return;
    setLoading(true);
    let qa = supabase.from('attendance').select('*').gte('work_date', range.start).lte('work_date', range.end)
      .order('work_date', { ascending: false }).order('start_time');
    if (emp) qa = qa.eq('employee_id', emp);
    const [a, s] = await Promise.all([qa, supabase.rpc('hours_summary', { p_start: range.start, p_end: range.end })]);
    if (a.error || s.error) setMsg({ kind: 'err', text: 'De uren konden niet worden geladen.' });
    setRows(a.data ?? []);
    setSummary(s.data ?? []);
    setLoading(false);
  }, [range, emp]);

  useEffect(() => { load(); }, [load]);

  const empById = useMemo(() => Object.fromEntries(lookups.employees.map((e) => [e.id, e])), [lookups.employees]);
  const projById = useMemo(() => Object.fromEntries(lookups.projects.map((p) => [p.id, p])), [lookups.projects]);

  const sumRows = summary.filter((s) => (!emp || s.employee_id === emp));
  const totaal = sumRows.reduce((t, s) => ({ uren: t.uren + Number(s.hours), dagen: t.dagen + s.days }), { uren: 0, dagen: 0 });

  const prev = payPeriodDates(...Object.values(previousPeriod(currentPayPeriod())));
  const wk = startOfWeek(today());

  return (
    <>
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Snelle periode">
          <button className={range.start === huidige.start && range.end === huidige.end ? 'on' : ''} onClick={() => setRange(huidige)}>Deze loonperiode</button>
          <button className={range.start === prev.start && range.end === prev.end ? 'on' : ''} onClick={() => setRange(prev)}>Vorige loonperiode</button>
          <button className={range.start === wk && range.end === addDays(wk, 6) ? 'on' : ''} onClick={() => setRange({ start: wk, end: addDays(wk, 6) })}>Deze week</button>
        </div>
        <label className="inline-field">Van <input type="date" value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })} /></label>
        <label className="inline-field">t/m <input type="date" value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })} /></label>
        <select value={emp} onChange={(e) => setEmp(e.target.value)} aria-label="Medewerker">
          <option value="">Alle medewerkers</option>
          {lookups.employees.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{employeeLabel(e)}</option>)}
        </select>
        {mag && <button className="btn" onClick={() => setEdit('nieuw')}><Plus size={16} /> Uren invoeren</button>}
      </div>

      <Message msg={msg} />

      <div className="stats">
        <div className="card"><div className="stat-label">Gewerkte uren</div><div className="stat-value">{hours(totaal.uren)}</div></div>
        <div className="card"><div className="stat-label">Gewerkte dagen</div><div className="stat-value">{totaal.dagen}</div></div>
        <div className="card"><div className="stat-label">Medewerkers met uren</div><div className="stat-value">{sumRows.filter((s) => s.days > 0).length}</div></div>
      </div>

      {loading ? <p className="muted">Laden…</p> : (
        <div className="two-col">
          <section>
            <h2 className="section-title">Per medewerker</h2>
            <div className="table-wrap">
              <table className="compact">
                <thead><tr><th>Medewerker</th><th className="num">Dagen</th><th className="num">Uren</th></tr></thead>
                <tbody>
                  {sumRows.length === 0 && <tr><td colSpan={3} className="muted">Geen actieve medewerkers.</td></tr>}
                  {sumRows.map((s) => (
                    <tr key={s.employee_id} className={s.days === 0 ? 'dim' : ''}>
                      <td>{s.full_name} <span className="muted small">{s.employee_number}</span></td>
                      <td className="num">{s.days}</td>
                      <td className="num"><strong>{hours(s.hours)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="section-title">Registraties</h2>
            {rows.length === 0 ? (
              <div className="card empty-state"><Clock size={26} aria-hidden="true" /><p>Geen uren in deze periode.</p></div>
            ) : (
              <div className="table-wrap">
                <table className="compact">
                  <thead>
                    <tr><th>Datum</th><th>Medewerker</th><th>Tijd</th><th className="num">Pauze</th><th className="num">Uren</th><th>Project</th>{mag && <th />}</tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>{fmtDate(r.work_date)}</td>
                        <td>{empById[r.employee_id]?.full_name ?? '—'}</td>
                        <td>{r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}</td>
                        <td className="num">{r.pause_minutes} min</td>
                        <td className="num"><strong>{hours(r.hours)}</strong></td>
                        <td>{r.project_id ? <span title={projById[r.project_id]?.name}>{projById[r.project_id]?.code}</span> : <span className="muted">—</span>}{r.note && <span className="muted small"> · {r.note}</span>}</td>
                        {mag && <td className="num"><button className="icon-btn" onClick={() => setEdit(r)} aria-label="Bewerken"><Pencil size={15} /></button></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {edit && (
        <UrenModal
          row={edit === 'nieuw' ? null : edit}
          lookups={lookups}
          onClose={() => setEdit(null)}
          onSaved={(text) => { setEdit(null); setMsg(text ? { kind: 'ok', text } : null); load(); }}
        />
      )}
    </>
  );
}

function berekenUren(start, end, pause) {
  if (!start || !end || start === end) return 0;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  let min = eh * 60 + em - (sh * 60 + sm);
  if (min < 0) min += 24 * 60;
  return Math.round(((min - Number(pause || 0)) / 60) * 100) / 100;
}

function UrenModal({ row, lookups, onClose, onSaved }) {
  const nieuw = !row;
  const [form, setForm] = useState({
    work_date: row?.work_date ?? today(),
    start_time: row?.start_time?.slice(0, 5) ?? '07:00',
    end_time: row?.end_time?.slice(0, 5) ?? '16:00',
    pause_minutes: row?.pause_minutes ?? 30,
    project_id: row?.project_id ?? '',
    note: row?.note ?? '',
  });
  const [selected, setSelected] = useState(() => new Set(row ? [row.employee_id] : []));
  const [planMap, setPlanMap] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const actief = lookups.employees.filter((e) => e.active || selected.has(e.id));
  const projecten = lookups.projects.filter((p) => ACTIVE_PROJECT.includes(p.status) || p.id === form.project_id);
  const uren = berekenUren(form.start_time, form.end_time, form.pause_minutes);

  // Planning van de gekozen dag ophalen, zodat de juiste mensen en projecten klaarstaan.
  useEffect(() => {
    if (!nieuw || !form.work_date) return;
    supabase.from('planning').select('employee_id, project_id, status').eq('plan_date', form.work_date)
      .then(({ data }) => setPlanMap(Object.fromEntries((data ?? []).map((p) => [p.employee_id, p]))));
  }, [nieuw, form.work_date]);

  const ingepland = Object.values(planMap).filter((p) => p.status === 'aanwezig').map((p) => p.employee_id);

  function toggle(id) {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSelected(s);
  }

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    if (selected.size === 0) { setMsg({ kind: 'err', text: 'Kies minstens één medewerker.' }); return; }
    if (uren <= 0) { setMsg({ kind: 'err', text: 'Controleer de tijden: er blijven geen uren over.' }); return; }
    setBusy(true);
    const base = {
      work_date: form.work_date,
      start_time: form.start_time,
      end_time: form.end_time,
      pause_minutes: Number(form.pause_minutes || 0),
      note: form.note.trim(),
    };
    let error;
    if (nieuw) {
      const lijst = [...selected].map((id) => ({
        ...base,
        employee_id: id,
        project_id: form.project_id || planMap[id]?.project_id || null,
      }));
      ({ error } = await supabase.from('attendance').insert(lijst));
    } else {
      ({ error } = await supabase.from('attendance').update({ ...base, project_id: form.project_id || null }).eq('id', row.id));
    }
    setBusy(false);
    if (error) {
      setMsg({ kind: 'err', text: /attendance_employee_id_work_date_key|duplicate key/i.test(error.message)
        ? 'Voor (een van) deze medewerkers zijn op deze datum al uren ingevoerd. Pas die regel aan in de lijst.'
        : dbError(error) });
      return;
    }
    onSaved(nieuw ? `Uren opgeslagen voor ${selected.size} ${selected.size === 1 ? 'medewerker' : 'medewerkers'}.` : null);
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('attendance').delete().eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved('Registratie verwijderd.');
  }

  return (
    <Modal title={nieuw ? 'Uren invoeren' : 'Uren aanpassen'} onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field"><label htmlFor="a-date">Datum</label><input id="a-date" type="date" required value={form.work_date} onChange={set('work_date')} /></div>
          <div className="field">
            <label htmlFor="a-proj">Project</label>
            <select id="a-proj" value={form.project_id} onChange={set('project_id')}>
              <option value="">{nieuw ? 'Volgens planning (of geen)' : 'Geen project'}</option>
              {projecten.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="a-start">Begintijd</label><input id="a-start" type="time" required value={form.start_time} onChange={set('start_time')} /></div>
          <div className="field"><label htmlFor="a-end">Eindtijd</label><input id="a-end" type="time" required value={form.end_time} onChange={set('end_time')} /></div>
          <div className="field"><label htmlFor="a-pause">Pauze (minuten)</label><input id="a-pause" type="number" min="0" max="600" step="5" value={form.pause_minutes} onChange={set('pause_minutes')} /></div>
          <div className="field field-end">
            <div className={`hours-preview${uren <= 0 ? ' bad' : ''}`}>{hours(uren)} uur{form.end_time < form.start_time && uren > 0 ? ' (over middernacht)' : ''}</div>
          </div>
          <div className="field full"><label htmlFor="a-note">Opmerking</label><input id="a-note" value={form.note} onChange={set('note')} placeholder="Bijv. later begonnen wegens regen" /></div>
        </div>

        <div className="mini-section">
          <div className="mini-head">
            <h3>{nieuw ? 'Medewerkers' : 'Medewerker'}</h3>
            {nieuw && (
              <div className="actions">
                <button type="button" className="btn secondary small" disabled={ingepland.length === 0} onClick={() => setSelected(new Set(ingepland))}>
                  Ingeplande medewerkers ({ingepland.length})
                </button>
                <button type="button" className="btn secondary small" onClick={() => setSelected(new Set())}>Niemand</button>
              </div>
            )}
          </div>
          {nieuw ? (
            <div className="check-grid">
              {actief.map((e) => (
                <label key={e.id} className={`check-tile${selected.has(e.id) ? ' on' : ''}`}>
                  <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} />
                  <span>{employeeLabel(e)}</span>
                  {planMap[e.id]?.status && planMap[e.id].status !== 'aanwezig' && <Badge tone="amber">{planMap[e.id].status}</Badge>}
                </label>
              ))}
            </div>
          ) : (
            <p><strong>{employeeLabel(lookups.employees.find((e) => e.id === row.employee_id))}</strong></p>
          )}
        </div>

        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
          {!nieuw && <button type="button" className="btn danger" onClick={remove} disabled={busy}><Trash2 size={15} /> Verwijderen</button>}
        </div>
      </form>
    </Modal>
  );
}

// =====================================================================
// Verlof en ziekte
// =====================================================================
function Verlof({ lookups }) {
  const { canEdit } = useAuth();
  const mag = canEdit('presentie') || canEdit('personeel');
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState('lopend');
  const [emp, setEmp] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('leave').select('*').order('start_date', { ascending: filter === 'lopend' });
    if (filter === 'lopend') q = q.gte('end_date', today());
    if (emp) q = q.eq('employee_id', emp);
    const { data, error } = await q.limit(300);
    if (error) setMsg({ kind: 'err', text: 'Verlof kon niet worden geladen.' });
    setRows(data ?? []);
    setLoading(false);
  }, [filter, emp]);

  useEffect(() => { load(); }, [load]);

  const empById = useMemo(() => Object.fromEntries(lookups.employees.map((e) => [e.id, e])), [lookups.employees]);
  const nu = rows.filter((r) => r.start_date <= today() && r.end_date >= today());

  return (
    <>
      <div className="toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="lopend">Lopend en gepland</option>
          <option value="alle">Alles (ook verleden)</option>
        </select>
        <select value={emp} onChange={(e) => setEmp(e.target.value)} aria-label="Medewerker">
          <option value="">Alle medewerkers</option>
          {lookups.employees.map((e) => <option key={e.id} value={e.id}>{employeeLabel(e)}</option>)}
        </select>
        <span className="spacer" />
        {mag && <button className="btn" onClick={() => setEdit('nieuw')}><Plus size={16} /> Verlof of ziekte melden</button>}
      </div>

      <Message msg={msg} />

      <div className="stats">
        <div className="card"><div className="stat-label">Vandaag met verlof</div><div className="stat-value">{nu.filter((r) => r.kind === 'verlof').length}</div></div>
        <div className="card"><div className="stat-label">Vandaag ziek</div><div className={`stat-value${nu.some((r) => r.kind === 'ziek') ? ' warn' : ''}`}>{nu.filter((r) => r.kind === 'ziek').length}</div></div>
      </div>

      {loading ? <p className="muted">Laden…</p> : rows.length === 0 ? (
        <div className="card empty-state"><p>Geen verlof of ziekte {filter === 'lopend' ? 'lopend of gepland' : 'geregistreerd'}.</p></div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Medewerker</th><th>Soort</th><th>Van</th><th>T/m</th><th className="num">Dagen</th><th>Opmerking</th>{mag && <th />}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><strong>{empById[r.employee_id]?.full_name ?? '—'}</strong></td>
                  <td><Badge tone={LEAVE_KIND[r.kind].tone}>{LEAVE_KIND[r.kind].label}</Badge>{r.start_date <= today() && r.end_date >= today() && <> <Badge tone="amber">Nu</Badge></>}</td>
                  <td>{fmtDate(r.start_date)}</td>
                  <td>{fmtDate(r.end_date)}</td>
                  <td className="num">{daysBetween(r.start_date, r.end_date)}</td>
                  <td>{r.note || <span className="muted">—</span>}</td>
                  {mag && <td className="num"><button className="icon-btn" onClick={() => setEdit(r)} aria-label="Bewerken"><Pencil size={15} /></button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <VerlofModal
          row={edit === 'nieuw' ? null : edit}
          lookups={lookups}
          onClose={() => setEdit(null)}
          onSaved={(text) => { setEdit(null); setMsg(text ? { kind: 'ok', text } : null); load(); }}
        />
      )}
    </>
  );
}

function VerlofModal({ row, lookups, onClose, onSaved }) {
  const { canEdit } = useAuth();
  const nieuw = !row;
  const [form, setForm] = useState({
    employee_id: row?.employee_id ?? '',
    kind: row?.kind ?? 'verlof',
    start_date: row?.start_date ?? today(),
    end_date: row?.end_date ?? today(),
    note: row?.note ?? '',
  });
  const [planning, setPlanning] = useState(canEdit('planning'));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    if (form.end_date < form.start_date) { setMsg({ kind: 'err', text: 'De einddatum ligt vóór de begindatum.' }); return; }
    const n = daysBetween(form.start_date, form.end_date);
    if (planning && n > 62) { setMsg({ kind: 'err', text: 'Voor meer dan 2 maanden zetten we het niet in de planning. Zet het vinkje uit of kies een kortere periode.' }); return; }
    setBusy(true);
    const data = { ...form, note: form.note.trim() };
    const { error } = nieuw
      ? await supabase.from('leave').insert(data)
      : await supabase.from('leave').update(data).eq('id', row.id);
    if (error) { setBusy(false); setMsg({ kind: 'err', text: dbError(error) }); return; }

    if (planning) {
      const status = form.kind === 'overig' ? 'afwezig' : form.kind;
      const lijst = Array.from({ length: n }, (_, i) => ({
        employee_id: form.employee_id, plan_date: addDays(form.start_date, i), status, project_id: null, note: form.note.trim(),
      }));
      const { error: e2 } = await supabase.from('planning').upsert(lijst, { onConflict: 'employee_id,plan_date' });
      if (e2) { setBusy(false); setMsg({ kind: 'err', text: `Opgeslagen, maar de planning kon niet worden bijgewerkt: ${dbError(e2)}` }); return; }
    }
    setBusy(false);
    onSaved(planning ? 'Opgeslagen en in de planning gezet.' : 'Opgeslagen.');
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('leave').delete().eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved('Verwijderd. Controleer zo nodig de planning van die dagen.');
  }

  return (
    <Modal title={nieuw ? 'Verlof of ziekte melden' : 'Verlof of ziekte aanpassen'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field full">
            <label htmlFor="l-emp">Medewerker *</label>
            <select id="l-emp" required value={form.employee_id} onChange={set('employee_id')}>
              <option value="">Kies medewerker</option>
              {lookups.employees.filter((e) => e.active || e.id === form.employee_id).map((e) => <option key={e.id} value={e.id}>{employeeLabel(e)}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="l-kind">Soort</label>
            <select id="l-kind" value={form.kind} onChange={set('kind')}>
              {Object.entries(LEAVE_KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div className="field field-end"><span className="muted small">{form.end_date >= form.start_date ? `${daysBetween(form.start_date, form.end_date)} dag(en)` : ''}</span></div>
          <div className="field"><label htmlFor="l-start">Van</label><input id="l-start" type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value, end_date: form.end_date < e.target.value ? e.target.value : form.end_date })} /></div>
          <div className="field"><label htmlFor="l-end">T/m</label><input id="l-end" type="date" required min={form.start_date} value={form.end_date} onChange={set('end_date')} /></div>
          <div className="field full"><label htmlFor="l-note">Opmerking</label><input id="l-note" value={form.note} onChange={set('note')} placeholder="Bijv. briefje dokter ontvangen" /></div>
          {canEdit('planning') && (
            <div className="field full">
              <label className="check"><input type="checkbox" checked={planning} onChange={(e) => setPlanning(e.target.checked)} /> Ook in de planning zetten (overschrijft die dagen)</label>
            </div>
          )}
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
          {!nieuw && <button type="button" className="btn danger" onClick={remove} disabled={busy}><Trash2 size={15} /> Verwijderen</button>}
        </div>
      </form>
    </Modal>
  );
}


function totalsPerCurrency(list) {
  const t = {};
  list.forEach((r) => { t[r.currency] = (t[r.currency] ?? 0) + Number(r.amount); });
  return t;
}

function Uitbetaling() {
  const { canEdit } = useAuth();
  const mag = canEdit('presentie');
  const [period, setPeriod] = useState(currentPayPeriod);
  const [runs, setRuns] = useState([]);
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [confirmFinal, setConfirmFinal] = useState(false);

  const dates = payPeriodDates(period.year, period.month, period.half);
  const run = runs.find((r) => r.period_start === dates.start && r.period_end === dates.end);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: rr } = await supabase.from('payroll_runs').select('*').order('period_start', { ascending: false });
    setRuns(rr ?? []);
    const d = payPeriodDates(period.year, period.month, period.half);
    const huidig = (rr ?? []).find((r) => r.period_start === d.start && r.period_end === d.end);
    if (huidig) {
      const { data, error } = await supabase.from('payslips')
        .select('*, employees(full_name, employee_number, job_title)').eq('run_id', huidig.id);
      if (error) setMsg({ kind: 'err', text: dbError(error) });
      setLines((data ?? []).map((p) => ({ ...p, full_name: p.employees?.full_name, employee_number: p.employees?.employee_number }))
        .sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? '')));
    } else {
      const { data, error } = await supabase.rpc('payroll_calculate', { p_start: d.start, p_end: d.end });
      if (error) setMsg({ kind: 'err', text: dbError(error) });
      setLines((data ?? []).filter((x) => Number(x.hours) > 0));
    }
    setLoading(false);
  }, [period]);

  useEffect(() => { load(); setConfirmFinal(false); }, [load]);

  async function maakRun() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('create_payroll_run', { p_year: period.year, p_month: period.month, p_half: period.half });
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setMsg({ kind: 'ok', text: run ? 'Loonrun opnieuw berekend met de laatste uren en uurlonen.' : 'Loonrun aangemaakt als concept. Controleer de bedragen en maak hem daarna definitief.' });
    load();
  }

  async function maakDefinitief() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('finalize_payroll_run', { p_run_id: run.id });
    setBusy(false); setConfirmFinal(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setMsg({ kind: 'ok', text: 'Loonrun is definitief. De bedragen liggen nu vast.' });
    load();
  }

  const totals = totalsPerCurrency(lines);
  const zonderLoon = lines.filter((l) => !(Number(l.hourly_wage) > 0));
  const jaren = [period.year - 1, period.year, period.year + 1];

  return (
    <>
      <div className="toolbar">
        <select value={period.half} onChange={(e) => setPeriod({ ...period, half: Number(e.target.value) })} aria-label="Helft">
          <option value={1}>1 t/m 15 (uitbetaling de 15e)</option>
          <option value={2}>16 t/m einde maand (uitbetaling laatste dag)</option>
        </select>
        <select value={period.month} onChange={(e) => setPeriod({ ...period, month: Number(e.target.value) })} aria-label="Maand">
          {MAANDEN.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={period.year} onChange={(e) => setPeriod({ ...period, year: Number(e.target.value) })} aria-label="Jaar">
          {jaren.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="spacer" />
        {run && lines.length > 0 && (
          <button className="btn secondary" onClick={() => printSlips(run, lines)}><Printer size={16} /> Alle loonstroken</button>
        )}
      </div>

      <div className="card run-card">
        <div>
          <div className="stat-label">Periode</div>
          <strong>{fmtDate(dates.start)} t/m {fmtDate(dates.end)}</strong>
          <div className="small muted">Uitbetaaldatum {fmtDate(dates.end)}</div>
        </div>
        <div>
          <div className="stat-label">Status</div>
          {!run ? <Badge tone="grey">Nog geen loonrun (voorbeeld)</Badge>
            : run.status === 'concept' ? <Badge tone="amber">Concept</Badge>
              : <Badge tone="green"><CheckCircle2 size={12} aria-hidden="true" /> Definitief op {fmtDate(run.finalized_at)}</Badge>}
        </div>
        <div>
          <div className="stat-label">Totaal uit te betalen</div>
          <strong className="run-total">{Object.keys(totals).length === 0 ? '—' : Object.entries(totals).map(([c, v]) => money(v, c)).join(' + ')}</strong>
        </div>
        {mag && (!run || run.status === 'concept') && (
          <div className="actions">
            <button className="btn" onClick={maakRun} disabled={busy || loading}>
              <RefreshCw size={15} /> {run ? 'Opnieuw berekenen' : 'Loonrun aanmaken'}
            </button>
            {run && !confirmFinal && <button className="btn secondary" onClick={() => setConfirmFinal(true)} disabled={busy}>Definitief maken</button>}
          </div>
        )}
      </div>

      {confirmFinal && (
        <div className="card confirm-box">
          <p><strong>Definitief maken?</strong> Daarna kan deze loonrun niet meer worden herberekend. Doe dit pas als alle uren van de periode kloppen.</p>
          <div className="actions">
            <button className="btn" onClick={maakDefinitief} disabled={busy}>Ja, definitief maken</button>
            <button className="btn secondary" onClick={() => setConfirmFinal(false)}>Nee</button>
          </div>
        </div>
      )}

      <Message msg={msg} />

      {zonderLoon.length > 0 && (
        <p className="form-msg err"><AlertTriangle size={14} aria-hidden="true" /> Geen uurloon ingesteld voor: {zonderLoon.map((l) => l.full_name).join(', ')}. Vul dit in bij Personeel en bereken opnieuw.</p>
      )}

      {loading ? <p className="muted">Laden…</p> : lines.length === 0 ? (
        <div className="card empty-state"><p>Geen gewerkte uren in deze periode.</p></div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Nr.</th><th>Medewerker</th><th className="num">Dagen</th><th className="num">Uren</th><th className="num">Uurloon</th><th className="num">Bedrag</th>{run && <th />}</tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.employee_id}>
                  <td><span className="pc-code">{l.employee_number}</span></td>
                  <td><strong>{l.full_name}</strong></td>
                  <td className="num">{l.days}</td>
                  <td className="num">{hours(l.hours)}</td>
                  <td className="num">{money(l.hourly_wage, l.currency)}</td>
                  <td className="num"><strong>{money(l.amount, l.currency)}</strong></td>
                  {run && <td className="num"><button className="btn secondary small" onClick={() => printSlips(run, [l])}><Printer size={13} /> Loonstrook</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!run && lines.length > 0 && <p className="muted small">Dit is een voorbeeldberekening. Maak een loonrun aan om loonstroken te kunnen afdrukken.</p>}

      {runs.length > 0 && (
        <section className="mini-section">
          <h2 className="section-title">Eerdere loonruns</h2>
          <div className="table-wrap">
            <table className="compact clickable">
              <thead><tr><th>Periode</th><th>Uitbetaaldatum</th><th>Status</th></tr></thead>
              <tbody>
                {runs.map((r) => {
                  const [y, m, d] = r.period_start.split('-').map(Number);
                  const kies = () => setPeriod({ year: y, month: m, half: d === 1 ? 1 : 2 });
                  return (
                    <tr key={r.id} onClick={kies} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && kies()} className={r.id === run?.id ? 'selected' : ''}>
                      <td>{fmtDate(r.period_start)} t/m {fmtDate(r.period_end)}</td>
                      <td>{fmtDate(r.pay_date)}</td>
                      <td>{r.status === 'definitief' ? <Badge tone="green">Definitief</Badge> : <Badge tone="amber">Concept</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

// ---------- Loonstrook afdrukken (via het afdrukvenster ook op te slaan als PDF) ----------
async function printSlips(run, lines) {
  const w = window.open('', '_blank');
  if (!w) { window.alert('Het afdrukvenster werd geblokkeerd. Sta pop-ups toe voor deze site.'); return; }
  w.document.write('<p style="font-family:sans-serif;padding:30px">Loonstroken worden klaargezet…</p>');

  const ids = lines.map((l) => l.employee_id);
  const [cs, emps, priv, att, proj] = await Promise.all([
    supabase.from('company_settings').select('*').limit(1).maybeSingle(),
    supabase.from('employees').select('id, employee_number, full_name, job_title, address').in('id', ids),
    supabase.from('employee_private').select('employee_id, id_number, bank_name, bank_account').in('employee_id', ids),
    supabase.from('attendance').select('employee_id, work_date, start_time, end_time, pause_minutes, hours, project_id')
      .in('employee_id', ids).gte('work_date', run.period_start).lte('work_date', run.period_end).order('work_date'),
    supabase.from('projects').select('id, code'),
  ]);
  const c = cs.data ?? {};
  const empById = Object.fromEntries((emps.data ?? []).map((e) => [e.id, e]));
  const privById = Object.fromEntries((priv.data ?? []).map((p) => [p.employee_id, p]));
  const projCode = Object.fromEntries((proj.data ?? []).map((p) => [p.id, p.code]));

  const slip = (l) => {
    const e = empById[l.employee_id] ?? {};
    const p = privById[l.employee_id] ?? {};
    const regels = (att.data ?? []).filter((a) => a.employee_id === l.employee_id);
    return `
      <section class="slip">
        <header>
          <div class="brand">
            <svg viewBox="462 128 350 228" aria-hidden="true"><path d="M480 222 L632 170 M512 214 V338 H764 V214 M760 210 L796 230" fill="none" stroke="#2f400c" stroke-width="18" stroke-linecap="square"/><polygon points="697,146 762,146 728,192 748,192 652,278 690,214 668,214" fill="#9dd532"/></svg>
            <div><strong>${esc(c.company_name || 'GGTECH')}</strong><br>${esc(c.address)}<br>${esc([c.phone, c.email].filter(Boolean).join(' · '))}${c.kkf_number ? `<br>KKF ${esc(c.kkf_number)}` : ''}</div>
          </div>
          <div class="title"><h1>Loonstrook</h1>${run.status === 'concept' ? '<span class="concept">CONCEPT</span>' : ''}</div>
        </header>
        <div class="grid">
          <div><span>Medewerker</span><strong>${esc(e.full_name || l.full_name)}</strong></div>
          <div><span>Personeelsnummer</span><strong>${esc(e.employee_number || l.employee_number)}</strong></div>
          <div><span>Functie</span>${esc(e.job_title || '—')}</div>
          <div><span>ID-nummer</span>${esc(p.id_number || '—')}</div>
          <div><span>Periode</span>${esc(fmtDate(run.period_start))} t/m ${esc(fmtDate(run.period_end))}</div>
          <div><span>Uitbetaaldatum</span>${esc(fmtDate(run.pay_date))}</div>
          <div><span>Bank</span>${esc(p.bank_name || '—')}</div>
          <div><span>Rekeningnummer</span>${esc(p.bank_account || '—')}</div>
        </div>
        <table>
          <thead><tr><th>Datum</th><th>Tijd</th><th class="n">Pauze</th><th>Project</th><th class="n">Uren</th></tr></thead>
          <tbody>
            ${regels.map((a) => `<tr><td>${esc(fmtDate(a.work_date))}</td><td>${a.start_time.slice(0, 5)}–${a.end_time.slice(0, 5)}</td><td class="n">${a.pause_minutes} min</td><td>${esc(projCode[a.project_id] || '—')}</td><td class="n">${esc(hours(a.hours))}</td></tr>`).join('')}
          </tbody>
        </table>
        <table class="sum">
          <tr><td>Gewerkte dagen</td><td class="n">${l.days}</td></tr>
          <tr><td>Gewerkte uren</td><td class="n">${esc(hours(l.hours))}</td></tr>
          <tr><td>Uurloon</td><td class="n">${esc(money(l.hourly_wage, l.currency))}</td></tr>
          <tr class="total"><td>Uit te betalen</td><td class="n">${esc(money(l.amount, l.currency))}</td></tr>
        </table>
        <div class="sign"><div>Voor akkoord werkgever</div><div>Voor ontvangst medewerker</div></div>
        <footer>${esc(c.footer_text || c.slogan || 'Meten is weten')}</footer>
      </section>`;
  };

  w.document.open();
  w.document.write(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Loonstroken ${esc(fmtDate(run.period_start))} – ${esc(fmtDate(run.period_end))}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: Manrope, Arial, sans-serif; color: #1d2419; font-size: 11.5px; margin: 0; }
    .bar { position: sticky; top: 0; background: #2f400c; color: #fff; padding: 10px 16px; display: flex; gap: 10px; align-items: center; }
    .bar button { background: #9dd532; color: #2f400c; border: 0; border-radius: 6px; padding: 8px 14px; font-weight: 800; cursor: pointer; }
    .slip { max-width: 760px; margin: 20px auto; padding: 0 6px; page-break-after: always; }
    .slip:last-child { page-break-after: auto; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #9dd532; padding-bottom: 12px; margin-bottom: 14px; }
    .brand { display: flex; gap: 12px; align-items: flex-start; line-height: 1.45; }
    .brand svg { width: 64px; height: 42px; }
    .title { text-align: right; }
    h1 { font-size: 22px; margin: 0; letter-spacing: .5px; }
    .concept { display: inline-block; margin-top: 6px; background: #fff3d9; color: #8b5c05; font-weight: 800; padding: 3px 8px; border-radius: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; margin-bottom: 14px; }
    .grid span { display: block; color: #68705c; font-size: 9.5px; text-transform: uppercase; letter-spacing: .6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th { text-align: left; font-size: 9.5px; text-transform: uppercase; color: #68705c; border-bottom: 1px solid #cfd5c5; padding: 5px 6px; }
    td { padding: 4px 6px; border-bottom: 1px solid #edf0e8; }
    .n { text-align: right; }
    .sum { width: 50%; margin-left: auto; }
    .sum .total td { font-weight: 800; font-size: 13px; border-top: 2px solid #1d2419; border-bottom: 0; }
    .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 36px; }
    .sign div { border-top: 1px solid #1d2419; padding-top: 6px; color: #68705c; }
    footer { margin-top: 26px; text-align: center; color: #68705c; font-size: 10px; }
    @media print { .bar { display: none; } .slip { margin: 0 auto; } }
  </style></head><body>
  <div class="bar"><button onclick="window.print()">Afdrukken / opslaan als PDF</button><span>${lines.length} loonstro${lines.length === 1 ? 'ok' : 'ken'}</span></div>
  ${lines.map(slip).join('')}
  </body></html>`);
  w.document.close();
}