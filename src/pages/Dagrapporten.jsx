import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ClipboardList, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { ACTIVE_PROJECT, Badge, Message, Modal, addDays, dbError, employeeLabel, fmtDate, loadLookups, today } from '../components/ui';

export default function Dagrapporten() {
  const { canEdit, access } = useAuth();
  const mag = canEdit('dagrapporten');
  const [params, setParams] = useSearchParams();
  const project = params.get('project') || '';
  const [van, setVan] = useState(() => addDays(today(), -30));
  const [tot, setTot] = useState(today());
  const [q, setQ] = useState('');
  const [alleenProblemen, setAlleenProblemen] = useState(false);
  const [rows, setRows] = useState([]);
  const [lookups, setLookups] = useState({ employees: [], projects: [] });
  const [people, setPeople] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);

  useEffect(() => {
    loadLookups(supabase).then(setLookups);
    supabase.from('profiles').select('id, full_name, email').then(({ data }) => setPeople(Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name || p.email]))));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    let qr = supabase.from('daily_reports').select('*').order('report_date', { ascending: false }).order('created_at', { ascending: false });
    if (van) qr = qr.gte('report_date', van);
    if (tot) qr = qr.lte('report_date', tot);
    if (project) qr = qr.eq('project_id', project);
    const { data, error } = await qr.limit(500);
    if (error) setMsg({ kind: 'err', text: 'Dagrapporten konden niet worden geladen.' });
    setRows(data ?? []);
    setLoading(false);
  }, [van, tot, project]);

  useEffect(() => { load(); }, [load]);

  const projById = useMemo(() => Object.fromEntries(lookups.projects.map((p) => [p.id, p])), [lookups.projects]);
  const empById = useMemo(() => Object.fromEntries(lookups.employees.map((e) => [e.id, e])), [lookups.employees]);
  const eigenMedewerker = lookups.employees.find((e) => e.profile_id && e.profile_id === access?.user_id);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (alleenProblemen && !r.issues.trim()) return false;
      if (!s) return true;
      return [r.work_done, r.issues, projById[r.project_id]?.code, projById[r.project_id]?.name, empById[r.employee_id]?.full_name]
        .filter(Boolean).some((v) => v.toLowerCase().includes(s));
    });
  }, [rows, q, alleenProblemen, projById, empById]);

  const problemen = rows.filter((r) => r.issues.trim()).length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dagrapporten</h1>
          <p className="sub"></p>
        </div>
        {mag && <button className="btn" onClick={() => setEdit('nieuw')}><Plus size={16} /> Nieuw dagrapport</button>}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Rapporten in deze periode</div><div className="stat-value">{rows.length}</div></div>
        <div className="card"><div className="stat-label">Vandaag</div><div className="stat-value">{rows.filter((r) => r.report_date === today()).length}</div></div>
        <div className="card"><div className="stat-label">Met problemen of vertraging</div><div className={`stat-value${problemen ? ' warn' : ''}`}>{problemen}</div></div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek in werkzaamheden, problemen, project of medewerker" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek dagrapport" />
        </label>
        <select value={project} onChange={(e) => setParams(e.target.value ? { project: e.target.value } : {})} aria-label="Project">
          <option value="">Alle projecten</option>
          {lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
        </select>
        <label className="inline-field">Van <input type="date" value={van} onChange={(e) => setVan(e.target.value)} /></label>
        <label className="inline-field">t/m <input type="date" value={tot} onChange={(e) => setTot(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={alleenProblemen} onChange={(e) => setAlleenProblemen(e.target.checked)} /> Alleen met problemen</label>
      </div>

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state">
          <ClipboardList size={28} aria-hidden="true" />
          <p>{rows.length === 0 ? 'Geen dagrapporten in deze periode.' : 'Geen dagrapporten gevonden met deze zoekopdracht.'}</p>
        </div>
      ) : (
        <div className="report-list">
          {visible.map((r) => {
            const p = projById[r.project_id];
            return (
              <article key={r.id} className={`card report${r.issues.trim() ? ' has-issue' : ''}`}>
                <header>
                  <div>
                    <strong>{fmtDate(r.report_date)}</strong>
                    {p && <Link to={`/projecten/${p.id}`} className="pc-code">{p.code}</Link>}
                    <span className="muted">{p?.name}</span>
                  </div>
                  <div className="actions">
                    {r.status === 'concept' && <Badge tone="amber">Concept</Badge>}
                    {mag && <button className="icon-btn" onClick={() => setEdit(r)} aria-label="Bewerken"><Pencil size={15} /></button>}
                  </div>
                </header>
                <p className="report-text">{r.work_done}</p>
                {r.issues.trim() && (
                  <p className="report-issue"><AlertTriangle size={14} aria-hidden="true" /> {r.issues}</p>
                )}
                <footer className="small muted">
                  {r.employee_id && <>Uitvoering: {empById[r.employee_id]?.full_name ?? '—'} · </>}
                  Geschreven door {people[r.author] ?? '—'}
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {edit && (
        <RapportModal
          row={edit === 'nieuw' ? null : edit}
          lookups={lookups}
          defaultProject={project}
          defaultEmployee={eigenMedewerker?.id ?? ''}
          onClose={() => setEdit(null)}
          onSaved={() => { setEdit(null); load(); }}
        />
      )}
    </>
  );
}

function RapportModal({ row, lookups, defaultProject, defaultEmployee, onClose, onSaved }) {
  const nieuw = !row;
  const [form, setForm] = useState({
    report_date: row?.report_date ?? today(),
    project_id: row?.project_id ?? defaultProject,
    employee_id: row?.employee_id ?? defaultEmployee,
    work_done: row?.work_done ?? '',
    issues: row?.issues ?? '',
    status: row?.status ?? 'ingediend',
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const projecten = lookups.projects.filter((p) => ACTIVE_PROJECT.includes(p.status) || p.id === form.project_id);

  async function save(status) {
    setMsg(null);
    if (!form.project_id) { setMsg({ kind: 'err', text: 'Kies een project.' }); return; }
    if (!form.work_done.trim()) { setMsg({ kind: 'err', text: 'Beschrijf wat er gedaan is.' }); return; }
    setBusy(true);
    const data = {
      report_date: form.report_date,
      project_id: form.project_id,
      employee_id: form.employee_id || null,
      work_done: form.work_done.trim(),
      issues: form.issues.trim(),
      status,
    };
    const { error } = nieuw
      ? await supabase.from('daily_reports').insert(data)
      : await supabase.from('daily_reports').update(data).eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('daily_reports').delete().eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title={nieuw ? 'Nieuw dagrapport' : 'Dagrapport aanpassen'} onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); save('ingediend'); }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="r-date">Datum</label><input id="r-date" type="date" required value={form.report_date} onChange={set('report_date')} /></div>
          <div className="field">
            <label htmlFor="r-proj">Project *</label>
            <select id="r-proj" required value={form.project_id} onChange={set('project_id')}>
              <option value="">Kies project</option>
              {projecten.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </div>
          <div className="field full">
            <label htmlFor="r-emp">Uitgevoerd door / ploegleider</label>
            <select id="r-emp" value={form.employee_id} onChange={set('employee_id')}>
              <option value="">Niet opgegeven</option>
              {lookups.employees.filter((e) => e.active || e.id === form.employee_id).map((e) => <option key={e.id} value={e.id}>{employeeLabel(e)}</option>)}
            </select>
          </div>
          <div className="field full">
            <label htmlFor="r-work">Wat is er gedaan? *</label>
            <textarea id="r-work" rows={5} value={form.work_done} onChange={set('work_done')} placeholder="" />
          </div>
          <div className="field full">
            <label htmlFor="r-issue">Problemen, vertraging of nodig materiaal</label>
            <textarea id="r-issue" rows={3} value={form.issues} onChange={set('issues')} placeholder="Leeg laten als alles goed ging" />
          </div>
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Indienen'}</button>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => save('concept')}>Bewaren als concept</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
          {!nieuw && !confirmDelete && <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Verwijderen</button>}
          {confirmDelete && (
            <>
              <span className="small">Zeker weten?</span>
              <button type="button" className="btn danger" onClick={remove} disabled={busy}>Ja, verwijderen</button>
              <button type="button" className="btn secondary" onClick={() => setConfirmDelete(false)}>Nee</button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}