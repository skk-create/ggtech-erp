import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import {
  ACTIVE_PROJECT, Badge, DAY_STATUS, LEAVE_KIND, Message, Modal, addDays, dbError,
  employeeLabel, fmtDate, startOfWeek, today, weekdayShort,
} from '../components/ui';

function weekNumber(iso) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

export default function Planning() {
  const { canEdit } = useAuth();
  const mag = canEdit('planning');
  const [week, setWeek] = useState(() => startOfWeek(today()));
  const [zondag, setZondag] = useState(false);
  const [view, setView] = useState(() => (window.innerWidth < 760 ? 'dag' : 'week'));
  const [dag, setDag] = useState(today());
  const [employees, setEmployees] = useState([]);
  const [projects, setProjects] = useState([]);
  const [rows, setRows] = useState([]);
  const [leave, setLeave] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null); // { employee, date, row }

  const days = useMemo(
    () => Array.from({ length: zondag ? 7 : 6 }, (_, i) => addDays(week, i)),
    [week, zondag],
  );
  const weekEnd = addDays(week, 6);

  const load = useCallback(async () => {
    setLoading(true);
    const [e, p, pl, lv] = await Promise.all([
      supabase.from('employees').select('id, employee_number, full_name, nickname, job_title').eq('active', true).order('full_name'),
      supabase.from('projects').select('id, code, name, status').order('code'),
      supabase.from('planning').select('*').gte('plan_date', week).lte('plan_date', weekEnd),
      supabase.from('leave').select('employee_id, kind, start_date, end_date').lte('start_date', weekEnd).gte('end_date', week),
    ]);
    if (e.error || pl.error) setMsg({ kind: 'err', text: 'De planning kon niet worden geladen.' });
    setEmployees(e.data ?? []);
    setProjects(p.data ?? []);
    setRows(pl.data ?? []);
    setLeave(lv.data ?? []);
    setLoading(false);
  }, [week, weekEnd]);

  useEffect(() => { load(); }, [load]);

  // Dagkeuze binnen de getoonde week houden.
  useEffect(() => {
    if (!days.includes(dag)) setDag(days.includes(today()) ? today() : days[0]);
  }, [days, dag]);

  const projectById = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p])), [projects]);
  const cell = useMemo(() => {
    const m = {};
    rows.forEach((r) => { m[`${r.employee_id}|${r.plan_date}`] = r; });
    return m;
  }, [rows]);
  const leaveOn = (empId, date) => leave.find((l) => l.employee_id === empId && l.start_date <= date && l.end_date >= date);

  const perDag = useMemo(() => {
    const m = {};
    days.forEach((d) => { m[d] = rows.filter((r) => r.plan_date === d && r.status === 'aanwezig').length; });
    return m;
  }, [rows, days]);

  async function vorigeWeekOvernemen() {
    setMsg(null);
    const vorige = addDays(week, -7);
    const { data, error } = await supabase.from('planning').select('employee_id, project_id, status, note, plan_date')
      .gte('plan_date', vorige).lte('plan_date', addDays(vorige, 6));
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    const nieuw = (data ?? [])
      .map((r) => ({ ...r, plan_date: addDays(r.plan_date, 7) }))
      .filter((r) => !cell[`${r.employee_id}|${r.plan_date}`] && (zondag || days.includes(r.plan_date)) && r.status === 'aanwezig');
    if (nieuw.length === 0) { setMsg({ kind: 'ok', text: 'Er was niets over te nemen: vorige week is leeg of deze week is al ingevuld.' }); return; }
    const { error: e2 } = await supabase.from('planning').upsert(nieuw, { onConflict: 'employee_id,plan_date', ignoreDuplicates: true });
    if (e2) { setMsg({ kind: 'err', text: dbError(e2) }); return; }
    setMsg({ kind: 'ok', text: `${nieuw.length} regels van vorige week overgenomen in lege vakken.` });
    load();
  }

  const vak = (emp, date) => {
    const r = cell[`${emp.id}|${date}`];
    const l = leaveOn(emp.id, date);
    const p = r?.project_id ? projectById[r.project_id] : null;
    const inhoud = r ? (
      <>
        {r.status === 'aanwezig'
          ? (p ? <span className="pl-proj" title={p.name}><strong>{p.code}</strong> {p.name}</span> : <Badge tone="lime">Aan het werk</Badge>)
          : <Badge tone={DAY_STATUS[r.status].tone}>{DAY_STATUS[r.status].label}</Badge>}
        {r.note && <span className="pl-note">{r.note}</span>}
      </>
    ) : l ? (
      <span className="pl-leave"><Badge tone={LEAVE_KIND[l.kind].tone}>{LEAVE_KIND[l.kind].label}</Badge></span>
    ) : (
      <span className="pl-empty">{mag ? '+' : ''}</span>
    );
    if (!mag) return <div className="pl-cell">{inhoud}</div>;
    return (
      <button type="button" className={`pl-cell${r ? ' filled' : ''}`} onClick={() => setEdit({ employee: emp, date, row: r ?? null, leave: l })}
        aria-label={`${emp.full_name}, ${weekdayShort(date)}`}>
        {inhoud}
      </button>
    );
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Planning</h1>
          <p className="sub"></p>
        </div>
        {mag && (
          <div className="actions">
            <button className="btn secondary" onClick={vorigeWeekOvernemen}><Copy size={16} /> Vorige week overnemen</button>
          </div>
        )}
      </div>

      <div className="toolbar pl-toolbar">
        <div className="pl-weeknav">
          <button className="icon-btn" onClick={() => setWeek(addDays(week, -7))} aria-label="Vorige week"><ChevronLeft size={18} /></button>
          <strong>Week {weekNumber(week)}</strong>
          <span className="muted small">{fmtDate(week)} – {fmtDate(days[days.length - 1])}</span>
          <button className="icon-btn" onClick={() => setWeek(addDays(week, 7))} aria-label="Volgende week"><ChevronRight size={18} /></button>
          <button className="btn secondary small" onClick={() => { setWeek(startOfWeek(today())); setDag(today()); }}>Vandaag</button>
        </div>
        <div className="actions">
          <label className="check"><input type="checkbox" checked={zondag} onChange={(e) => setZondag(e.target.checked)} /> Zondag tonen</label>
          <div className="seg" role="group" aria-label="Weergave">
            <button className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>Week</button>
            <button className={view === 'dag' ? 'on' : ''} onClick={() => setView('dag')}>Dag</button>
          </div>
        </div>
      </div>

      <Message msg={msg} />

      {loading ? (
        <p className="muted">Laden…</p>
      ) : employees.length === 0 ? (
        <div className="card empty-state"><p>Er zijn nog geen actieve medewerkers. Voeg ze eerst toe bij Personeel.</p></div>
      ) : view === 'week' ? (
        <div className="table-wrap">
          <table className="pl-table">
            <thead>
              <tr>
                <th className="pl-name">Medewerker</th>
                {days.map((d) => (
                  <th key={d} className={d === today() ? 'pl-today' : ''}>
                    {weekdayShort(d)}<span className="pl-count">{perDag[d]} ingepland</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td className="pl-name">
                    <strong>{employeeLabel(emp)}</strong>
                    <span className="muted small">{emp.job_title || emp.employee_number}</span>
                  </td>
                  {days.map((d) => (
                    <td key={d} className={d === today() ? 'pl-today' : ''}>{vak(emp, d)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="pl-days" role="tablist">
            {days.map((d) => (
              <button key={d} role="tab" aria-selected={dag === d} className={dag === d ? 'on' : ''} onClick={() => setDag(d)}>
                {weekdayShort(d)}<span>{perDag[d]}</span>
              </button>
            ))}
          </div>
          <div className="pl-daylist">
            {employees.map((emp) => (
              <div key={emp.id} className="card pl-dayrow">
                <div>
                  <strong>{employeeLabel(emp)}</strong>
                  <span className="muted small">{emp.job_title || emp.employee_number}</span>
                </div>
                {vak(emp, dag)}
              </div>
            ))}
          </div>
        </>
      )}

      {edit && (
        <PlanModal
          edit={edit}
          projects={projects}
          onClose={() => setEdit(null)}
          onSaved={() => { setEdit(null); load(); }}
        />
      )}
    </>
  );
}

function PlanModal({ edit, projects, onClose, onSaved }) {
  const { employee, date, row, leave } = edit;
  const [form, setForm] = useState({
    status: row?.status ?? (leave ? (leave.kind === 'ziek' ? 'ziek' : leave.kind === 'verlof' ? 'verlof' : 'afwezig') : 'aanwezig'),
    project_id: row?.project_id ?? '',
    note: row?.note ?? '',
  });
  const [ookDagen, setOokDagen] = useState(0); // extra opeenvolgende dagen
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const keuze = projects.filter((p) => ACTIVE_PROJECT.includes(p.status) || p.id === row?.project_id);

  async function save(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const base = {
      employee_id: employee.id,
      status: form.status,
      project_id: form.status === 'aanwezig' && form.project_id ? form.project_id : null,
      note: form.note.trim(),
    };
    const lijst = Array.from({ length: Number(ookDagen) + 1 }, (_, i) => ({ ...base, plan_date: addDays(date, i) }));
    const { error } = await supabase.from('planning').upsert(lijst, { onConflict: 'employee_id,plan_date' });
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('planning').delete().eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title={`${employee.full_name} · ${weekdayShort(date)}`} onClose={onClose}>
      <form onSubmit={save}>
        {leave && !row && (
          <p className="form-msg ok">Volgens Presentie heeft deze medewerker op deze dag {LEAVE_KIND[leave.kind].label.toLowerCase()}.</p>
        )}
        <div className="form-grid">
          <div className="field">
            <label htmlFor="pl-status">Status</label>
            <select id="pl-status" value={form.status} onChange={set('status')}>
              {Object.entries(DAY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="pl-proj">Project</label>
            <select id="pl-proj" value={form.project_id} onChange={set('project_id')} disabled={form.status !== 'aanwezig'}>
              <option value="">Geen project / werkplaats</option>
              {keuze.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </div>
          <div className="field full">
            <label htmlFor="pl-note">Opmerking voor deze medewerker</label>
            <textarea id="pl-note" value={form.note} onChange={set('note')} placeholder="Bijv. eerst materiaal ophalen bij de winkel, sleutel bij de buren" />
          </div>
          <div className="field">
            <label htmlFor="pl-dagen">Ook de volgende dagen</label>
            <select id="pl-dagen" value={ookDagen} onChange={(e) => setOokDagen(e.target.value)}>
              <option value={0}>Alleen deze dag</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>+ {n} {n === 1 ? 'dag' : 'dagen'} (t/m {fmtDate(addDays(date, n))})</option>)}
            </select>
          </div>
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
          {row && <button type="button" className="btn danger" onClick={remove} disabled={busy}><Trash2 size={15} /> Leegmaken</button>}
        </div>
      </form>
    </Modal>
  );
}