import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, MAANDEN, Message, Modal, dbError, fmtDate, money, today } from '../components/ui';

const VALUTA = ['SRD', 'USD', 'EUR'];
const KLEUR = { inkomst: '#6a8f1f', uitgave: '#3f6fb5' }; // gevalideerd op kleurenblindheid en contrast
const CATEGORIEEN = {
  uitgave: ['Materiaal', 'Brandstof', 'Voertuigen', 'Gereedschap', 'Huur', 'Nutsvoorzieningen', 'Telefoon en internet', 'Kantoor', 'Verzekeringen', 'Belastingen', 'Bankkosten', 'Onderaanneming', 'Overig'],
  inkomst: ['Overig', 'Verkoop materiaal', 'Rente', 'Subsidie'],
};
const kort = (m) => MAANDEN[m - 1].slice(0, 3);

function pct(nu, toen) {
  if (!toen) return null;
  return Math.round(((nu - toen) / Math.abs(toen)) * 100);
}

export default function Financien() {
  const { canEdit } = useAuth();
  const mag = canEdit('financien');
  const nu = new Date();
  const [year, setYear] = useState(nu.getFullYear());
  const [cur, setCur] = useState('SRD');
  const [tab, setTab] = useState('overzicht');
  const [data, setData] = useState({ cur: [], prev: [] });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [versie, setVersie] = useState(0);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      supabase.rpc('finance_monthly', { p_year: year }),
      supabase.rpc('finance_monthly', { p_year: year - 1 }),
    ]).then(([a, b]) => {
      if (a.error) setMsg({ kind: 'err', text: dbError(a.error) });
      setData({ cur: a.data ?? [], prev: b.data ?? [] });
      setLoading(false);
    });
  }, [year, versie]);

  const metData = VALUTA.filter((v) => data.cur.some((r) => r.currency === v) || data.prev.some((r) => r.currency === v));
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const a = data.cur.find((r) => r.month === m && r.currency === cur);
    const b = data.prev.find((r) => r.month === m && r.currency === cur);
    return {
      m, income: Number(a?.income ?? 0), expenses: Number(a?.expenses ?? 0), result: Number(a?.result ?? 0),
      prevIncome: Number(b?.income ?? 0), prevExpenses: Number(b?.expenses ?? 0), prevResult: Number(b?.result ?? 0),
    };
  }), [data, cur]);

  const jaar = months.reduce((t, x) => ({ inc: t.inc + x.income, exp: t.exp + x.expenses }), { inc: 0, exp: 0 });
  const huidigeMaand = year === nu.getFullYear() ? nu.getMonth() + 1 : 12;
  const dm = months[huidigeMaand - 1];
  const vm = huidigeMaand > 1 ? months[huidigeMaand - 2] : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Financiën</h1>
          <p className="sub">Inkomsten en uitgaven per maand en per jaar, apart per valuta</p>
        </div>
        <div className="actions">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Jaar">
            {[0, 1, 2, 3].map((d) => <option key={d} value={nu.getFullYear() - d}>{nu.getFullYear() - d}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Valuta">
            {VALUTA.map((v) => (
              <button key={v} className={cur === v ? 'on' : ''} onClick={() => setCur(v)}>
                {v}{!metData.includes(v) && <span className="seg-dim"> ·</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {[['overzicht', 'Overzicht'], ['boekingen', 'Inkomsten en uitgaven'], ['projecten', 'Winst per project']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      <Message msg={msg} />

      {tab === 'overzicht' && (loading ? <p className="muted">Laden…</p> : (
        <>
          <div className="stats">
            <div className="card"><div className="stat-label">Inkomsten {year}</div><div className="stat-value small-value">{money(jaar.inc, cur)}</div></div>
            <div className="card"><div className="stat-label">Uitgaven {year}</div><div className="stat-value small-value">{money(jaar.exp, cur)}</div></div>
            <div className="card"><div className="stat-label">Resultaat {year}</div><div className={`stat-value small-value${jaar.inc - jaar.exp < 0 ? ' bad' : ''}`}>{money(jaar.inc - jaar.exp, cur)}</div></div>
          </div>

          <div className="compare-grid">
            <Vergelijk titel={`${MAANDEN[huidigeMaand - 1]} ${year}`} a={dm} b={vm} bLabel={vm ? `vs ${MAANDEN[huidigeMaand - 2]}` : null} cur={cur} />
            <Vergelijk titel={`${MAANDEN[huidigeMaand - 1]} ${year} vs ${year - 1}`} a={dm} b={{ income: dm.prevIncome, expenses: dm.prevExpenses }} bLabel={`vs ${MAANDEN[huidigeMaand - 1]} ${year - 1}`} cur={cur} />
          </div>

          <section className="card chart-card">
            <div className="mini-head">
              <h2 className="section-title">Per maand ({cur})</h2>
              <div className="legend">
                <span><i style={{ background: KLEUR.inkomst }} /> Inkomsten</span>
                <span><i style={{ background: KLEUR.uitgave }} /> Uitgaven</span>
              </div>
            </div>
            <Staafdiagram months={months} cur={cur} />
          </section>

          <div className="table-wrap">
            <table className="compact">
              <thead><tr><th>Maand</th><th className="num">Inkomsten</th><th className="num">Uitgaven</th><th className="num">Resultaat</th><th className="num">Resultaat {year - 1}</th></tr></thead>
              <tbody>
                {months.map((x) => (
                  <tr key={x.m} className={x.income || x.expenses ? '' : 'dim'}>
                    <td>{MAANDEN[x.m - 1]}</td>
                    <td className="num">{money(x.income, cur)}</td>
                    <td className="num">{money(x.expenses, cur)}</td>
                    <td className="num"><strong className={x.result < 0 ? 'neg' : ''}>{money(x.result, cur)}</strong></td>
                    <td className="num muted">{money(x.prevResult, cur)}</td>
                  </tr>
                ))}
                <tr className="total-row">
                  <td>Totaal {year}</td>
                  <td className="num">{money(jaar.inc, cur)}</td>
                  <td className="num">{money(jaar.exp, cur)}</td>
                  <td className="num">{money(jaar.inc - jaar.exp, cur)}</td>
                  <td className="num muted">{money(months.reduce((t, x) => t + x.prevResult, 0), cur)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="small muted">Inkomsten = ontvangen betalingen op facturen + losse inkomsten. Uitgaven = losse uitgaven + definitieve loonruns (op de uitbetaaldatum). Valuta worden nooit opgeteld of omgerekend.</p>
        </>
      ))}

      {tab === 'boekingen' && <Boekingen year={year} mag={mag} onChanged={() => setVersie((v) => v + 1)} />}
      {tab === 'projecten' && <WinstPerProject cur={cur} />}
    </>
  );
}

function Vergelijk({ titel, a, b, bLabel, cur }) {
  const res = a.income - a.expenses;
  const resB = b ? b.income - b.expenses : null;
  const p = b ? pct(res, resB) : null;
  return (
    <div className="card compare">
      <div className="stat-label">{titel}</div>
      <div className="compare-row"><span>Inkomsten</span><strong>{money(a.income, cur)}</strong>{b && <Delta v={pct(a.income, b.income)} />}</div>
      <div className="compare-row"><span>Uitgaven</span><strong>{money(a.expenses, cur)}</strong>{b && <Delta v={pct(a.expenses, b.expenses)} invert />}</div>
      <div className="compare-row total"><span>Resultaat</span><strong>{money(res, cur)}</strong>{b && <Delta v={p} />}</div>
      {bLabel && <div className="small muted">{bLabel}: resultaat {money(resB ?? 0, cur)}</div>}
    </div>
  );
}

function Delta({ v, invert = false }) {
  if (v === null || v === undefined || !Number.isFinite(v)) return <span className="delta muted">—</span>;
  const goed = invert ? v <= 0 : v >= 0;
  const Icon = v >= 0 ? TrendingUp : TrendingDown;
  return <span className={`delta ${goed ? 'up' : 'down'}`}><Icon size={13} aria-hidden="true" /> {v > 0 ? '+' : ''}{v}%</span>;
}

// Gegroepeerd staafdiagram, 12 maanden, met tooltip bij aanwijzen/aantikken.
function Staafdiagram({ months, cur }) {
  const [hover, setHover] = useState(null);
  const W = 760; const H = 250; const L = 64; const R = 10; const T = 12; const B = 28;
  const max = Math.max(1, ...months.flatMap((x) => [x.income, x.expenses]));
  const stap = niceStep(max / 4);
  const top = Math.ceil(max / stap) * stap;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const groepW = (W - L - R) / 12;
  const barW = Math.min(22, (groepW - 10) / 2);
  const bar = (x, v, color) => {
    const h = Math.max(0, y(0) - y(v));
    if (h <= 0) return null;
    const r = Math.min(4, h, barW / 2);
    const y0 = y(0);
    return <path d={`M${x},${y0} V${y0 - h + r} Q${x},${y0 - h} ${x + r},${y0 - h} H${x + barW - r} Q${x + barW},${y0 - h} ${x + barW},${y0 - h + r} V${y0} Z`} fill={color} />;
  };
  const ticks = [];
  for (let v = 0; v <= top + 0.0001; v += stap) ticks.push(v);

  return (
    <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Inkomsten en uitgaven per maand in ${cur}`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e6eadf" strokeWidth="1" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#68705c">{kortBedrag(v)}</text>
          </g>
        ))}
        {months.map((x, i) => {
          const gx = L + i * groepW;
          const cx = gx + groepW / 2;
          return (
            <g key={x.m}>
              {hover === i && <rect x={gx + 2} y={T} width={groepW - 4} height={H - T - B} fill="#f1f5e8" rx="6" />}
              {bar(cx - barW - 1, x.income, KLEUR.inkomst)}
              {bar(cx + 1, x.expenses, KLEUR.uitgave)}
              <text x={cx} y={H - 9} textAnchor="middle" fontSize="11" fill="#68705c">{kort(x.m)}</text>
              <rect x={gx} y={0} width={groepW} height={H} fill="transparent"
                onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)} />
            </g>
          );
        })}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#c9d0bd" strokeWidth="1" />
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${((L + (hover + 0.5) * groepW) / W) * 100}%` }}>
          <strong>{MAANDEN[months[hover].m - 1]}</strong>
          <span><i style={{ background: KLEUR.inkomst }} /> Inkomsten {money(months[hover].income, cur)}</span>
          <span><i style={{ background: KLEUR.uitgave }} /> Uitgaven {money(months[hover].expenses, cur)}</span>
          <span>Resultaat {money(months[hover].result, cur)}</span>
        </div>
      )}
    </div>
  );
}
function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function kortBedrag(v) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} mln`;
  if (v >= 1000) return `${(v / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}k`;
  return String(v);
}

// ---------------------------------------------------------------------------
function Boekingen({ year, mag, onChanged }) {
  const [maand, setMaand] = useState(() => (year === new Date().getFullYear() ? new Date().getMonth() + 1 : 0));
  const [soort, setSoort] = useState('');
  const [rows, setRows] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);

  const start = maand ? `${year}-${String(maand).padStart(2, '0')}-01` : `${year}-01-01`;
  const end = maand ? new Date(year, maand, 0) : new Date(year, 11, 31);
  const endIso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;

  const load = useCallback(async () => {
    setLoading(true);
    const [e, p] = await Promise.all([
      supabase.rpc('finance_entries', { p_start: start, p_end: endIso }),
      supabase.from('projects').select('id, code, name').order('code'),
    ]);
    if (e.error) setMsg({ kind: 'err', text: dbError(e.error) });
    setRows((e.data ?? []).sort((a, b) => b.entry_date.localeCompare(a.entry_date)));
    setProjects(p.data ?? []);
    setLoading(false);
  }, [start, endIso]);

  useEffect(() => { load(); }, [load]);

  const projById = Object.fromEntries(projects.map((p) => [p.id, p]));
  const visible = rows.filter((r) => !soort || r.kind === soort);
  const som = {};
  visible.forEach((r) => {
    som[r.currency] ??= { inkomst: 0, uitgave: 0 };
    som[r.currency][r.kind] += Number(r.amount);
  });

  async function openEdit(r) {
    const { data } = await supabase.from('transactions').select('*').eq('id', r.ref_id).maybeSingle();
    if (data) setEdit(data);
  }

  return (
    <>
      <div className="toolbar">
        <select value={maand} onChange={(e) => setMaand(Number(e.target.value))} aria-label="Maand">
          <option value={0}>Heel {year}</option>
          {MAANDEN.map((m, i) => <option key={m} value={i + 1}>{m} {year}</option>)}
        </select>
        <select value={soort} onChange={(e) => setSoort(e.target.value)} aria-label="Soort">
          <option value="">Inkomsten en uitgaven</option>
          <option value="inkomst">Alleen inkomsten</option>
          <option value="uitgave">Alleen uitgaven</option>
        </select>
        <span className="spacer" />
        {mag && (
          <>
            <button className="btn secondary" onClick={() => setEdit({ kind: 'inkomst' })}><Plus size={16} /> Inkomst</button>
            <button className="btn" onClick={() => setEdit({ kind: 'uitgave' })}><Plus size={16} /> Uitgave</button>
          </>
        )}
      </div>

      {Object.keys(som).length > 0 && (
        <div className="sum-strip">
          {Object.entries(som).map(([c, s]) => (
            <span key={c}><strong>{c}</strong> in {money(s.inkomst, c)} · uit {money(s.uitgave, c)} · saldo <strong>{money(s.inkomst - s.uitgave, c)}</strong></span>
          ))}
        </div>
      )}

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state"><p>Geen inkomsten of uitgaven in deze periode.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="compact">
            <thead><tr><th>Datum</th><th>Soort</th><th>Categorie</th><th>Omschrijving</th><th>Project</th><th className="num">Bedrag</th><th /></tr></thead>
            <tbody>
              {visible.map((r) => (
                <tr key={`${r.source}-${r.ref_id}-${r.entry_date}-${r.amount}`}>
                  <td>{fmtDate(r.entry_date)}</td>
                  <td>{r.kind === 'inkomst' ? <Badge tone="green">Inkomst</Badge> : <Badge tone="blue">Uitgave</Badge>}</td>
                  <td>{r.category}</td>
                  <td>{r.description || '—'}</td>
                  <td>{r.project_id ? projById[r.project_id]?.code ?? '—' : '—'}</td>
                  <td className="num"><strong>{r.kind === 'uitgave' ? '− ' : ''}{money(r.amount, r.currency)}</strong></td>
                  <td className="num">
                    {r.source === 'boeking' && mag && <button className="icon-btn" onClick={() => openEdit(r)} aria-label="Bewerken"><Pencil size={14} /></button>}
                    {r.source === 'betaling' && <Link to={`/facturen/${r.ref_id}`} className="small">factuur</Link>}
                    {r.source === 'loon' && <Link to="/presentie?tab=loon" className="small">loonrun</Link>}
                    {r.source === 'onderhoud' && <Link to="/wagenpark" className="small">wagenpark</Link>}
                    {r.source === 'projectkosten' && <Link to={`/projecten/${r.project_id}`} className="small">project</Link>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <BoekingModal
          row={edit}
          projects={projects}
          onClose={() => setEdit(null)}
          onSaved={() => { setEdit(null); load(); onChanged(); }}
        />
      )}
    </>
  );
}

function BoekingModal({ row, projects, onClose, onSaved }) {
  const nieuw = !row.id;
  const [form, setForm] = useState({
    tx_date: row.tx_date ?? today(), kind: row.kind, category: row.category ?? (row.kind === 'uitgave' ? 'Materiaal' : 'Overig'),
    description: row.description ?? '', amount: row.amount ?? '', currency: row.currency ?? 'SRD', project_id: row.project_id ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    if (!(Number(form.amount) > 0)) { setMsg({ kind: 'err', text: 'Vul een bedrag groter dan 0 in.' }); return; }
    setBusy(true);
    const data = { ...form, amount: Number(form.amount), category: form.category.trim() || 'Overig', description: form.description.trim(), project_id: form.project_id || null };
    const { error } = nieuw ? await supabase.from('transactions').insert(data) : await supabase.from('transactions').update(data).eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }
  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('transactions').delete().eq('id', row.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title={`${nieuw ? 'Nieuwe' : ''} ${form.kind === 'inkomst' ? 'inkomst' : 'uitgave'}`.trim().replace(/^./, (c) => c.toUpperCase())} onClose={onClose}>
      <form onSubmit={save}>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="t-kind">Soort</label>
            <select id="t-kind" value={form.kind} onChange={set('kind')}><option value="uitgave">Uitgave</option><option value="inkomst">Inkomst</option></select>
          </div>
          <div className="field"><label htmlFor="t-date">Datum</label><input id="t-date" type="date" required value={form.tx_date} onChange={set('tx_date')} /></div>
          <div className="field">
            <label htmlFor="t-cat">Categorie</label>
            <input id="t-cat" list="t-cats" value={form.category} onChange={set('category')} />
            <datalist id="t-cats">{CATEGORIEEN[form.kind].map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <div className="field">
            <label htmlFor="t-amt">Bedrag *</label>
            <div className="input-pair">
              <select aria-label="Valuta" value={form.currency} onChange={set('currency')}>{VALUTA.map((v) => <option key={v}>{v}</option>)}</select>
              <input id="t-amt" type="number" min="0.01" step="0.01" inputMode="decimal" required value={form.amount} onChange={set('amount')} />
            </div>
          </div>
          <div className="field full"><label htmlFor="t-desc">Omschrijving</label><input id="t-desc" value={form.description} onChange={set('description')} placeholder="Bijv. leverancier en bonnummer" /></div>
          <div className="field full">
            <label htmlFor="t-proj">Project (optioneel, telt mee in de winst per project)</label>
            <select id="t-proj" value={form.project_id} onChange={set('project_id')}>
              <option value="">Algemeen (geen project)</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </div>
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

// ---------------------------------------------------------------------------
function WinstPerProject({ cur }) {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    supabase.rpc('project_profit').then(({ data, error }) => {
      if (error) setMsg({ kind: 'err', text: dbError(error) });
      setRows(data ?? []);
    });
  }, []);
  if (rows === null) return <p className="muted">Laden…</p>;
  const lijst = rows.filter((r) => r.currency === cur);
  return (
    <>
      <Message msg={msg} />
      {lijst.length === 0 ? <div className="card empty-state"><p>Nog geen projecten met omzet of kosten in {cur}.</p></div> : (
        <div className="table-wrap">
          <table className="compact">
            <thead><tr><th>Project</th><th className="num">Gefactureerd</th><th className="num">Ontvangen</th><th className="num">Materiaal</th><th className="num">Arbeid</th><th className="num">Overige kosten</th><th className="num">Winst</th></tr></thead>
            <tbody>
              {lijst.map((r) => (
                <tr key={`${r.project_id}-${r.currency}`}>
                  <td><Link to={`/projecten/${r.project_id}`}><span className="pc-code">{r.code}</span></Link> {r.name}</td>
                  <td className="num">{money(r.invoiced, cur)}</td>
                  <td className="num">{money(r.received, cur)}</td>
                  <td className="num">{money(r.material_cost, cur)}</td>
                  <td className="num">{money(r.labor_cost, cur)}</td>
                  <td className="num">{money(r.other_cost, cur)}</td>
                  <td className="num"><strong className={Number(r.profit) < 0 ? 'neg' : ''}>{money(r.profit, cur)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">Winst = gefactureerd (niet geannuleerd) − materiaal uit de voorraad − arbeid (gewerkte uren op het project × uurloon) − projectkosten en uitgaven met dit project. Alleen bedragen in {cur}; arbeid telt mee in de valuta van het uurloon.</p>
    </>
  );
}