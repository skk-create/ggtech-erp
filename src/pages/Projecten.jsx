import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CalendarClock, Plus, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import ProjectForm from '../components/ProjectForm';
import { Badge, Message, PROJECT_STATUS, Progress, StatusBadge, fmtDate } from '../components/ui';

const ACTIEF = ['offerte', 'gepland', 'in_uitvoering', 'on_hold'];

export default function Projecten() {
  const { canEdit, role } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState({});
  const [people, setPeople] = useState({});
  const [budget, setBudget] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('actief'); // actief | alle | <status>
  const [showForm, setShowForm] = useState(false);

  const seesCosts = ['directeur', 'finance', 'admin'].includes(role);

  const load = useCallback(async () => {
    setLoading(true);
    const [ov, cu, pe, bu] = await Promise.all([
      supabase.from('project_overview').select('*').order('deadline', { ascending: true, nullsFirst: false }),
      supabase.from('customers').select('id, name'),
      supabase.from('profiles').select('id, full_name, email'),
      seesCosts ? supabase.rpc('project_budget_status') : Promise.resolve({ data: [] }),
    ]);
    if (ov.error) setMsg({ kind: 'err', text: 'Projecten konden niet worden geladen.' });
    setRows(ov.data ?? []);
    setCustomers(Object.fromEntries((cu.data ?? []).map((c) => [c.id, c.name])));
    setPeople(Object.fromEntries((pe.data ?? []).map((p) => [p.id, p.full_name || p.email])));
    setBudget(Object.fromEntries((bu.data ?? []).map((b) => [b.project_id, b])));
    setLoading(false);
  }, [seesCosts]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'actief' && !ACTIEF.includes(r.status)) return false;
      if (filter !== 'actief' && filter !== 'alle' && r.status !== filter) return false;
      if (!s) return true;
      return [r.code, r.name, customers[r.customer_id], people[r.manager_id]]
        .filter(Boolean).some((v) => v.toLowerCase().includes(s));
    });
  }, [rows, q, filter, customers, people]);

  const telling = {
    actief: rows.filter((r) => ACTIEF.includes(r.status)).length,
    deadline: rows.filter((r) => r.deadline_passed || r.deadline_soon).length,
    over: Object.values(budget).filter((b) => b.over_budget).length,
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Projecten</h1>
          <p className="sub"></p>
        </div>
        {canEdit('projecten') && (
          <button className="btn" onClick={() => setShowForm(true)}><Plus size={16} /> Nieuw project</button>
        )}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Actieve projecten</div><div className="stat-value">{telling.actief}</div></div>
        <div className="card"><div className="stat-label">Deadline nadert of verstreken</div><div className={`stat-value${telling.deadline ? ' warn' : ''}`}>{telling.deadline}</div></div>
        {seesCosts && <div className="card"><div className="stat-label">Over budget</div><div className={`stat-value${telling.over ? ' bad' : ''}`}>{telling.over}</div></div>}
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op nummer, naam, klant of projectleider" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek project" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter op status">
          <option value="actief">Actieve projecten</option>
          <option value="alle">Alle projecten</option>
          {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      <Message msg={msg} />

      {loading ? (
        <p className="muted">Laden…</p>
      ) : visible.length === 0 ? (
        <div className="card empty-state">
          <p>{rows.length === 0 ? 'Er zijn nog geen projecten.' : 'Geen projecten gevonden met deze zoekopdracht of filter.'}</p>
          {rows.length === 0 && canEdit('projecten')
          }
        </div>
      ) : (
        <div className="project-list">
          {visible.map((r) => {
            const b = budget[r.id];
            return (
              <Link key={r.id} to={`/projecten/${r.id}`} className="project-card">
                <div className="pc-top">
                  <div className="pc-title">
                    <span className="pc-code">{r.code}</span>
                    <strong>{r.name}</strong>
                    <span className="muted small">{customers[r.customer_id] || 'Geen klant'} · {people[r.manager_id] || 'Geen projectleider'}</span>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
                <div className="pc-progress">
                  <Progress value={r.progress_pct} />
                  <span className="small muted">{r.progress_pct}% · {r.tasks_done}/{r.tasks_total} taken</span>
                </div>
                <div className="pc-flags">
                  <span className="small muted"><CalendarClock size={14} aria-hidden="true" /> {fmtDate(r.deadline)}</span>
                  {r.deadline_passed && <Badge tone="red">Deadline verstreken</Badge>}
                  {r.deadline_soon && <Badge tone="amber">Deadline binnen 7 dagen</Badge>}
                  {b?.over_budget && <Badge tone="red"><AlertTriangle size={12} aria-hidden="true" /> Over budget</Badge>}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {showForm && (
        <ProjectForm
          onClose={() => setShowForm(false)}
          onSaved={(id) => { setShowForm(false); navigate(`/projecten/${id}`); }}
        />
      )}
    </>
  );
}