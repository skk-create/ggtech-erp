import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, CalendarDays, ChevronDown, ChevronUp, ClipboardList, Clock, ExternalLink, FileText,
  Folder, Image as ImageIcon, Pencil, Plus, Receipt, Trash2, Upload,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import ProjectForm from '../components/ProjectForm';
import {
  Badge, DOC_KIND, Message, Progress, StatusBadge, dbError, employeeLabel, fmtDate, hours, money, today,
} from '../components/ui';
import { PAY_STATUS, QUOTE_STATUS } from '../lib/orders';

const BUCKET = 'project-bestanden';

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { canEdit, canView, role } = useAuth();
  const edit = canEdit('projecten');
  const seesCosts = ['directeur', 'finance', 'admin'].includes(role);
  const isDirecteur = role === 'directeur';

  const [project, setProject] = useState(null);
  const [overview, setOverview] = useState(null);
  const [names, setNames] = useState({ customer: '', manager: '' });
  const [tab, setTab] = useState('overzicht');
  const [showForm, setShowForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [msg, setMsg] = useState(null);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    const [{ data: p, error }, { data: ov }] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).maybeSingle(),
      supabase.from('project_overview').select('*').eq('id', id).maybeSingle(),
    ]);
    if (error || !p) { setNotFound(true); return; }
    setProject(p);
    setOverview(ov);
    const [{ data: c }, { data: m }] = await Promise.all([
      p.customer_id ? supabase.from('customers').select('name').eq('id', p.customer_id).maybeSingle() : Promise.resolve({ data: null }),
      p.manager_id ? supabase.from('profiles').select('full_name, email').eq('id', p.manager_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    setNames({ customer: c?.name ?? '', manager: m?.full_name || m?.email || '' });
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function deleteProject() {
    const { error } = await supabase.from('projects').delete().eq('id', id);
    if (error) return setMsg({ kind: 'err', text: dbError(error) });
    navigate('/projecten', { replace: true });
  }

  if (notFound) {
    return (
      <div className="card empty-state">
        <p>Dit project bestaat niet (meer), of u heeft er geen toegang toe.</p>
        <Link className="btn" to="/projecten">Terug naar projecten</Link>
      </div>
    );
  }
  if (!project) return <p className="muted">Laden…</p>;

  const tabs = [['overzicht', 'Overzicht'], ['checklist', 'Checklist'], ...(seesCosts ? [['kosten', 'Kosten en budget']] : []), ['bestanden', "Foto's en werkbonnen"]];

  return (
    <>
      <Link to="/projecten" className="back-link"><ArrowLeft size={16} /> Alle projecten</Link>

      <div className="page-head">
        <div>
          <div className="pc-code">{project.code}</div>
          <h1>{project.name}</h1>
          <p className="sub">{names.customer || 'Geen klant'} · Projectleider: {names.manager || '—'}</p>
        </div>
        <div className="actions">
          {edit && <button className="btn secondary" onClick={() => setShowForm(true)}><Pencil size={15} /> Bewerken</button>}
          {isDirecteur && !confirmDelete && (
            <button className="btn danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Verwijderen</button>
          )}
          {isDirecteur && confirmDelete && (
            <>
              <button className="btn danger" onClick={deleteProject}>Ja, project en checklist verwijderen</button>
              <button className="btn secondary" onClick={() => setConfirmDelete(false)}>Annuleren</button>
            </>
          )}
        </div>
      </div>

      <Message msg={msg} />

      <div className="detail-grid">
        <div className="card">
          <dl className="dl">
            <dt>Status</dt><dd><StatusBadge status={project.status} /></dd>
            <dt>Startdatum</dt><dd>{fmtDate(project.start_date)}</dd>
            <dt>Deadline</dt>
            <dd>
              {fmtDate(project.deadline)}{' '}
              {overview?.deadline_passed && <Badge tone="red">Verstreken</Badge>}
              {overview?.deadline_soon && <Badge tone="amber">Binnen 7 dagen</Badge>}
            </dd>
            <dt>Adres</dt><dd>{project.address || '—'}</dd>
            {project.notes && (<><dt>Opmerkingen</dt><dd className="pre">{project.notes}</dd></>)}
          </dl>
        </div>
        <div className="card">
          <div className="stat-label">Voortgang</div>
          <div className="stat-value">{overview?.progress_pct ?? 0}%</div>
          <Progress value={overview?.progress_pct} />
          <p className="small muted">{overview?.tasks_done ?? 0} van {overview?.tasks_total ?? 0} taken afgerond</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === 'overzicht' && <Overzicht projectId={id} canView={canView} />}
      {tab === 'checklist' && <Checklist projectId={id} edit={edit} onChange={load} />}
      {tab === 'kosten' && seesCosts && <Kosten project={project} />}
      {tab === 'bestanden' && <Bestanden projectId={id} edit={edit} canDelete={isDirecteur} />}

      {showForm && (
        <ProjectForm project={project} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
// Alles wat aan dit project gekoppeld is, op één plek. Elk blok verschijnt alleen
// als de gebruiker dat onderdeel mag zien (de database controleert dat ook).
function Overzicht({ projectId, canView }) {
  const navigate = useNavigate();
  const zie = {
    offertes: canView('offertes'),
    facturen: canView('facturen'),
    uren: canView('presentie'),
    planning: canView('planning'),
    dagrapporten: canView('dagrapporten'),
    documenten: canView('documenten'),
  };
  const [d, setD] = useState(null);

  // Alleen de booleans als afhankelijkheid: zo wordt niet opnieuw geladen bij elke token-verversing.
  const { offertes, facturen, uren, planning, dagrapporten, documenten } = zie;
  useEffect(() => {
    let actief = true;
    const leeg = Promise.resolve({ data: [] });
    Promise.all([
      offertes ? supabase.from('quote_overview').select('id, order_number, quote_date, subject, status, currency, total')
        .eq('project_id', projectId).order('quote_date', { ascending: false }) : leeg,
      facturen ? supabase.from('invoice_overview').select('id, order_number, invoice_date, subject, pay_status, currency, total, open_amount')
        .eq('project_id', projectId).order('invoice_date', { ascending: false }) : leeg,
      uren ? supabase.from('attendance').select('id, work_date, employee_id, hours')
        .eq('project_id', projectId).order('work_date', { ascending: false }) : leeg,
      planning ? supabase.from('planning').select('id, plan_date, employee_id, note')
        .eq('project_id', projectId).gte('plan_date', today()).order('plan_date').limit(30) : leeg,
      dagrapporten ? supabase.from('daily_reports').select('id, report_date, employee_id, work_done, issues, status')
        .eq('project_id', projectId).order('report_date', { ascending: false }).limit(10) : leeg,
      documenten ? supabase.from('documents').select('id, kind, title, file_name, storage_path, created_at')
        .eq('project_id', projectId).order('created_at', { ascending: false }) : leeg,
      supabase.from('employees').select('id, full_name, nickname'),
    ]).then(([q, i, a, pl, dr, doc, emp]) => {
      if (!actief) return;
      setD({
        quotes: q.data ?? [], invoices: i.data ?? [], attendance: a.data ?? [], planning: pl.data ?? [],
        reports: dr.data ?? [], docs: doc.data ?? [],
        emp: Object.fromEntries((emp.data ?? []).map((e) => [e.id, e])),
      });
    });
    return () => { actief = false; };
  }, [projectId, offertes, facturen, uren, planning, dagrapporten, documenten]);

  if (!d) return <p className="muted">Laden…</p>;

  const naam = (id) => (d.emp[id] ? employeeLabel(d.emp[id]) : '—');
  const totaalUren = d.attendance.reduce((s, r) => s + Number(r.hours || 0), 0);
  const mensen = new Set(d.attendance.map((r) => r.employee_id)).size;
  const urenPerPersoon = Object.entries(d.attendance.reduce((acc, r) => {
    acc[r.employee_id] = (acc[r.employee_id] ?? 0) + Number(r.hours || 0);
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]);
  // Openstaand per valuta (er wordt niet omgerekend).
  const open = d.invoices.filter((r) => r.pay_status !== 'geannuleerd').reduce((acc, r) => {
    acc[r.currency] = (acc[r.currency] ?? 0) + Number(r.open_amount || 0);
    return acc;
  }, {});
  const openRegels = Object.entries(open).filter(([, v]) => v > 0);

  async function openDoc(doc) {
    const { data, error } = await supabase.storage.from('documenten').createSignedUrl(doc.storage_path, 600);
    if (!error) window.open(data.signedUrl, '_blank', 'noopener');
  }

  const rowProps = (to) => ({
    onClick: () => navigate(to), tabIndex: 0, onKeyDown: (e) => e.key === 'Enter' && navigate(to),
  });

  return (
    <div className="grid project-overview">
      <div className="kpi-grid">
        {zie.offertes && <div className="card kpi"><span className="stat-label">Offertes</span><span className="stat-value">{d.quotes.length}</span></div>}
        {zie.facturen && (
          <div className="card kpi">
            <span className="stat-label">Nog te ontvangen</span>
            {openRegels.length === 0
              ? <span className="stat-value">—</span>
              : <span className="kpi-lines">{openRegels.map(([c, v]) => <span key={c}>{money(v, c)}</span>)}</span>}
          </div>
        )}
        {zie.uren && <div className="card kpi"><span className="stat-label">Gewerkte uren</span><span className="stat-value">{hours(totaalUren)}</span><span className="small muted">{mensen} {mensen === 1 ? 'medewerker' : 'medewerkers'}</span></div>}
        {zie.planning && <div className="card kpi"><span className="stat-label">Ingepland (vanaf vandaag)</span><span className="stat-value">{d.planning.length}</span><span className="small muted">{d.planning.length === 1 ? 'werkdag' : 'werkdagen'}</span></div>}
      </div>

      {zie.offertes && (
        <section>
          <h2 className="section-title"><FileText size={15} /> Offertes</h2>
          <div className="table-wrap">
            <table className="clickable">
              <thead><tr><th>Nummer</th><th>Datum</th><th>Onderwerp</th><th>Status</th><th className="num">Totaal</th></tr></thead>
              <tbody>
                {d.quotes.length === 0 && <tr><td colSpan={5} className="empty">Nog geen offertes voor dit project.</td></tr>}
                {d.quotes.map((r) => (
                  <tr key={r.id} {...rowProps(`/offertes/${r.id}`)}>
                    <td><span className="pc-code">{r.order_number}</span></td>
                    <td>{fmtDate(r.quote_date)}</td>
                    <td>{r.subject || '—'}</td>
                    <td><Badge tone={QUOTE_STATUS[r.status]?.tone}>{QUOTE_STATUS[r.status]?.label ?? r.status}</Badge></td>
                    <td className="num">{money(r.total, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {zie.facturen && (
        <section>
          <h2 className="section-title"><Receipt size={15} /> Facturen</h2>
          <div className="table-wrap">
            <table className="clickable">
              <thead><tr><th>Nummer</th><th>Datum</th><th>Onderwerp</th><th>Status</th><th className="num">Totaal</th><th className="num">Open</th></tr></thead>
              <tbody>
                {d.invoices.length === 0 && <tr><td colSpan={6} className="empty">Nog geen facturen voor dit project.</td></tr>}
                {d.invoices.map((r) => (
                  <tr key={r.id} {...rowProps(`/facturen/${r.id}`)}>
                    <td><span className="pc-code">{r.order_number}</span></td>
                    <td>{fmtDate(r.invoice_date)}</td>
                    <td>{r.subject || '—'}</td>
                    <td><Badge tone={PAY_STATUS[r.pay_status]?.tone}>{PAY_STATUS[r.pay_status]?.label ?? r.pay_status}</Badge></td>
                    <td className="num">{money(r.total, r.currency)}</td>
                    <td className="num">{r.pay_status === 'geannuleerd' ? '—' : money(r.open_amount, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {zie.uren && (
        <section>
          <h2 className="section-title"><Clock size={15} /> Uren per medewerker</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Medewerker</th><th className="num">Uren</th></tr></thead>
              <tbody>
                {urenPerPersoon.length === 0 && <tr><td colSpan={2} className="empty">Nog geen uren op dit project geschreven. Dat doet u bij Presentie &amp; loon.</td></tr>}
                {urenPerPersoon.map(([empId, h]) => (
                  <tr key={empId}><td>{naam(empId)}</td><td className="num">{hours(h)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {zie.planning && (
        <section>
          <h2 className="section-title"><CalendarDays size={15} /> Komende planning</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Datum</th><th>Medewerker</th><th>Notitie</th></tr></thead>
              <tbody>
                {d.planning.length === 0 && <tr><td colSpan={3} className="empty">Niemand ingepland vanaf vandaag.</td></tr>}
                {d.planning.map((r) => (
                  <tr key={r.id}><td>{fmtDate(r.plan_date)}</td><td>{naam(r.employee_id)}</td><td>{r.note || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {zie.dagrapporten && (
        <section>
          <h2 className="section-title"><ClipboardList size={15} /> Laatste dagrapporten</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Datum</th><th>Door</th><th>Uitgevoerd werk</th><th>Problemen</th></tr></thead>
              <tbody>
                {d.reports.length === 0 && <tr><td colSpan={4} className="empty">Nog geen dagrapporten voor dit project.</td></tr>}
                {d.reports.map((r) => (
                  <tr key={r.id}>
                    <td>{fmtDate(r.report_date)}{r.status === 'concept' && <> <Badge tone="grey">Concept</Badge></>}</td>
                    <td>{naam(r.employee_id)}</td>
                    <td className="pre">{r.work_done}</td>
                    <td className="pre">{r.issues || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {zie.documenten && (
        <section>
          <h2 className="section-title"><Folder size={15} /> Documenten</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Titel</th><th>Soort</th><th>Toegevoegd</th><th /></tr></thead>
              <tbody>
                {d.docs.length === 0 && <tr><td colSpan={4} className="empty">Geen documenten aan dit project gekoppeld. Dat doet u bij Documenten.</td></tr>}
                {d.docs.map((r) => (
                  <tr key={r.id}>
                    <td>{r.title}</td>
                    <td>{DOC_KIND[r.kind] ?? r.kind}</td>
                    <td>{fmtDate(r.created_at)}</td>
                    <td><button className="btn secondary small" onClick={() => openDoc(r)}><ExternalLink size={14} /> Openen</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Checklist({ projectId, edit, onChange }) {
  const [tasks, setTasks] = useState([]);
  const [people, setPeople] = useState({});
  const [text, setText] = useState('');
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [{ data, error }, { data: p }] = await Promise.all([
      supabase.from('project_tasks').select('*').eq('project_id', projectId).order('position').order('created_at'),
      supabase.from('profiles').select('id, full_name, email'),
    ]);
    if (error) setMsg({ kind: 'err', text: 'De checklist kon niet worden geladen.' });
    setTasks(data ?? []);
    setPeople(Object.fromEntries((p ?? []).map((x) => [x.id, x.full_name || x.email])));
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  async function run(promise) {
    setMsg(null);
    const { error } = await promise;
    if (error) setMsg({ kind: 'err', text: dbError(error) });
    await load();
    onChange();
  }

  const toggle = (t) => run(supabase.from('project_tasks').update({ done: !t.done }).eq('id', t.id));
  const remove = (t) => run(supabase.from('project_tasks').delete().eq('id', t.id));
  const add = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const position = tasks.length ? Math.max(...tasks.map((t) => t.position)) + 1 : 0;
    run(supabase.from('project_tasks').insert({ project_id: projectId, description: text.trim(), position }));
    setText('');
  };
  async function move(index, dir) {
    const a = tasks[index];
    const b = tasks[index + dir];
    if (!a || !b) return;
    // Volgorde opnieuw nummeren zodat gelijke posities geen probleem geven.
    const ordered = [...tasks];
    ordered[index] = b;
    ordered[index + dir] = a;
    await run(Promise.all(ordered.map((t, i) => supabase.from('project_tasks').update({ position: i }).eq('id', t.id)))
      .then((res) => res.find((r) => r.error) ?? { error: null }));
  }

  return (
    <div className="card">
      <Message msg={msg} />
      {tasks.length === 0 && <p className="muted">Nog geen taken.</p>}
      <ul className="checklist">
        {tasks.map((t, i) => (
          <li key={t.id} className={t.done ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={t.done} disabled={!edit} onChange={() => toggle(t)} />
              <span>{t.description}</span>
            </label>
            {t.done && t.done_at && (
              <span className="small muted task-meta">
                {people[t.done_by] ? `${people[t.done_by]}, ` : ''}{fmtDate(t.done_at)}
              </span>
            )}
            {edit && (
              <span className="task-actions">
                <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Omhoog"><ChevronUp size={16} /></button>
                <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === tasks.length - 1} aria-label="Omlaag"><ChevronDown size={16} /></button>
                <button className="icon-btn" onClick={() => remove(t)} aria-label={`${t.description} verwijderen`}><Trash2 size={15} /></button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {edit && (
        <form className="inline-add" onSubmit={add}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Nieuwe taak toevoegen…" aria-label="Nieuwe taak" />
          <button className="btn" type="submit"><Plus size={15} /> Toevoegen</button>
        </form>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
const KOSTEN_CATEGORIEEN = ['materiaal', 'arbeid', 'transport', 'onderaanneming', 'huur', 'overig'];

function Kosten({ project }) {
  const { access } = useAuth();
  const seesPay = Boolean(access?.sees_pay);
  const [rows, setRows] = useState([]);
  const [loon, setLoon] = useState([]);
  const [status, setStatus] = useState(null);
  const [form, setForm] = useState({ cost_date: today(), category: 'materiaal', description: '', amount: '', currency: project.budget_currency });
  const [msg, setMsg] = useState(null);
  const [materiaal, setMateriaal] = useState([]);

  const load = useCallback(async () => {
    const [{ data }, { data: b }, { data: mat }, { data: l }] = await Promise.all([
      supabase.from('project_costs').select('*').eq('project_id', project.id).order('cost_date', { ascending: false }),
      supabase.rpc('project_budget_status'),
      supabase.from('project_material_usage').select('*').eq('project_id', project.id).order('code'),
      seesPay ? supabase.rpc('project_labor_cost', { p_project_id: project.id }) : Promise.resolve({ data: [] }),
    ]);
    setRows(data ?? []);
    setLoon(l ?? []);
    setStatus((b ?? []).find((x) => x.project_id === project.id) ?? null);
    setMateriaal((mat ?? []).filter((m) => Number(m.quantity) !== 0 || Number(m.cost) !== 0));
  }, [project.id, seesPay]);

  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault();
    if (!(Number(form.amount) > 0)) return setMsg({ kind: 'err', text: 'Vul een bedrag groter dan 0 in.' });
    const { error } = await supabase.from('project_costs').insert({ ...form, project_id: project.id, amount: Number(form.amount) });
    if (error) return setMsg({ kind: 'err', text: dbError(error) });
    setMsg(null);
    setForm({ ...form, description: '', amount: '' });
    load();
  }
  async function remove(r) {
    const { error } = await supabase.from('project_costs').delete().eq('id', r.id);
    if (error) setMsg({ kind: 'err', text: dbError(error) });
    load();
  }

  const spent = Number(status?.spent ?? 0);
  const budget = project.budget === null ? null : Number(project.budget);
  const pct = budget ? Math.round((spent / budget) * 100) : 0;
  const andereValuta = rows.filter((r) => r.currency !== project.budget_currency);

  return (
    <div className="grid">
      <div className="card">
        <div className="budget-row">
          <div><div className="stat-label">Budget</div><div className="stat-value">{money(budget, project.budget_currency)}</div></div>
          <div><div className="stat-label">Uitgegeven</div><div className={`stat-value${status?.over_budget ? ' bad' : ''}`}>{money(spent, project.budget_currency)}</div></div>
          <div><div className="stat-label">Over</div><div className="stat-value">{budget === null ? '—' : money(budget - spent, project.budget_currency)}</div></div>
        </div>
        {budget !== null && (
          <div className={status?.over_budget ? 'progress-bad' : ''}>
            <Progress value={pct} />
            <p className="small muted">{pct}% van het budget gebruikt{status?.over_budget && <> · <AlertTriangle size={12} /> over budget</>}</p>
          </div>
        )}
        {budget === null && <p className="small muted">Er is geen budget ingesteld. Vul het in via "Bewerken".</p>}
        {(andereValuta.length > 0 || materiaal.some((m) => m.currency !== project.budget_currency)) && (
          <p className="small muted">Kosten in een andere valuta dan het budget tellen niet mee in dit totaal (er wordt niet omgerekend).</p>
        )}
        {seesPay ? (
          <p className="small muted">Uitgegeven = losse kosten hieronder + materiaal uit de voorraad (kostprijs op het moment van uitgifte) + loonkosten (gewerkte uren × uurloon).</p>
        ) : (
          <p className="small muted">Uitgegeven = losse kosten hieronder + materiaal uit de voorraad (kostprijs op het moment van uitgifte). Loonkosten tellen hier niet mee: die ziet alleen de directeur en finance.</p>
        )}
        {seesPay && loon.length > 0 && rows.some((r) => r.category === 'arbeid') && (
          <p className="small warn-text"><AlertTriangle size={12} /> Er staan ook losse kosten "Arbeid" geboekt. Gewerkte uren tellen al automatisch mee; controleer of die arbeid niet dubbel telt.</p>
        )}
      </div>

      <form className="card" onSubmit={add}>
        <h2 className="section-title">Kosten toevoegen</h2>
        <div className="form-grid cols-5">
          <div className="field"><label htmlFor="k-date">Datum</label><input id="k-date" type="date" value={form.cost_date} onChange={(e) => setForm({ ...form, cost_date: e.target.value })} /></div>
          <div className="field"><label htmlFor="k-cat">Soort</label>
            <select id="k-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {KOSTEN_CATEGORIEEN.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="k-desc">Omschrijving</label><input id="k-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="field"><label htmlFor="k-amt">Bedrag</label><input id="k-amt" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div className="field"><label htmlFor="k-cur">Valuta</label>
            <select id="k-cur" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option>SRD</option><option>USD</option><option>EUR</option>
            </select>
          </div>
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions"><button className="btn" type="submit"><Plus size={15} /> Toevoegen</button></div>
      </form>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Datum</th><th>Soort</th><th>Omschrijving</th><th className="num">Bedrag</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="empty">Nog geen kosten geboekt.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{fmtDate(r.cost_date)}</td>
                <td>{r.category}</td>
                <td>{r.description || '—'}</td>
                <td className="num">{money(r.amount, r.currency)}</td>
                <td><button className="icon-btn" onClick={() => remove(r)} aria-label="Kosten verwijderen"><Trash2 size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {seesPay && (
        <section>
          <h2 className="section-title">Loonkosten (gewerkte uren × uurloon)</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Medewerker</th><th className="num">Uren</th><th className="num">Loonkosten</th></tr></thead>
              <tbody>
                {loon.length === 0 && <tr><td colSpan={3} className="empty">Nog geen uren op dit project. Die worden geschreven bij Presentie &amp; loon.</td></tr>}
                {loon.map((r) => (
                  <tr key={r.employee_id}>
                    <td>{r.full_name}</td>
                    <td className="num">{hours(r.hours)}</td>
                    <td className="num">{r.has_wage ? money(r.cost, r.currency) : <Badge tone="amber">Geen uurloon ingevuld</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {loon.some((r) => r.has_wage && r.currency !== project.budget_currency) && (
            <p className="small muted">Loon in een andere valuta dan het budget telt niet mee in het totaal (er wordt niet omgerekend).</p>
          )}
        </section>
      )}

      <section>
        <h2 className="section-title">Materiaal uit de voorraad</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Artikel</th><th className="num">Netto uitgegeven</th><th className="num">Kosten</th></tr></thead>
            <tbody>
              {materiaal.length === 0 && <tr><td colSpan={4} className="empty">Nog geen materiaal aan dit project uitgegeven. Dat doet u bij Materialen.</td></tr>}
              {materiaal.map((m) => (
                <tr key={`${m.material_id}-${m.currency}`}>
                  <td><span className="pc-code">{m.code}</span></td>
                  <td>{m.name}</td>
                  <td className="num">{Number(m.quantity).toLocaleString('nl-NL')} {m.unit}</td>
                  <td className="num">{money(m.cost, m.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
function Bestanden({ projectId, edit, canDelete }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.storage.from(BUCKET).list(projectId, { sortBy: { column: 'created_at', order: 'desc' } });
    if (error) setMsg({ kind: 'err', text: 'Bestanden konden niet worden geladen.' });
    setFiles((data ?? []).filter((f) => f.name && f.id));
  }, [projectId]);

  useEffect(() => { load(); }, [load]);

  async function upload(e) {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!list.length) return;
    setBusy(true);
    setMsg(null);
    const fouten = [];
    for (const file of list) {
      if (file.size > 20 * 1024 * 1024) { fouten.push(`${file.name}: groter dan 20 MB`); continue; }
      const safe = file.name.normalize('NFKD').replace(/[^\w.-]+/g, '_');
      const { error } = await supabase.storage.from(BUCKET).upload(`${projectId}/${Date.now()}_${safe}`, file, { upsert: false });
      if (error) fouten.push(`${file.name}: ${/mime|type/i.test(error.message) ? 'bestandstype niet toegestaan' : error.message}`);
    }
    setBusy(false);
    setMsg(fouten.length ? { kind: 'err', text: `Niet gelukt: ${fouten.join('; ')}` } : { kind: 'ok', text: 'Bestanden geüpload.' });
    load();
  }

  async function open(f) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(`${projectId}/${f.name}`, 60 * 10);
    if (error) return setMsg({ kind: 'err', text: 'Het bestand kon niet worden geopend.' });
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  async function remove(f) {
    const { error } = await supabase.storage.from(BUCKET).remove([`${projectId}/${f.name}`]);
    if (error) setMsg({ kind: 'err', text: dbError(error) });
    load();
  }

  const label = (name) => name.replace(/^\d+_/, '');

  return (
    <div className="card">
      {edit && (
        <label className={`btn upload-btn${busy ? ' disabled' : ''}`}>
          <Upload size={15} /> {busy ? 'Bezig met uploaden…' : "Foto's of PDF toevoegen"}
          <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" onChange={upload} disabled={busy} hidden />
        </label>
      )}
      <p className="small muted">JPG, PNG, WEBP, HEIC of PDF, maximaal 20 MB per bestand.</p>
      <Message msg={msg} />
      {files.length === 0 ? (
        <p className="muted">Nog geen bestanden.</p>
      ) : (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.id}>
              {/\.pdf$/i.test(f.name) ? <FileText size={18} aria-hidden="true" /> : <ImageIcon size={18} aria-hidden="true" />}
              <span className="file-name">{label(f.name)}</span>
              <span className="small muted">{fmtDate(f.created_at)} · {Math.round((f.metadata?.size ?? 0) / 1024)} kB</span>
              <button className="btn secondary small" onClick={() => open(f)}><ExternalLink size={14} /> Openen</button>
              {canDelete && <button className="icon-btn" onClick={() => remove(f)} aria-label={`${label(f.name)} verwijderen`}><Trash2 size={15} /></button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}