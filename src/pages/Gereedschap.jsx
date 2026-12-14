import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, Message, Modal, TOOL_STATUS, dbError, employeeLabel, fmtDate, loadLookups, money, nextCode, today } from '../components/ui';

function perValuta(rows, field) {
  const t = {};
  rows.forEach((r) => { t[r.currency] = (t[r.currency] ?? 0) + Number(r[field] || 0); });
  const parts = Object.entries(t).filter(([, v]) => v).map(([c, v]) => money(v, c));
  return parts.length ? parts.join(' + ') : '—';
}

export default function Gereedschap() {
  const { canEdit, role } = useAuth();
  const mag = canEdit('gereedschap');
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('actief');
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('tool_overview').select('*').order('code');
    if (error) setMsg({ kind: 'err', text: 'Gereedschap kon niet worden geladen.' });
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); loadLookups(supabase, { projects: false }).then((l) => setEmployees(l.employees)); }, [load]);

  const empById = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, e])), [employees]);
  const actief = rows.filter((r) => r.status !== 'buiten_gebruik');

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'actief' && r.status === 'buiten_gebruik') return false;
      if (filter !== 'actief' && filter !== 'alle' && r.status !== filter) return false;
      return !s || [r.code, r.name, r.category, r.serial_number, r.location, empById[r.assigned_employee_id]?.full_name]
        .some((v) => (v || '').toLowerCase().includes(s));
    });
  }, [rows, q, filter, empById]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Gereedschap & Machines</h1>
          <p className="sub"></p>
        </div>
        {mag && <button className="btn" onClick={() => setOpen('nieuw')}><Plus size={16} /> Nieuw item</button>}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">In gebruik</div><div className="stat-value">{actief.length}</div></div>
        <div className="card"><div className="stat-label">Binnenkort vervangen of afgeschreven</div><div className={`stat-value${actief.some((r) => r.status !== 'in_gebruik') ? ' warn' : ''}`}>{actief.filter((r) => r.status !== 'in_gebruik').length}</div></div>
        <div className="card"><div className="stat-label">Aanschafwaarde</div><div className="stat-value small-value">{perValuta(actief, 'purchase_price')}</div></div>
        <div className="card"><div className="stat-label">Huidige boekwaarde</div><div className="stat-value small-value">{perValuta(actief, 'book_value')}</div></div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op code, naam, categorie, serienummer of medewerker" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek gereedschap" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="actief">Alles in gebruik</option>
          {Object.entries(TOOL_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          <option value="alle">Alles</option>
        </select>
      </div>

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state">
          <Wrench size={28} aria-hidden="true" />
          <p>{rows.length === 0 ? 'Er is nog geen gereedschap geregistreerd.' : 'Niets gevonden met deze zoekopdracht of filter.'}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="clickable">
            <thead>
              <tr><th>Code</th><th>Omschrijving</th><th>Bij / locatie</th><th>Aanschaf</th><th className="num">Aanschafprijs</th><th className="num">Boekwaarde</th><th>Vervangen</th><th>Status</th></tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} onClick={() => setOpen(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpen(r)} className={r.status === 'buiten_gebruik' ? 'dim' : ''}>
                  <td><span className="pc-code">{r.code}</span></td>
                  <td><strong>{r.name}</strong>{r.category && <span className="muted small"> · {r.category}</span>}</td>
                  <td>{r.assigned_employee_id ? empById[r.assigned_employee_id]?.full_name ?? '—' : r.location || '—'}</td>
                  <td>{fmtDate(r.purchase_date)}</td>
                  <td className="num">{money(r.purchase_price, r.currency)}</td>
                  <td className="num"><strong>{money(r.book_value, r.currency)}</strong></td>
                  <td>{fmtDate(r.replace_date)}</td>
                  <td><Badge tone={TOOL_STATUS[r.status].tone}>{TOOL_STATUS[r.status].label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted"></p>

      {open && (
        <ToolModal
          tool={open === 'nieuw' ? null : open}
          rows={rows}
          employees={employees}
          mag={mag}
          isDirecteur={role === 'directeur'}
          onClose={() => setOpen(null)}
          onSaved={() => { setOpen(null); load(); }}
        />
      )}
    </>
  );
}

function ToolModal({ tool, rows, employees, mag, isDirecteur, onClose, onSaved }) {
  const nieuw = !tool;
  const [form, setForm] = useState(() => ({
    code: tool?.code ?? nextCode(rows.map((r) => r.code), 'GR-001'),
    name: tool?.name ?? '',
    category: tool?.category ?? '',
    serial_number: tool?.serial_number ?? '',
    location: tool?.location ?? '',
    assigned_employee_id: tool?.assigned_employee_id ?? '',
    purchase_date: tool?.purchase_date ?? today(),
    purchase_price: tool?.purchase_price ?? '',
    currency: tool?.currency ?? 'SRD',
    lifetime_years: tool?.lifetime_years ?? 5,
    retired: Boolean(tool?.retired_on),
    retired_on: tool?.retired_on ?? today(),
    retired_reason: tool?.retired_reason ?? '',
    notes: tool?.notes ?? '',
  }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const categories = [...new Set(['Elektrisch handgereedschap', 'Meetapparatuur', 'Machines', 'Ladders en steigers', ...rows.map((r) => r.category).filter(Boolean)])];

  async function save(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const data = {
      code: form.code.trim(), name: form.name.trim(), category: form.category.trim(), serial_number: form.serial_number.trim(),
      location: form.location.trim(), assigned_employee_id: form.assigned_employee_id || null,
      purchase_date: form.purchase_date, purchase_price: Number(form.purchase_price || 0), currency: form.currency,
      lifetime_years: Number(form.lifetime_years), notes: form.notes.trim(),
      retired_on: form.retired ? form.retired_on : null, retired_reason: form.retired ? form.retired_reason.trim() : '',
    };
    const { error } = nieuw
      ? await supabase.from('tools').insert(data)
      : await supabase.from('tools').update(data).eq('id', tool.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from('tools').delete().eq('id', tool.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title={nieuw ? 'Nieuw gereedschap of machine' : `${tool.code} · ${tool.name}`} onClose={onClose} wide>
      <form onSubmit={save}>
        {!nieuw && (
          <div className="card tool-summary">
            <div><span className="stat-label">Boekwaarde nu</span><strong>{money(tool.book_value, tool.currency)}</strong></div>
            <div><span className="stat-label">Vervangdatum</span><strong>{fmtDate(tool.replace_date)}</strong></div>
            <div><span className="stat-label">Status</span><Badge tone={TOOL_STATUS[tool.status].tone}>{TOOL_STATUS[tool.status].label}</Badge></div>
          </div>
        )}
        <fieldset disabled={!mag} className="plain">
          <div className="form-grid">
            <div className="field"><label htmlFor="t-code">Code *</label><input id="t-code" required value={form.code} onChange={set('code')} /></div>
            <div className="field">
              <label htmlFor="t-cat">Categorie</label>
              <input id="t-cat" list="t-cats" value={form.category} onChange={set('category')} />
              <datalist id="t-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="field full"><label htmlFor="t-name">Omschrijving *</label><input id="t-name" required value={form.name} onChange={set('name')} placeholder="Bijv. Boorhamer Makita HR2470" /></div>
            <div className="field"><label htmlFor="t-sn">Serienummer</label><input id="t-sn" value={form.serial_number} onChange={set('serial_number')} /></div>
            <div className="field">
              <label htmlFor="t-emp">In gebruik bij</label>
              <select id="t-emp" value={form.assigned_employee_id} onChange={set('assigned_employee_id')}>
                <option value="">Niemand (op locatie)</option>
                {employees.filter((e) => e.active || e.id === form.assigned_employee_id).map((e) => <option key={e.id} value={e.id}>{employeeLabel(e)}</option>)}
              </select>
            </div>
            <div className="field full"><label htmlFor="t-loc">Locatie</label><input id="t-loc" value={form.location} onChange={set('location')} placeholder="Bijv. Magazijn, Bus PH-12-34" /></div>
            <div className="field"><label htmlFor="t-date">Aanschafdatum *</label><input id="t-date" type="date" required value={form.purchase_date} onChange={set('purchase_date')} /></div>
            <div className="field">
              <label htmlFor="t-price">Aanschafprijs *</label>
              <div className="input-pair">
                <select aria-label="Valuta" value={form.currency} onChange={set('currency')}><option>SRD</option><option>USD</option><option>EUR</option></select>
                <input id="t-price" type="number" min="0" step="0.01" required value={form.purchase_price} onChange={set('purchase_price')} />
              </div>
            </div>
            <div className="field"><label htmlFor="t-life">Levensduur (jaren) *</label><input id="t-life" type="number" min="0.5" max="50" step="0.5" required value={form.lifetime_years} onChange={set('lifetime_years')} /></div>
            <div className="field full"><label htmlFor="t-notes">Notities</label><textarea id="t-notes" value={form.notes} onChange={set('notes')} /></div>
            <div className="field full"><label className="check"><input type="checkbox" checked={form.retired} onChange={set('retired')} /> Buiten gebruik (verkocht, kapot of kwijt)</label></div>
            {form.retired && (
              <>
                <div className="field"><label htmlFor="t-ret">Sinds</label><input id="t-ret" type="date" value={form.retired_on} onChange={set('retired_on')} /></div>
                <div className="field"><label htmlFor="t-reason">Reden</label><input id="t-reason" value={form.retired_reason} onChange={set('retired_reason')} /></div>
              </>
            )}
          </div>
        </fieldset>
        <Message msg={msg} />
        <div className="actions modal-actions">
          {mag && <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>}
          <button type="button" className="btn secondary" onClick={onClose}>{mag ? 'Annuleren' : 'Sluiten'}</button>
          {!nieuw && isDirecteur && !confirmDelete && <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Verwijderen</button>}
          {confirmDelete && (
            <>
              <span className="small">Liever "buiten gebruik" zetten, dan blijft de historie bewaard. Toch verwijderen?</span>
              <button type="button" className="btn danger" onClick={remove} disabled={busy}>Ja, verwijderen</button>
              <button type="button" className="btn secondary" onClick={() => setConfirmDelete(false)}>Nee</button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}