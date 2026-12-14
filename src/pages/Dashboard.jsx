import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, Bell, CalendarClock, CalendarDays, CheckCircle2, Eye, FileText, Package, Receipt, Truck, Wallet, Wrench,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { GROUPS, ROLE_LABELS, moduleByKey } from '../lib/modules';
import {
  ACTIVE_PROJECT, Badge, DAY_STATUS, LEAVE_KIND, MAANDEN, addDays, employeeLabel, fmtDate, hours, money, today, weekdayShort,
} from '../components/ui';

function groet() {
  const h = new Date().getHours();
  return h < 12 ? 'Goedemorgen' : h < 18 ? 'Goedemiddag' : 'Goedenavond';
}

const ALERT_ICON = { voorraad: Package, gereedschap: Wrench, wagenpark: Truck, project: CalendarClock, budget: Wallet, offerte: FileText, factuur: Receipt };

// Tegels en cijfers volgen de rechten (B en Z). Meldingen zijn actiepunten, dus alleen voor
// onderdelen die deze functie mag bewerken (B). Past de directeur de rechten aan, dan verschijnt het vanzelf.
const ALERT_MODULE = {
  offerte: 'offertes', factuur: 'facturen', voorraad: 'materialen', gereedschap: 'gereedschap',
  wagenpark: 'wagenpark', project: 'projecten', budget: 'projecten',
};

// Welkom, meldingen uit de eigen modules en snelkoppelingen.
export default function Dashboard() {
  const { role, canView, canEdit, displayName } = useAuth();
  const naam = displayName;
  const [alerts, setAlerts] = useState(null);
  const [alles, setAlles] = useState(false);
  const [kpi, setKpi] = useState(null);

  useEffect(() => {
    supabase.rpc('dashboard_kpis').then(({ data }) => setKpi(data ?? {}));
    supabase.rpc('dashboard_alerts').then(({ data, error }) => {
      if (error) { setAlerts([]); return; }
      const sorted = [...(data ?? [])].sort((a, b) =>
        (a.severity === b.severity ? 0 : a.severity === 'bad' ? -1 : 1)
        || String(a.due ?? '9999').localeCompare(String(b.due ?? '9999')));
      setAlerts(sorted);
    });
  }, []);

  const mijnAlerts = alerts && alerts.filter((a) => canEdit(ALERT_MODULE[a.kind] ?? 'dashboard'));
  const toon = mijnAlerts && (alles ? mijnAlerts : mijnAlerts.slice(0, 6));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{groet()}{naam ? `, ${naam}` : ''}</h1>
          <p className="sub">{ROLE_LABELS[role]} · uw onderdelen in het GGTECH-platform</p>
        </div>
      </div>

      {kpi && <Kerncijfers k={kpi} />}

      <MijnPlanning zieProjecten={canView('projecten')} />

      <section className="dash-group">
        <h2 className="section-title"><Bell size={15} aria-hidden="true" /> Meldingen{mijnAlerts?.length ? ` (${mijnAlerts.length})` : ''}</h2>
        {mijnAlerts === null ? (
          <p className="muted small">Laden…</p>
        ) : mijnAlerts.length === 0 ? (
          <div className="card alert-none"><CheckCircle2 size={18} aria-hidden="true" /> Geen meldingen. Alles is in orde.</div>
        ) : (
          <>
            <div className="alert-list">
              {toon.map((a, i) => {
                const Icon = ALERT_ICON[a.kind] ?? AlertTriangle;
                return (
                  <Link key={`${a.kind}-${a.title}-${i}`} to={a.link} className={`alert-item ${a.severity}`}>
                    <span className="alert-icon"><Icon size={17} aria-hidden="true" /></span>
                    <span className="alert-txt"><strong>{a.title}</strong><span>{a.detail}</span></span>
                  </Link>
                );
              })}
            </div>
            {mijnAlerts.length > 6 && (
              <button className="btn secondary small alert-more" onClick={() => setAlles(!alles)}>
                {alles ? 'Minder tonen' : `Alle ${mijnAlerts.length} meldingen tonen`}
              </button>
            )}
          </>
        )}
      </section>

      <Vergelijkingen
        zieKosten={['directeur', 'finance', 'admin'].includes(role) && canView('projecten')}
        zieUren={canView('presentie')}
      />

      {GROUPS.map(([group, keys]) => {
        const visible = keys.filter((k) => k !== 'dashboard' && canView(k));
        if (!visible.length) return null;
        return (
          <section key={group} className="dash-group">
            <h2 className="section-title">{group}</h2>
            <div className="tiles">
              {visible.map((k) => {
                const m = moduleByKey[k];
                const Icon = m.icon;
                return (
                  <Link key={k} to={m.path} className="tile" title={canEdit(k) ? m.label : `${m.label} (alleen inzien)`}>
                    <span className="tile-icon"><Icon size={20} aria-hidden="true" /></span>
                    <span className="tile-label">{m.label}</span>
                    {!canEdit(k) && <span aria-label="alleen inzien" style={{ color: '#7d8a6c', display: 'grid' }}><Eye size={15} /></span>}
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

// Kerncijfers: alleen de tegels waarvoor deze functie rechten heeft (de database bepaalt wat er terugkomt).
function Kerncijfers({ k }) {
  const tiles = [];
  const maand = MAANDEN[new Date().getMonth()];
  if ('active_projects' in k) tiles.push({ to: '/projecten', label: 'Actieve projecten', value: k.active_projects });
  if ('present_today' in k || 'planned_today' in k) {
    tiles.push({
      to: 'present_today' in k ? '/presentie' : '/planning',
      label: 'present_today' in k ? 'Uren ingevoerd vandaag' : 'Vandaag ingepland',
      value: 'present_today' in k ? k.present_today : k.planned_today,
      sub: 'present_today' in k && 'planned_today' in k ? `${k.planned_today} ingepland` : null,
    });
  }
  if ('quotes_pending' in k) tiles.push({ to: '/offertes', label: 'Offertes ter goedkeuring', value: k.quotes_pending, warn: k.quotes_pending > 0 });
  if ('invoices_open' in k) {
    const n = k.invoices_open.reduce((t, x) => t + x.count, 0);
    tiles.push({ to: '/facturen', label: 'Openstaande facturen', value: n, lines: k.invoices_open.map((x) => money(x.amount, x.currency)) });
  }
  if ('next_payday' in k) {
    tiles.push({
      to: '/presentie?tab=loon', label: `Volgende uitbetaling ${fmtDate(k.next_payday)}`,
      lines: k.next_payroll.length ? k.next_payroll.map((x) => money(x.amount, x.currency)) : ['Nog geen uren in deze periode'],
    });
  }
  if ('finance_month' in k) {
    tiles.push({
      to: '/financien', label: `${maand[0].toUpperCase()}${maand.slice(1)}: inkomsten en uitgaven`,
      lines: k.finance_month.length
        ? k.finance_month.map((x) => `${x.currency} +${Number(x.income).toLocaleString('nl-NL', { maximumFractionDigits: 0 })} / −${Number(x.expenses).toLocaleString('nl-NL', { maximumFractionDigits: 0 })}`)
        : ['Nog niets geboekt'],
      sub: k.finance_month.length ? 'vorige maand: ' + k.finance_month.map((x) => `${x.currency} +${Number(x.prev_income).toLocaleString('nl-NL', { maximumFractionDigits: 0 })}`).join(', ') : null,
    });
  }
  if (!tiles.length) return null;
  return (
    <section className="dash-group">
      <div className="kpi-grid">
        {tiles.map((t) => (
          <Link key={t.label} to={t.to} className="card kpi">
            <span className="stat-label">{t.label}</span>
            {'value' in t && <span className={`stat-value${t.warn ? ' warn' : ''}`}>{t.value}</span>}
            {t.lines && <span className="kpi-lines">{t.lines.map((l) => <span key={l}>{l}</span>)}</span>}
            {t.sub && <span className="small muted">{t.sub}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}

// Mijn planning: eigen werkdagen en verlof voor de komende 14 dagen.
// Alleen zichtbaar voor een account dat aan Personeel gekoppeld is en iets ingepland heeft.
function MijnPlanning({ zieProjecten }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    supabase.rpc('my_planning', { p_days: 14 }).then(({ data, error }) => setRows(error ? [] : data ?? []));
  }, []);

  if (!rows || rows.length === 0) return null;

  const vandaag = today();
  const dag = (iso) => {
    const label = weekdayShort(iso);
    if (iso === vandaag) return `Vandaag · ${label}`;
    if (iso === addDays(vandaag, 1)) return `Morgen · ${label}`;
    return label;
  };

  return (
    <section className="dash-group">
      <h2 className="section-title"><CalendarDays size={15} aria-hidden="true" /> Mijn planning</h2>
      <div className="card my-plan">
        {rows.map((r) => (
          <div key={`${r.kind}-${r.day}-${r.project_id ?? ''}`} className={`my-plan-row${r.day === vandaag ? ' today' : ''}`}>
            <div className="my-plan-day">
              {r.kind === 'verlof'
                ? (r.day === r.end_day ? dag(r.day) : `${weekdayShort(r.day < vandaag ? vandaag : r.day)} t/m ${weekdayShort(r.end_day)}`)
                : dag(r.day)}
            </div>
            <div className="my-plan-what">
              {r.kind === 'verlof' ? (
                <Badge tone={LEAVE_KIND[r.status]?.tone}>{LEAVE_KIND[r.status]?.label ?? r.status}</Badge>
              ) : (
                <>
                  {r.status !== 'aanwezig' && <Badge tone={DAY_STATUS[r.status]?.tone}>{DAY_STATUS[r.status]?.label ?? r.status}</Badge>}
                  {r.project_id ? (
                    zieProjecten
                      ? <Link to={`/projecten/${r.project_id}`}><strong>{r.project_code}</strong> · {r.project_name}</Link>
                      : <span><strong>{r.project_code}</strong> · {r.project_name}</span>
                  ) : r.status === 'aanwezig' && <span className="muted">Geen project opgegeven</span>}
                  {r.project_address && <span className="small muted">{r.project_address}</span>}
                </>
              )}
              {r.note && <span className="small">{r.note}</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// Vergelijkingen: budgetgebruik per actief project en gewerkte uren per medewerker deze maand.
// Elk blok alleen als de functie die gegevens mag zien (de database controleert dat ook).
const BAR = '#6a8f1f'; // gevalideerd op contrast; over budget krijgt rood + tekst "over budget"

function maandGrenzen(offset) {
  const d = new Date();
  const start = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  const eind = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0);
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  return [iso(start), iso(eind)];
}

function Vergelijkingen({ zieKosten, zieUren }) {
  const [proj, setProj] = useState(null);
  const [uren, setUren] = useState(null);

  useEffect(() => {
    if (!zieKosten) return;
    Promise.all([
      supabase.rpc('project_budget_status'),
      supabase.from('projects').select('id, code, name, status').in('status', ACTIVE_PROJECT),
    ]).then(([{ data: b }, { data: p }]) => {
      const byId = Object.fromEntries((b ?? []).map((x) => [x.project_id, x]));
      setProj((p ?? [])
        .map((x) => ({ ...x, ...byId[x.id] }))
        .filter((x) => x.budget !== null && x.budget !== undefined && Number(x.budget) > 0)
        .map((x) => ({ ...x, pct: Math.round((Number(x.spent) / Number(x.budget)) * 100) }))
        .sort((a, c) => c.pct - a.pct));
    });
  }, [zieKosten]);

  useEffect(() => {
    if (!zieUren) return;
    const [nuStart, nuEind] = maandGrenzen(0);
    const [vorigStart] = maandGrenzen(-1);
    Promise.all([
      supabase.from('attendance').select('employee_id, hours, work_date').gte('work_date', vorigStart).lte('work_date', nuEind),
      supabase.from('employees').select('id, full_name, nickname'),
    ]).then(([{ data: a }, { data: e }]) => {
      const emp = Object.fromEntries((e ?? []).map((x) => [x.id, x]));
      const per = {};
      for (const r of a ?? []) {
        const k = r.employee_id;
        per[k] ??= { id: k, naam: employeeLabel(emp[k]), nu: 0, vorig: 0 };
        if (r.work_date >= nuStart) per[k].nu += Number(r.hours || 0);
        else per[k].vorig += Number(r.hours || 0);
      }
      setUren(Object.values(per).filter((x) => x.nu > 0 || x.vorig > 0).sort((x, y) => y.nu - x.nu || y.vorig - x.vorig));
    });
  }, [zieUren]);

  const toonProj = zieKosten && proj && proj.length > 0;
  const toonUren = zieUren && uren && uren.length > 0;
  if (!toonProj && !toonUren) return null;

  const maxUren = toonUren ? Math.max(...uren.map((x) => Math.max(x.nu, x.vorig)), 1) : 1;
  const maand = MAANDEN[new Date().getMonth()];

  return (
    <section className="dash-group">
      <h2 className="section-title"><BarChart3 size={15} aria-hidden="true" /> Vergelijkingen</h2>
      <div className="compare-grid">
        {toonProj && (
          <div className="card compare">
            <h3 className="compare-title">Budget gebruikt per actief project</h3>
            <p className="small muted">Van hoog naar laag. 100% = het hele budget is op.</p>
            <ul className="bars">
              {proj.slice(0, 8).map((x) => {
                const over = x.pct > 100;
                return (
                  <li key={x.id}>
                    <Link to={`/projecten/${x.id}`} className="bar-row" title={`${x.code} · ${x.name}: ${money(x.spent, x.currency)} van ${money(x.budget, x.currency)}`}>
                      <span className="bar-label">
                        <span className="bar-name"><strong>{x.code}</strong> {x.name}</span>
                        <span className="small muted">{money(x.spent, x.currency)} van {money(x.budget, x.currency)}</span>
                      </span>
                      <span className="bar-track" aria-hidden="true">
                        <span className="bar-fill" style={{ width: `${Math.min(x.pct, 100)}%`, background: over ? 'var(--red)' : BAR }} />
                      </span>
                      <span className="bar-value">
                        {x.pct}%
                        {over && <span className="bar-warn"><AlertTriangle size={12} aria-hidden="true" /> Over budget</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            {proj.length > 8 && <Link className="small" to="/rapportages">Alle {proj.length} projecten in Rapportages</Link>}
          </div>
        )}
        {toonUren && (
          <div className="card compare">
            <h3 className="compare-title">Gewerkte uren per medewerker</h3>
            <p className="small muted">Balk = {maand} tot nu toe · streepje = de hele vorige maand.</p>
            <ul className="bars">
              {uren.slice(0, 10).map((x) => (
                <li key={x.id}>
                  <div className="bar-row" title={`${x.naam}: ${hours(x.nu)} uur in ${maand}, vorige maand ${hours(x.vorig)} uur`}>
                    <span className="bar-label">
                      <span className="bar-name">{x.naam}</span>
                      <span className="small muted">vorige maand {hours(x.vorig)} uur</span>
                    </span>
                    <span className="bar-track" aria-hidden="true">
                      <span className="bar-fill" style={{ width: `${(x.nu / maxUren) * 100}%`, background: BAR }} />
                      {x.vorig > 0 && <span className="bar-mark" style={{ left: `${(x.vorig / maxUren) * 100}%` }} />}
                    </span>
                    <span className="bar-value">{hours(x.nu)} uur</span>
                  </div>
                </li>
              ))}
            </ul>
            {uren.length > 10 && <Link className="small" to="/rapportages">Alle {uren.length} medewerkers in Rapportages</Link>}
          </div>
        )}
      </div>
    </section>
  );
}