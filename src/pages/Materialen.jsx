import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Package, PackagePlus, Pencil, Plus, Printer, Search, Trash2, Warehouse } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import {
  ACTIVE_PROJECT, Badge, MOVEMENT_KIND, Message, Modal, addDays, dbError, employeeLabel, esc, fmtDate,
  loadLookups, money, nextCode, qty, today,
} from '../components/ui';

export default function Materialen() {
  const { canEdit } = useAuth();
  const mag = canEdit('materialen');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'artikelen';
  const [materials, setMaterials] = useState([]);
  const [locations, setLocations] = useState([]);
  const [lookups, setLookups] = useState({ employees: [], projects: [] });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [editMat, setEditMat] = useState(null); // 'nieuw' | material
  const [boeking, setBoeking] = useState(null); // { kind, material_id }
  const [versie, setVersie] = useState(0); // laat de tabbladen opnieuw laden na een boeking

  const load = useCallback(async () => {
    setLoading(true);
    const [m, l] = await Promise.all([
      supabase.from('material_overview').select('*').order('code'),
      supabase.from('stock_locations').select('*').order('kind').order('name'),
    ]);
    if (m.error) setMsg({ kind: 'err', text: 'Materialen konden niet worden geladen.' });
    setMaterials(m.data ?? []);
    setLocations(l.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); loadLookups(supabase).then(setLookups); }, [load]);

  const onder = materials.filter((m) => m.below_min);
  const tabs = [['artikelen', 'Artikelen'], ['voorraad', 'Voorraad per locatie'], ['bewegingen', 'Bewegingen'], ['bestellen', `Bestellijst${onder.length ? ` (${onder.length})` : ''}`]];

  function geboekt(text) {
    setBoeking(null);
    setMsg({ kind: 'ok', text });
    setVersie((v) => v + 1);
    load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Materialen</h1>
          <p className="sub"></p>
        </div>
        {mag && (
          <div className="actions">
            <button className="btn secondary" onClick={() => setEditMat('nieuw')}><Plus size={16} /> Nieuw artikel</button>
            <button className="btn" onClick={() => setBoeking({ kind: 'uitgifte' })}><ArrowRightLeft size={16} /> Materiaal boeken</button>
          </div>
        )}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Artikelen</div><div className="stat-value">{materials.filter((m) => m.active).length}</div></div>
        <div className="card"><div className="stat-label">Onder minimumvoorraad</div><div className={`stat-value${onder.length ? ' warn' : ''}`}>{onder.length}</div></div>
        <div className="card"><div className="stat-label">Magazijnen</div><div className="stat-value">{locations.filter((l) => l.kind === 'magazijn' && l.active).length}</div></div>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`tab${tab === k ? ' active' : ''}`} onClick={() => setParams({ tab: k })}>{label}</button>
        ))}
      </div>

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : (
        <>
          {tab === 'artikelen' && (
            <Artikelen materials={materials} mag={mag} onOpen={setEditMat} onBook={(m) => setBoeking({ kind: 'uitgifte', material_id: m.id })} onNew={() => setEditMat('nieuw')} />
          )}
          {tab === 'voorraad' && <Voorraad key={versie} materials={materials} locations={locations} mag={mag} onChanged={load} />}
          {tab === 'bewegingen' && <Bewegingen key={versie} materials={materials} locations={locations} lookups={lookups} />}
          {tab === 'bestellen' && <Bestellijst materials={onder} mag={mag} onBook={(m) => setBoeking({ kind: 'ontvangst', material_id: m.id })} />}
        </>
      )}

      {editMat && (
        <MaterialModal
          material={editMat === 'nieuw' ? null : editMat}
          materials={materials}
          mag={mag}
          onClose={() => setEditMat(null)}
          onSaved={() => { setEditMat(null); load(); }}
        />
      )}
      {boeking && (
        <BoekingModal
          initial={boeking}
          materials={materials.filter((m) => m.active || m.id === boeking.material_id)}
          locations={locations}
          lookups={lookups}
          onClose={() => setBoeking(null)}
          onSaved={geboekt}
        />
      )}
    </>
  );
}

// =====================================================================
// Artikelen
// =====================================================================
function Artikelen({ materials, mag, onOpen, onBook, onNew }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('actief');
  const [cat, setCat] = useState('');
  const categories = [...new Set(materials.map((m) => m.category).filter(Boolean))].sort();

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return materials.filter((m) => {
      if (filter === 'actief' && !m.active) return false;
      if (filter === 'onder' && !m.below_min) return false;
      if (filter === 'inactief' && m.active) return false;
      if (cat && m.category !== cat) return false;
      return !s || [m.code, m.name, m.category, m.supplier].some((v) => (v || '').toLowerCase().includes(s));
    });
  }, [materials, q, filter, cat]);

  if (materials.length === 0) {
    return (
      <div className="card empty-state">
        <Package size={28} aria-hidden="true" />
        <p>Er zijn nog geen artikelen. Voeg ze één voor één toe, of laat ze later in één keer uit Excel importeren.</p>
      </div>
    );
  }

  return (
    <>
      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op code, omschrijving, categorie of leverancier" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek artikel" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="actief">Actieve artikelen</option>
          <option value="onder">Onder minimum</option>
          <option value="inactief">Niet meer in gebruik</option>
          <option value="alle">Alles</option>
        </select>
        {categories.length > 0 && (
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categorie">
            <option value="">Alle categorieën</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        )}
      </div>
      <div className="table-wrap">
        <table className="clickable">
          <thead>
            <tr><th>Code</th><th>Omschrijving</th><th>Categorie</th><th className="num">Magazijn</th><th className="num">Op projecten</th><th className="num">Minimum</th><th className="num">Kostprijs</th>{mag && <th />}</tr>
          </thead>
          <tbody>
            {visible.length === 0 && <tr><td colSpan={8} className="muted">Geen artikelen gevonden.</td></tr>}
            {visible.map((m) => (
              <tr key={m.id} onClick={() => onOpen(m)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen(m)} className={m.active ? '' : 'dim'}>
                <td><span className="pc-code">{m.code}</span></td>
                <td><strong>{m.name}</strong></td>
                <td>{m.category || '—'}</td>
                <td className="num">{m.below_min ? <Badge tone="amber">{qty(m.warehouse_qty)} {m.unit}</Badge> : <>{qty(m.warehouse_qty)} {m.unit}</>}</td>
                <td className="num">{Number(m.project_qty) ? `${qty(m.project_qty)} ${m.unit}` : '—'}</td>
                <td className="num">{Number(m.min_stock) ? qty(m.min_stock) : '—'}</td>
                <td className="num">{m.cost_price === null ? '—' : money(m.cost_price, m.currency)}</td>
                {mag && <td className="num"><button className="btn secondary small" onClick={(e) => { e.stopPropagation(); onBook(m); }}>Boeken</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MaterialModal({ material, materials, mag, onClose, onSaved }) {
  const nieuw = !material;
  const [form, setForm] = useState(() => ({
    code: material?.code ?? nextCode(materials.map((m) => m.code), 'MAT-001'),
    name: material?.name ?? '',
    unit: material?.unit ?? 'stuk',
    category: material?.category ?? '',
    min_stock: material?.min_stock ?? 0,
    cost_price: material?.cost_price ?? '',
    currency: material?.currency ?? 'SRD',
    supplier: material?.supplier ?? '',
    active: material?.active ?? true,
    notes: material?.notes ?? '',
  }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const categories = [...new Set(materials.map((m) => m.category).filter(Boolean))].sort();
  const units = [...new Set(['stuk', 'meter', 'rol', 'doos', 'set', 'kg', 'liter', ...materials.map((m) => m.unit)])];

  async function save(e) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const data = {
      ...form,
      code: form.code.trim(), name: form.name.trim(), unit: form.unit.trim() || 'stuk', category: form.category.trim(),
      supplier: form.supplier.trim(), notes: form.notes.trim(),
      min_stock: Number(form.min_stock || 0), cost_price: form.cost_price === '' ? null : Number(form.cost_price),
    };
    const { error } = nieuw
      ? await supabase.from('materials').insert(data)
      : await supabase.from('materials').update(data).eq('id', material.id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onSaved();
  }

  return (
    <Modal title={nieuw ? 'Nieuw artikel' : `${material.code} · ${material.name}`} onClose={onClose}>
      <form onSubmit={save}>
        <fieldset disabled={!mag} className="plain">
          <div className="form-grid">
            <div className="field"><label htmlFor="m-code">Artikelcode *</label><input id="m-code" required value={form.code} onChange={set('code')} /></div>
            <div className="field">
              <label htmlFor="m-unit">Eenheid</label>
              <input id="m-unit" list="m-units" value={form.unit} onChange={set('unit')} />
              <datalist id="m-units">{units.map((u) => <option key={u} value={u} />)}</datalist>
            </div>
            <div className="field full"><label htmlFor="m-name">Omschrijving *</label><input id="m-name" required value={form.name} onChange={set('name')} placeholder="Bijv. Kabel YMvK 3×2,5 mm²" /></div>
            <div className="field">
              <label htmlFor="m-cat">Categorie</label>
              <input id="m-cat" list="m-cats" value={form.category} onChange={set('category')} placeholder="Bijv. Kabel, Schakelmateriaal" />
              <datalist id="m-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="field"><label htmlFor="m-min">Minimumvoorraad (magazijn)</label><input id="m-min" type="number" min="0" step="0.01" value={form.min_stock} onChange={set('min_stock')} /></div>
            <div className="field">
              <label htmlFor="m-price">Kostprijs per {form.unit || 'eenheid'}</label>
              <div className="input-pair">
                <select aria-label="Valuta" value={form.currency} onChange={set('currency')}><option>SRD</option><option>USD</option><option>EUR</option></select>
                <input id="m-price" type="number" min="0" step="0.01" inputMode="decimal" value={form.cost_price} onChange={set('cost_price')} />
              </div>
            </div>
            <div className="field"><label htmlFor="m-sup">Vaste leverancier</label><input id="m-sup" value={form.supplier} onChange={set('supplier')} /></div>
            <div className="field full"><label htmlFor="m-notes">Notities</label><textarea id="m-notes" value={form.notes} onChange={set('notes')} /></div>
            <div className="field full"><label className="check"><input type="checkbox" checked={form.active} onChange={set('active')} /> Artikel in gebruik</label></div>
          </div>
        </fieldset>
        {!nieuw && (
          <p className="small muted">Voorraad: {qty(material.warehouse_qty)} {material.unit} in het magazijn, {qty(material.project_qty)} {material.unit} op projecten.</p>
        )}
        <Message msg={msg} />
        <div className="actions modal-actions">
          {mag && <button className="btn" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>}
          <button type="button" className="btn secondary" onClick={onClose}>{mag ? 'Annuleren' : 'Sluiten'}</button>
        </div>
      </form>
    </Modal>
  );
}

// =====================================================================
// Boeken: ontvangst, uitgifte, retour, verplaatsing, correctie
// =====================================================================
const BOEK_SOORTEN = [
  ['uitgifte', 'Uitgeven aan project'],
  ['ontvangst', 'Ontvangen (levering)'],
  ['retour', 'Retour van project'],
  ['verplaatsing', 'Verplaatsen'],
  ['correctie', 'Telling / correctie'],
];

function BoekingModal({ initial, materials, locations, lookups, onClose, onSaved }) {
  const magazijnen = locations.filter((l) => l.kind === 'magazijn' && l.active);
  const projectLocs = locations.filter((l) => l.kind === 'project');
  const [kind, setKind] = useState(initial.kind);
  const [form, setForm] = useState({
    material_id: initial.material_id ?? '',
    quantity: '',
    movement_date: today(),
    magazijn: magazijnen[0]?.id ?? '',
    project_id: '',
    from_id: '',
    to_id: '',
    supplier: '',
    receipt_number: '',
    unit_cost: '',
    receiver_employee_id: '',
    counted: '',
    note: '',
  });
  const [levels, setLevels] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const mat = materials.find((m) => m.id === form.material_id);

  // Voorraad van het gekozen artikel per locatie.
  useEffect(() => {
    if (!form.material_id) { setLevels({}); return; }
    supabase.from('stock_levels').select('location_id, quantity').eq('material_id', form.material_id)
      .then(({ data }) => setLevels(Object.fromEntries((data ?? []).map((r) => [r.location_id, Number(r.quantity)]))));
  }, [form.material_id]);

  // Kostprijs van het artikel voorstellen bij een ontvangst.
  useEffect(() => {
    if (kind === 'ontvangst' && mat) setForm((f) => ({ ...f, unit_cost: mat.cost_price ?? '', supplier: f.supplier || mat.supplier }));
  }, [kind, mat]);

  const projectLocId = projectLocs.find((l) => l.project_id === form.project_id)?.id;
  const stockAt = (locId) => (locId ? levels[locId] ?? 0 : 0);
  const unit = mat?.unit ?? '';
  const projectenMetVoorraad = lookups.projects.filter((p) => projectLocs.some((l) => l.project_id === p.id && stockAt(l.id) > 0));
  const projectKeuze = kind === 'retour' ? projectenMetVoorraad : lookups.projects.filter((p) => ACTIVE_PROJECT.includes(p.status));
  const verschil = form.counted === '' ? null : Number(form.counted) - stockAt(form.from_id || form.magazijn);

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    if (!form.material_id) { setMsg({ kind: 'err', text: 'Kies een artikel.' }); return; }
    setBusy(true);
    try {
      const row = {
        kind, material_id: form.material_id, movement_date: form.movement_date, note: form.note.trim(),
        quantity: Number(form.quantity), from_location_id: null, to_location_id: null,
      };
      if (kind === 'ontvangst') {
        row.to_location_id = form.magazijn;
        row.supplier = form.supplier.trim();
        row.receipt_number = form.receipt_number.trim();
        if (form.unit_cost !== '') { row.unit_cost = Number(form.unit_cost); row.currency = mat.currency; }
      } else if (kind === 'uitgifte' || kind === 'retour') {
        if (!form.project_id) throw new Error('Kies een project.');
        const { data: locId, error } = await supabase.rpc('ensure_project_location', { p_project_id: form.project_id });
        if (error) throw error;
        if (kind === 'uitgifte') { row.from_location_id = form.magazijn; row.to_location_id = locId; row.receiver_employee_id = form.receiver_employee_id || null; }
        else { row.from_location_id = locId; row.to_location_id = form.magazijn; }
      } else if (kind === 'verplaatsing') {
        if (!form.from_id || !form.to_id) throw new Error('Kies van welke en naar welke locatie.');
        row.from_location_id = form.from_id; row.to_location_id = form.to_id;
      } else if (kind === 'correctie') {
        const loc = form.from_id || form.magazijn;
        if (verschil === null) throw new Error('Vul de getelde voorraad in.');
        if (verschil === 0) { onSaved('De telling klopt met de voorraad; er is niets geboekt.'); return; }
        row.quantity = Math.abs(verschil);
        if (verschil > 0) row.to_location_id = loc; else row.from_location_id = loc;
        row.note = row.note || `Telling: ${qty(form.counted)} ${unit}`;
      }
      if (!(row.quantity > 0)) throw new Error('Vul een aantal groter dan 0 in.');
      const { error } = await supabase.from('stock_movements').insert(row);
      if (error) throw error;
      onSaved(`${MOVEMENT_KIND[kind].label} geboekt: ${qty(row.quantity)} ${unit} ${mat.name}.`);
    } catch (err) {
      setMsg({ kind: 'err', text: err.code || /violat|duplicate|Onvoldoende/.test(err.message) ? dbError(err) : err.message });
    } finally {
      setBusy(false);
    }
  }

  const magazijnSelect = (label) => (
    <div className="field">
      <label htmlFor="b-mag">{label}</label>
      <select id="b-mag" value={form.magazijn} onChange={set('magazijn')}>
        {magazijnen.map((l) => <option key={l.id} value={l.id}>{l.name} ({qty(stockAt(l.id))} {unit})</option>)}
      </select>
    </div>
  );

  return (
    <Modal title="Materiaal boeken" onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="seg seg-wrap" role="group" aria-label="Soort boeking">
          {BOEK_SOORTEN.map(([k, label]) => (
            <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{label}</button>
          ))}
        </div>

        <div className="form-grid">
          <div className="field full">
            <label htmlFor="b-mat">Artikel *</label>
            <select id="b-mat" required value={form.material_id} onChange={set('material_id')}>
              <option value="">Kies artikel</option>
              {materials.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name} ({qty(m.warehouse_qty)} {m.unit} in magazijn)</option>)}
            </select>
          </div>

          {kind === 'ontvangst' && (
            <>
              {magazijnSelect('Naar magazijn')}
              <div className="field"><label htmlFor="b-q">Aantal ontvangen{unit && ` (${unit})`} *</label><input id="b-q" type="number" min="0.01" step="0.01" required value={form.quantity} onChange={set('quantity')} /></div>
              <div className="field"><label htmlFor="b-sup">Leverancier</label><input id="b-sup" value={form.supplier} onChange={set('supplier')} /></div>
              <div className="field"><label htmlFor="b-bon">Bon- of factuurnummer</label><input id="b-bon" value={form.receipt_number} onChange={set('receipt_number')} /></div>
              <div className="field"><label htmlFor="b-cost">Inkoopprijs per {unit || 'eenheid'}{mat && ` (${mat.currency})`}</label><input id="b-cost" type="number" min="0" step="0.01" value={form.unit_cost} onChange={set('unit_cost')} /></div>
            </>
          )}

          {(kind === 'uitgifte' || kind === 'retour') && (
            <>
              <div className="field">
                <label htmlFor="b-proj">{kind === 'uitgifte' ? 'Naar project *' : 'Van project *'}</label>
                <select id="b-proj" required value={form.project_id} onChange={set('project_id')}>
                  <option value="">Kies project</option>
                  {projectKeuze.map((p) => {
                    const l = projectLocs.find((x) => x.project_id === p.id);
                    return <option key={p.id} value={p.id}>{p.code} · {p.name}{l && stockAt(l.id) ? ` (${qty(stockAt(l.id))} ${unit})` : ''}</option>;
                  })}
                </select>
                {kind === 'retour' && form.material_id && projectenMetVoorraad.length === 0 && <span className="small muted">Dit artikel staat op geen enkel project.</span>}
              </div>
              {magazijnSelect(kind === 'uitgifte' ? 'Uit magazijn' : 'Terug naar magazijn')}
              <div className="field">
                <label htmlFor="b-q">Aantal{unit && ` (${unit})`} *</label>
                <input id="b-q" type="number" min="0.01" step="0.01" required value={form.quantity} onChange={set('quantity')} />
                {kind === 'retour' && projectLocId && <span className="small muted">Op dit project: {qty(stockAt(projectLocId))} {unit}</span>}
              </div>
              {kind === 'uitgifte' && (
                <div className="field">
                  <label htmlFor="b-rec">Meegegeven aan</label>
                  <select id="b-rec" value={form.receiver_employee_id} onChange={set('receiver_employee_id')}>
                    <option value="">Niet opgegeven</option>
                    {lookups.employees.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{employeeLabel(x)}</option>)}
                  </select>
                </div>
              )}
            </>
          )}

          {kind === 'verplaatsing' && (
            <>
              <div className="field">
                <label htmlFor="b-from">Van</label>
                <select id="b-from" value={form.from_id} onChange={set('from_id')}>
                  <option value="">Kies locatie</option>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name} ({qty(stockAt(l.id))} {unit})</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="b-to">Naar</label>
                <select id="b-to" value={form.to_id} onChange={set('to_id')}>
                  <option value="">Kies locatie</option>
                  {locations.filter((l) => l.id !== form.from_id && l.active).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div className="field"><label htmlFor="b-q">Aantal{unit && ` (${unit})`} *</label><input id="b-q" type="number" min="0.01" step="0.01" required value={form.quantity} onChange={set('quantity')} /></div>
            </>
          )}

          {kind === 'correctie' && (
            <>
              <div className="field">
                <label htmlFor="b-loc">Locatie</label>
                <select id="b-loc" value={form.from_id || form.magazijn} onChange={set('from_id')}>
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="b-count">Getelde voorraad{unit && ` (${unit})`} *</label>
                <input id="b-count" type="number" min="0" step="0.01" required value={form.counted} onChange={set('counted')} />
                <span className="small muted">
                  Volgens het systeem: {qty(stockAt(form.from_id || form.magazijn))} {unit}
                  {verschil !== null && verschil !== 0 && ` · verschil ${verschil > 0 ? '+' : ''}${qty(verschil)}`}
                </span>
              </div>
            </>
          )}

          <div className="field"><label htmlFor="b-date">Datum</label><input id="b-date" type="date" required max={addDays(today(), 1)} value={form.movement_date} onChange={set('movement_date')} /></div>
          <div className="field full"><label htmlFor="b-note">Opmerking</label><input id="b-note" value={form.note} onChange={set('note')} /></div>
        </div>
        <Message msg={msg} />
        <div className="actions modal-actions">
          <button className="btn" disabled={busy}>{busy ? 'Boeken…' : 'Boeken'}</button>
          <button type="button" className="btn secondary" onClick={onClose}>Annuleren</button>
        </div>
      </form>
    </Modal>
  );
}

// =====================================================================
// Voorraad per locatie
// =====================================================================
function Voorraad({ materials, locations, mag, onChanged }) {
  const [loc, setLoc] = useState(locations.find((l) => l.kind === 'magazijn')?.id ?? '');
  const [levels, setLevels] = useState([]);
  const [nieuw, setNieuw] = useState('');
  const [msg, setMsg] = useState(null);
  const matById = useMemo(() => Object.fromEntries(materials.map((m) => [m.id, m])), [materials]);

  useEffect(() => {
    supabase.from('stock_levels').select('*').neq('quantity', 0).then(({ data }) => setLevels(data ?? []));
  }, []);

  const totaalPerLoc = useMemo(() => {
    const t = {};
    levels.forEach((l) => { t[l.location_id] = (t[l.location_id] ?? 0) + 1; });
    return t;
  }, [levels]);
  const rows = levels.filter((l) => l.location_id === loc).map((l) => ({ ...l, m: matById[l.material_id] }))
    .sort((a, b) => (a.m?.code ?? '').localeCompare(b.m?.code ?? ''));
  const zichtbaar = locations.filter((l) => l.kind === 'magazijn' || totaalPerLoc[l.id]);
  const actieveMagazijnen = locations.filter((l) => l.kind === 'magazijn' && l.active);
  const [hernoem, setHernoem] = useState(null); // { id, name }
  const [weg, setWeg] = useState(null);

  async function addMagazijn(e) {
    e.preventDefault();
    if (!nieuw.trim()) return;
    const { error } = await supabase.from('stock_locations').insert({ name: nieuw.trim(), kind: 'magazijn' });
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setNieuw(''); setMsg({ kind: 'ok', text: 'Magazijn toegevoegd.' });
    onChanged();
  }

  async function saveNaam(e) {
    e.preventDefault();
    if (!hernoem.name.trim()) return;
    const { error } = await supabase.from('stock_locations').update({ name: hernoem.name.trim() }).eq('id', hernoem.id);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setHernoem(null); setMsg({ kind: 'ok', text: 'Naam gewijzigd.' });
    onChanged();
  }

  async function setActief(l, active) {
    const { error } = await supabase.from('stock_locations').update({ active }).eq('id', l.id);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setMsg({ kind: 'ok', text: active ? `${l.name} is weer in gebruik.` : `${l.name} staat op "niet in gebruik".` });
    onChanged();
  }

  async function verwijder(l) {
    setWeg(null);
    if (totaalPerLoc[l.id]) {
      setMsg({ kind: 'err', text: `Er ligt nog voorraad in ${l.name}. Verplaats die eerst naar een ander magazijn (Materiaal boeken → Verplaatsen).` });
      return;
    }
    if (l.active && actieveMagazijnen.length <= 1) {
      setMsg({ kind: 'err', text: 'Er moet minstens één magazijn in gebruik blijven.' });
      return;
    }
    const { error } = await supabase.from('stock_locations').delete().eq('id', l.id);
    if (error) {
      // Er zijn al boekingen geweest: dan blijft de historie bewaard en zetten we het magazijn op inactief.
      if (/foreign key/i.test(error.message)) {
        await setActief(l, false);
        setMsg({ kind: 'ok', text: `${l.name} heeft boekingen in de historie en kan daarom niet helemaal weg. Het staat nu op "niet in gebruik" en verschijnt niet meer bij het boeken.` });
        return;
      }
      setMsg({ kind: 'err', text: dbError(error) });
      return;
    }
    if (loc === l.id) setLoc(actieveMagazijnen.find((x) => x.id !== l.id)?.id ?? '');
    setMsg({ kind: 'ok', text: `${l.name} is verwijderd.` });
    onChanged();
  }

  return (
    <div className="two-col">
      <section>
        <h2 className="section-title">Locaties</h2>
        <div className="loc-list">
          {zichtbaar.map((l) => (
            <div key={l.id} className={`loc-item${loc === l.id ? ' on' : ''}${l.active ? '' : ' off'}`}>
              {hernoem?.id === l.id ? (
                <form className="loc-rename" onSubmit={saveNaam}>
                  <input autoFocus value={hernoem.name} onChange={(e) => setHernoem({ ...hernoem, name: e.target.value })} aria-label="Nieuwe naam" />
                  <button className="btn small" type="submit">Opslaan</button>
                  <button className="btn secondary small" type="button" onClick={() => setHernoem(null)}>Annuleren</button>
                </form>
              ) : (
                <>
                  <button className="loc-pick" onClick={() => setLoc(l.id)}>
                    <span className="loc-icon">{l.kind === 'magazijn' ? <Warehouse size={17} aria-hidden="true" /> : <Package size={17} aria-hidden="true" />}</span>
                    <span className="loc-txt">
                      <strong>{l.name}</strong>
                      <small>
                        {l.kind === 'magazijn' ? 'Magazijn' : 'Project'} · {totaalPerLoc[l.id] ?? 0} {(totaalPerLoc[l.id] ?? 0) === 1 ? 'artikel' : 'artikelen'}
                        {!l.active && ' · niet in gebruik'}
                      </small>
                    </span>
                  </button>
                  {mag && l.kind === 'magazijn' && (
                    weg === l.id ? (
                      <span className="actions">
                        <button className="btn danger small" onClick={() => verwijder(l)}>Verwijderen</button>
                        <button className="btn secondary small" onClick={() => setWeg(null)}>Nee</button>
                      </span>
                    ) : (
                      <span className="loc-actions">
                        {!l.active && <button className="btn secondary small" onClick={() => setActief(l, true)}>Weer in gebruik</button>}
                        <button className="icon-btn" onClick={() => setHernoem({ id: l.id, name: l.name })} aria-label={`${l.name} hernoemen`} title="Hernoemen"><Pencil size={14} /></button>
                        <button className="icon-btn" onClick={() => setWeg(l.id)} aria-label={`${l.name} verwijderen`} title="Verwijderen"><Trash2 size={14} /></button>
                      </span>
                    )
                  )}
                </>
              )}
            </div>
          ))}
        </div>
        {mag && (
          <form className="inline-add" onSubmit={addMagazijn}>
            <input value={nieuw} onChange={(e) => setNieuw(e.target.value)} placeholder="Naam nieuwe magazijn" aria-label="Naam nieuw magazijn" />
            <button className="btn secondary small" type="submit"><Plus size={14} /> Toevoegen</button>
          </form>
        )}
        <Message msg={msg} />
      </section>
      <section>
        <h2 className="section-title">{locations.find((l) => l.id === loc)?.name ?? 'Kies een locatie'}</h2>
        <div className="table-wrap">
          <table className="compact">
            <thead><tr><th>Code</th><th>Artikel</th><th className="num">Voorraad</th><th className="num">Waarde</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={4} className="muted">Geen voorraad op deze locatie.</td></tr>}
              {rows.map((r) => (
                <tr key={r.material_id}>
                  <td><span className="pc-code">{r.m?.code}</span></td>
                  <td>{r.m?.name}</td>
                  <td className="num"><strong>{qty(r.quantity)}</strong> {r.m?.unit}</td>
                  <td className="num">{r.m?.cost_price === null || !r.m ? '—' : money(Number(r.quantity) * Number(r.m.cost_price), r.m.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// =====================================================================
// Bewegingen
// =====================================================================
function Bewegingen({ materials, locations, lookups }) {
  const { role } = useAuth();
  const [rows, setRows] = useState([]);
  const [people, setPeople] = useState({});
  const [mat, setMat] = useState('');
  const [kind, setKind] = useState('');
  const [van, setVan] = useState(() => addDays(today(), -60));
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [weg, setWeg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('stock_movements').select('*').order('movement_date', { ascending: false }).order('created_at', { ascending: false });
    if (mat) q = q.eq('material_id', mat);
    if (kind) q = q.eq('kind', kind);
    if (van) q = q.gte('movement_date', van);
    const [{ data }, { data: p }] = await Promise.all([q.limit(400), supabase.from('profiles').select('id, full_name, email')]);
    setRows(data ?? []);
    setPeople(Object.fromEntries((p ?? []).map((x) => [x.id, x.full_name || x.email])));
    setLoading(false);
  }, [mat, kind, van]);

  useEffect(() => { load(); }, [load]);

  const matById = useMemo(() => Object.fromEntries(materials.map((m) => [m.id, m])), [materials]);
  const locById = useMemo(() => Object.fromEntries(locations.map((l) => [l.id, l])), [locations]);
  const empById = useMemo(() => Object.fromEntries(lookups.employees.map((e) => [e.id, e])), [lookups.employees]);

  async function remove(r) {
    const { error } = await supabase.from('stock_movements').delete().eq('id', r.id);
    setWeg(null);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setMsg({ kind: 'ok', text: 'Boeking verwijderd.' });
    load();
  }

  return (
    <>
      <div className="toolbar">
        <select value={mat} onChange={(e) => setMat(e.target.value)} aria-label="Artikel">
          <option value="">Alle artikelen</option>
          {materials.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Soort">
          <option value="">Alle soorten</option>
          {Object.entries(MOVEMENT_KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="inline-field">Vanaf <input type="date" value={van} onChange={(e) => setVan(e.target.value)} /></label>
      </div>
      <Message msg={msg} />
      {loading ? <p className="muted">Laden…</p> : (
        <div className="table-wrap">
          <table className="compact">
            <thead><tr><th>Datum</th><th>Soort</th><th>Artikel</th><th className="num">Aantal</th><th>Van → naar</th><th>Details</th><th>Door</th>{role === 'directeur' && <th />}</tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="muted">Geen boekingen in deze periode.</td></tr>}
              {rows.map((r) => {
                const m = matById[r.material_id];
                const plus = r.to_location_id && !r.from_location_id;
                const min = r.from_location_id && !r.to_location_id;
                return (
                  <tr key={r.id}>
                    <td>{fmtDate(r.movement_date)}</td>
                    <td><Badge tone={MOVEMENT_KIND[r.kind].tone}>{MOVEMENT_KIND[r.kind].label}</Badge></td>
                    <td>{m ? <><span className="pc-code">{m.code}</span> {m.name}</> : '—'}</td>
                    <td className="num"><strong>{plus ? '+' : min ? '−' : ''}{qty(r.quantity)}</strong> {m?.unit}</td>
                    <td className="small">{locById[r.from_location_id]?.name ?? '—'} → {locById[r.to_location_id]?.name ?? '—'}</td>
                    <td className="small">
                      {[r.supplier, r.receipt_number && `bon ${r.receipt_number}`, r.receiver_employee_id && `aan ${empById[r.receiver_employee_id]?.full_name ?? '?'}`, r.note]
                        .filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="small muted">{people[r.created_by] ?? '—'}</td>
                    {role === 'directeur' && (
                      <td className="num">
                        {weg === r.id ? (
                          <span className="actions"><button className="btn danger small" onClick={() => remove(r)}>Ja</button><button className="btn secondary small" onClick={() => setWeg(null)}>Nee</button></span>
                        ) : (
                          <button className="icon-btn" onClick={() => setWeg(r.id)} aria-label="Boeking verwijderen" title="Boeking verwijderen"><Trash2 size={15} /></button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">Een boeking kan niet worden gewijzigd. Klopt er iets niet, doe dan een telling/correctie. Alleen de directeur kan een boeking verwijderen.</p>
    </>
  );
}

// =====================================================================
// Bestellijst: alles onder de minimumvoorraad
// =====================================================================
function Bestellijst({ materials, mag, onBook }) {
  const regels = materials.map((m) => ({ ...m, bestellen: Math.ceil(Number(m.min_stock) - Number(m.warehouse_qty)) }));

  function print() {
    const w = window.open('', '_blank');
    if (!w) { window.alert('Het afdrukvenster werd geblokkeerd. Sta pop-ups toe voor deze site.'); return; }
    const perLev = {};
    regels.forEach((r) => { (perLev[r.supplier || 'Geen vaste leverancier'] ??= []).push(r); });
    w.document.write(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Bestellijst ${esc(fmtDate(today()))}</title>
    <style>body{font-family:Arial,sans-serif;color:#1d2419;font-size:12px;max-width:760px;margin:24px auto;padding:0 12px}
    h1{font-size:20px;margin:0 0 4px}h2{font-size:13px;margin:22px 0 6px;border-bottom:2px solid #9dd532;padding-bottom:4px}
    table{width:100%;border-collapse:collapse}th{text-align:left;font-size:10px;text-transform:uppercase;color:#68705c;border-bottom:1px solid #cfd5c5;padding:5px}
    td{padding:5px;border-bottom:1px solid #edf0e8}.n{text-align:right}button{background:#9dd532;border:0;border-radius:6px;padding:8px 14px;font-weight:800;cursor:pointer}
    @media print{button{display:none}}</style></head><body>
    <button onclick="window.print()">Afdrukken / opslaan als PDF</button>
    <h1>GGTECH · Bestellijst</h1><div>${esc(fmtDate(today()))} · artikelen onder de minimumvoorraad</div>
    ${Object.entries(perLev).map(([lev, rs]) => `<h2>${esc(lev)}</h2><table><thead><tr><th>Code</th><th>Omschrijving</th><th class="n">In magazijn</th><th class="n">Minimum</th><th class="n">Bestellen</th></tr></thead><tbody>
      ${rs.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td class="n">${esc(qty(r.warehouse_qty))} ${esc(r.unit)}</td><td class="n">${esc(qty(r.min_stock))}</td><td class="n"><b>${esc(qty(r.bestellen))} ${esc(r.unit)}</b></td></tr>`).join('')}
    </tbody></table>`).join('')}
    </body></html>`);
    w.document.close();
  }

  if (regels.length === 0) {
    return <div className="card empty-state"><PackagePlus size={28} aria-hidden="true" /><p>Alle artikelen zijn op voorraad. Er hoeft niets besteld te worden.</p></div>;
  }

  return (
    <>
      <div className="toolbar">
        <p className="muted small" style={{ margin: 0, flex: 1 }}>Voorstel: bijbestellen tot de minimumvoorraad. Na levering boekt u de ontvangst.</p>
        <button className="btn secondary" onClick={print}><Printer size={16} /> Bestellijst afdrukken</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Omschrijving</th><th>Leverancier</th><th className="num">In magazijn</th><th className="num">Minimum</th><th className="num">Bestellen</th><th className="num">Geschatte kosten</th>{mag && <th />}</tr></thead>
          <tbody>
            {regels.map((r) => (
              <tr key={r.id}>
                <td><span className="pc-code">{r.code}</span></td>
                <td><strong>{r.name}</strong></td>
                <td>{r.supplier || '—'}</td>
                <td className="num"><Badge tone="amber">{qty(r.warehouse_qty)} {r.unit}</Badge></td>
                <td className="num">{qty(r.min_stock)}</td>
                <td className="num"><strong>{qty(r.bestellen)} {r.unit}</strong></td>
                <td className="num">{r.cost_price === null ? '—' : money(r.bestellen * Number(r.cost_price), r.currency)}</td>
                {mag && <td className="num"><button className="btn secondary small" onClick={() => onBook(r)}>Ontvangst boeken</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}