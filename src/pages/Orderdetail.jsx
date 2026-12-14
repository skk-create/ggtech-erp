import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Check, Copy, Eye, EyeOff, FilePlus2, FileText, FolderPlus, Plus, Printer, RotateCcw, Save, Send, Trash2, X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, Message, addDays, dbError, fmtDate, money, today } from '../components/ui';
import {
  PAY_STATUS, QUOTE_STATUS, buildOrderHtml, calcTotals, groupLines, loadLogoDataUrl, longDate, openPrintWindow, writePrintWindow,
} from '../lib/orders';

const COMMON = ['customer_id', 'project_id', 'recipient_name', 'attention_to', 'address', 'contact_persons', 'contact_numbers',
  'place', 'subject', 'work_items', 'currency', 'labor_amount', 'discount_amount', 'vat_enabled', 'vat_percentage', 'payment_terms', 'notes'];
const QUOTE_ONLY = ['quote_date', 'deposit_percentage', 'valid_until'];
const INVOICE_ONLY = ['invoice_date', 'due_date', 'cancelled', 'cancelled_reason'];
const NUMS = ['labor_amount', 'discount_amount', 'vat_percentage', 'deposit_percentage'];
const NULLABLE = ['customer_id', 'project_id', 'valid_until', 'due_date'];

let tmp = 0;
const newKey = () => `n${++tmp}`;
const extraTitel = () => `Extra materialen d.d. ${longDate(today())}`;

function emptyLine(title = '') {
  return { key: newKey(), id: null, group_title: title, description: '', quantity: 1, unit: 'st.', unit_price: '', material_id: null };
}

export default function OrderDetail({ type }) {
  const isQuote = type === 'offerte';
  const base = isQuote ? '/offertes' : '/facturen';
  const T = isQuote
    ? { table: 'quotes', view: 'quote_overview', lines: 'quote_lines', fk: 'quote_id', date: 'quote_date', naam: 'Offerte', module: 'offertes' }
    : { table: 'invoices', view: 'invoice_overview', lines: 'invoice_lines', fk: 'invoice_id', date: 'invoice_date', naam: 'Factuur', module: 'facturen' };

  const { id } = useParams();
  const nieuw = id === 'nieuw';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { canEdit, canView, role } = useAuth();
  const isDirecteur = role === 'directeur';
  const zietMaterialen = canView('materialen'); // boolean, zodat herladen niet afhangt van een nieuwe functie na token-verversing

  const [doc, setDoc] = useState(null);
  const [groups, setGroups] = useState([]);
  const [payments, setPayments] = useState([]);
  const [company, setCompany] = useState({});
  const [customers, setCustomers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [afwijzen, setAfwijzen] = useState(null); // reden-tekst tijdens afwijzen
  const [confirmDelete, setConfirmDelete] = useState(false);

  // ---------- Laden ----------
  const load = useCallback(async () => {
    setMsg(null);
    const [cs, cu, pr, ma] = await Promise.all([
      supabase.from('company_settings').select('*').limit(1).maybeSingle(),
      supabase.from('customers').select('*').order('name'),
      supabase.from('projects').select('id, code, name, customer_id, address, status').order('code'),
      zietMaterialen ? supabase.from('materials').select('id, code, name, unit').eq('active', true).order('name') : Promise.resolve({ data: [] }),
    ]);
    const c = cs.data ?? {};
    setCompany(c);
    if (c.logo_path) loadLogoDataUrl(supabase, c.logo_path).then((src) => src && setCompany((x) => ({ ...x, logo_src: src })));
    setCustomers(cu.data ?? []);
    setProjects(pr.data ?? []);
    setMaterials(ma.data ?? []);

    if (nieuw) {
      const kopie = params.get('kopie');
      let start = {
        recipient_name: '', attention_to: '', address: '', contact_persons: '', contact_numbers: '', subject: '', work_items: '',
        customer_id: '', project_id: '', currency: 'SRD', labor_amount: 0, discount_amount: 0, vat_enabled: false,
        vat_percentage: c.vat_percentage ?? 10, payment_terms: c.payment_terms ?? '', notes: '', place: c.city || 'Wanica',
        quote_date: today(), deposit_percentage: 0, valid_until: addDays(today(), c.quote_validity_days ?? 30),
        invoice_date: today(), due_date: addDays(today(), c.invoice_due_days ?? 14), cancelled: false, cancelled_reason: '',
        status: 'concept',
      };
      let startLines = [emptyLine()];
      if (kopie) {
        const [{ data: src }, { data: srcLines }] = await Promise.all([
          supabase.from(T.table).select('*').eq('id', kopie).maybeSingle(),
          supabase.from(T.lines).select('*').eq(T.fk, kopie).order('position'),
        ]);
        if (src) {
          COMMON.forEach((k) => { start[k] = src[k] ?? start[k]; });
          if (isQuote) start.deposit_percentage = src.deposit_percentage;
          startLines = (srcLines ?? []).map((l) => ({ ...l, key: newKey(), id: null }));
        }
      }
      const pid = params.get('project');
      const p = (pr.data ?? []).find((x) => x.id === pid);
      if (p) {
        const cust = (cu.data ?? []).find((x) => x.id === p.customer_id);
        start = { ...start, project_id: p.id, customer_id: p.customer_id ?? '', recipient_name: cust?.name ?? '', address: p.address || cust?.address || '', subject: p.name };
      }
      setDoc(start);
      setGroups(toGroups(startLines));
      setPayments([]);
      setDirty(false);
      return;
    }

    const [d, l, pm] = await Promise.all([
      supabase.from(T.view).select('*').eq('id', id).maybeSingle(),
      supabase.from(T.lines).select('*').eq(T.fk, id).order('position'),
      isQuote ? Promise.resolve({ data: [] }) : supabase.from('payments').select('*').eq('invoice_id', id).order('payment_date'),
    ]);
    if (!d.data) { setMsg({ kind: 'err', text: `${T.naam} niet gevonden of geen toegang.` }); setDoc(false); return; }
    const row = { ...d.data };
    Object.keys(row).forEach((k) => { if (row[k] === null && !['approved_by', 'approved_at', 'submitted_at'].includes(k)) row[k] = ''; });
    setDoc(row);
    setGroups(toGroups((l.data ?? []).map((x) => ({ ...x, key: x.id }))));
    setPayments(pm.data ?? []);
    setDirty(false);
  }, [id, nieuw, isQuote, params, zietMaterialen, T.table, T.view, T.lines, T.fk, T.naam]);

  useEffect(() => { load(); }, [load]);

  // ---------- Afgeleid ----------
  const flatLines = useMemo(() => {
    let pos = 0;
    return groups.flatMap((g) => g.lines.map((l) => ({ ...l, group_title: g.title, position: ++pos })));
  }, [groups]);
  const paidTotal = payments.reduce((s, p) => s + Number(p.amount), 0);
  const totals = doc ? calcTotals(doc, flatLines.filter((l) => l.description.trim()), paidTotal) : null;
  const status = doc?.status;
  const magBewerken = doc && (isQuote ? canEdit('offertes') && (status !== 'goedgekeurd' || isDirecteur) : canEdit('facturen'));
  const vastgelegd = isQuote && status === 'goedgekeurd';

  // ---------- Live voorbeeld (fase 5) ----------
  // Toont de PDF naast het formulier en werkt mee terwijl u typt. De keuze aan/uit onthoudt de browser.
  const [voorbeeld, setVoorbeeld] = useState(() => {
    try { return window.localStorage.getItem('ggtech.voorbeeld') === '1'; } catch { return false; }
  });
  const [voorbeeldHtml, setVoorbeeldHtml] = useState('');
  useEffect(() => {
    try { window.localStorage.setItem('ggtech.voorbeeld', voorbeeld ? '1' : '0'); } catch { /* niet beschikbaar */ }
  }, [voorbeeld]);
  useEffect(() => {
    if (!voorbeeld || !doc) return undefined;
    const t = window.setTimeout(() => {
      setVoorbeeldHtml(buildOrderHtml({
        type,
        doc: { ...doc, order_number: doc.order_number || '(volgt bij opslaan)', quote_date: doc.quote_date || today(), invoice_date: doc.invoice_date || today() },
        lines: flatLines.filter((l) => l.description.trim()),
        company,
        payments,
      }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [voorbeeld, doc, flatLines, company, payments, type]);

  // ---------- Bewerken ----------
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setDoc((d) => ({ ...d, [k]: v }));
    setDirty(true);
  };
  function kiesKlant(e) {
    const c = customers.find((x) => x.id === e.target.value);
    setDoc((d) => ({
      ...d, customer_id: e.target.value,
      recipient_name: c ? c.name : d.recipient_name,
      address: c?.address || d.address,
      contact_numbers: d.contact_numbers || c?.phone || '',
    }));
    setDirty(true);
  }
  function kiesProject(e) {
    const p = projects.find((x) => x.id === e.target.value);
    setDoc((d) => {
      const n = { ...d, project_id: e.target.value };
      if (p && !d.customer_id && p.customer_id) {
        const c = customers.find((x) => x.id === p.customer_id);
        if (c) { n.customer_id = c.id; n.recipient_name = d.recipient_name || c.name; n.address = d.address || p.address || c.address; }
      }
      if (p && !d.subject) n.subject = p.name;
      return n;
    });
    setDirty(true);
  }
  function updateLine(gi, li, k, v) {
    setGroups((gs) => gs.map((g, i) => (i !== gi ? g : {
      ...g,
      lines: g.lines.map((l, j) => {
        if (j !== li) return l;
        const n = { ...l, [k]: v };
        if (k === 'description') {
          const m = materials.find((x) => x.name === v);
          n.material_id = m ? m.id : null;
          if (m && (!l.unit || l.unit === 'st.')) n.unit = m.unit === 'stuk' ? 'st.' : m.unit;
        }
        return n;
      }),
    })));
    setDirty(true);
  }
  const addLine = (gi) => { setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, lines: [...g.lines, emptyLine(g.title)] } : g))); setDirty(true); };
  const removeLine = (gi, li) => { setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, lines: g.lines.filter((_, j) => j !== li) } : g))); setDirty(true); };
  const addGroup = () => { setGroups((gs) => [...gs, { key: newKey(), title: extraTitel(), lines: [emptyLine()] }]); setDirty(true); };
  const renameGroup = (gi, title) => { setGroups((gs) => gs.map((g, i) => (i === gi ? { ...g, title } : g))); setDirty(true); };
  const removeGroup = (gi) => { setGroups((gs) => gs.filter((_, i) => i !== gi)); setDirty(true); };

  // ---------- Opslaan ----------
  async function save() {
    setMsg(null);
    if (!doc.recipient_name.trim()) { setMsg({ kind: 'err', text: 'Vul in aan wie de ' + T.naam.toLowerCase() + ' is (opdrachtgever).' }); return null; }
    const lines = flatLines.filter((l) => l.description.trim());
    if (lines.some((l) => Number(l.quantity) < 0 || Number(l.unit_price) < 0)) { setMsg({ kind: 'err', text: 'Aantallen en prijzen mogen niet negatief zijn.' }); return null; }
    setBusy(true);
    try {
      const header = {};
      [...COMMON, ...(isQuote ? QUOTE_ONLY : INVOICE_ONLY)].forEach((k) => {
        let v = doc[k];
        if (typeof v === 'string') v = v.trim();
        if (NUMS.includes(k)) v = Number(v || 0);
        if (NULLABLE.includes(k) && !v) v = null;
        header[k] = v;
      });

      // Nieuwe opdrachtgever automatisch als klant bewaren.
      if (!header.customer_id && header.recipient_name) {
        const bestaand = customers.find((c) => c.name.toLowerCase() === header.recipient_name.toLowerCase());
        if (bestaand) header.customer_id = bestaand.id;
        else {
          const { data: nc, error: ce } = await supabase.from('customers')
            .insert({ name: header.recipient_name, address: header.address, phone: header.contact_numbers }).select('id').single();
          if (!ce) header.customer_id = nc.id;
        }
      }

      let docId = id;
      if (nieuw) {
        const { data: nr, error: ne } = await supabase.rpc('next_order_number', { p_date: header[T.date] || today() });
        if (ne) throw ne;
        const { data, error } = await supabase.from(T.table).insert({ ...header, order_number: nr }).select('id').single();
        if (error) throw error;
        docId = data.id;
      } else {
        const { error } = await supabase.from(T.table).update(header).eq('id', id);
        if (error) throw error;
      }

      const rows = lines.map((l) => ({
        id: l.id || window.crypto.randomUUID(),
        [T.fk]: docId,
        group_title: l.group_title.trim(),
        position: l.position,
        description: l.description.trim(),
        quantity: Number(l.quantity || 0),
        unit: (l.unit || '').trim(),
        unit_price: Number(l.unit_price || 0),
        material_id: l.material_id || null,
      }));
      if (rows.length) {
        const { error } = await supabase.from(T.lines).upsert(rows);
        if (error) throw error;
      }
      let del = supabase.from(T.lines).delete().eq(T.fk, docId);
      if (rows.length) del = del.not('id', 'in', `(${rows.map((r) => r.id).join(',')})`);
      const { error: de } = await del;
      if (de) throw de;

      setDirty(false);
      if (nieuw) { navigate(`${base}/${docId}`, { replace: true }); return docId; }
      await load();
      setMsg({ kind: 'ok', text: 'Opgeslagen.' });
      return docId;
    } catch (err) {
      setMsg({ kind: 'err', text: dbError(err) });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(nieuweStatus, reden = '') {
    if (dirty && magBewerken) { const ok = await save(); if (!ok) return; }
    setBusy(true);
    const patch = { status: nieuweStatus };
    if (nieuweStatus === 'afgewezen') patch.rejection_reason = reden.trim();
    const { error } = await supabase.from('quotes').update(patch).eq('id', id);
    setBusy(false);
    setAfwijzen(null);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    await load();
    setMsg({ kind: 'ok', text: {
      ter_goedkeuring: 'Verstuurd ter goedkeuring. De directeur ziet hem op het dashboard.',
      goedgekeurd: 'Offerte goedgekeurd.', afgewezen: 'Offerte afgewezen.', concept: 'Offerte staat weer op concept.',
    }[nieuweStatus] });
  }

  async function omzetten() {
    setBusy(true);
    const { data, error } = await supabase.rpc('convert_quote_to_invoice', { p_quote_id: id });
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    navigate(`/facturen/${data}`);
  }

  // Fase 5: van een goedgekeurde offerte met één klik een project maken (klant, adres, budget, checklist).
  async function projectMaken() {
    if (dirty && magBewerken) { const ok = await save(); if (!ok) return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('create_project_from_quote', { p_quote_id: id });
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    navigate(`/projecten/${data}`);
  }

  async function verwijderen() {
    setBusy(true);
    const { error } = await supabase.from(T.table).delete().eq('id', id);
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); setConfirmDelete(false); return; }
    navigate(base);
  }

  function afdrukken() {
    const w = openPrintWindow();
    if (!w) return;
    writePrintWindow(w, buildOrderHtml({
      type, doc, lines: flatLines.filter((l) => l.description.trim()), company, payments,
    }));
  }

  // ---------- Weergave ----------
  if (doc === null) return <p className="muted">Laden…</p>;
  if (doc === false) return <><Link to={base} className="back-link"><ArrowLeft size={16} /> Terug</Link><Message msg={msg} /></>;

  const projById = Object.fromEntries(projects.map((p) => [p.id, p]));
  const cur = doc.currency || 'SRD';
  const statusBadge = isQuote
    ? <Badge tone={QUOTE_STATUS[status]?.tone ?? 'grey'}>{QUOTE_STATUS[status]?.label ?? status}</Badge>
    : doc.pay_status && <Badge tone={PAY_STATUS[doc.pay_status]?.tone ?? 'grey'}>{PAY_STATUS[doc.pay_status]?.label}</Badge>;

  return (
    <>
      <Link to={base} className="back-link"><ArrowLeft size={16} /> {isQuote ? 'Alle offertes' : 'Alle facturen'}</Link>
      <div className="page-head">
        <div>
          <h1>{nieuw ? `Nieuwe ${T.naam.toLowerCase()}` : `${T.naam} ${doc.order_number}`} {!nieuw && statusBadge}</h1>
          <p className="sub">
            {nieuw ? 'Het ordernummer wordt toegekend bij het opslaan (jaar + maand + volgnummer).' : [doc.recipient_name, doc.subject].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="actions">
          <button className="btn secondary" onClick={() => setVoorbeeld(!voorbeeld)} aria-pressed={voorbeeld}>
            {voorbeeld ? <EyeOff size={16} /> : <Eye size={16} />} {voorbeeld ? 'Voorbeeld verbergen' : 'Live voorbeeld'}
          </button>
          {!nieuw && <button className="btn secondary" onClick={afdrukken}><Printer size={16} /> PDF / afdrukken</button>}
          {!nieuw && canEdit(T.module) && (
            <button className="btn secondary" onClick={() => navigate(`${base}/nieuw?kopie=${id}`)} title="Kopie maken als nieuwe concept"><Copy size={16} /> Kopie</button>
          )}
          {magBewerken && <button className="btn" onClick={save} disabled={busy || (!dirty && !nieuw)}><Save size={16} /> {busy ? 'Bezig…' : 'Opslaan'}</button>}
        </div>
      </div>

      {/* Goedkeuren vanaf de telefoon */}
      {isQuote && !nieuw && isDirecteur && status === 'ter_goedkeuring' && (
        <div className="card approve-box">
          <div>
            <strong>Deze offerte wacht op uw goedkeuring</strong>
            <span className="muted small">Totaal {money(totals.total, cur)} · {doc.recipient_name}</span>
          </div>
          {afwijzen === null ? (
            <div className="actions">
              <button className="btn" onClick={() => setStatus('goedgekeurd')} disabled={busy}><Check size={16} /> Goedkeuren</button>
              <button className="btn danger" onClick={() => setAfwijzen('')} disabled={busy}><X size={16} /> Afwijzen</button>
            </div>
          ) : (
            <div className="reject-form">
              <input autoFocus value={afwijzen} onChange={(e) => setAfwijzen(e.target.value)} placeholder="Reden (optioneel), bijv. prijs te hoog" aria-label="Reden van afwijzen" />
              <button className="btn danger" onClick={() => setStatus('afgewezen', afwijzen)} disabled={busy}>Afwijzen</button>
              <button className="btn secondary" onClick={() => setAfwijzen(null)}>Annuleren</button>
            </div>
          )}
        </div>
      )}
      {isQuote && status === 'afgewezen' && doc.rejection_reason && (
        <p className="form-msg err">Afgewezen: {doc.rejection_reason}</p>
      )}
      {vastgelegd && !isDirecteur && <p className="note-box">Deze offerte is goedgekeurd en ligt vast. Alleen de directeur kan hem nog wijzigen of heropenen.</p>}

      <Message msg={msg} />

      <div className={`order-layout${voorbeeld ? ' with-preview' : ''}`}>
        <fieldset className="plain order-main" disabled={!magBewerken}>
          {/* Opdrachtgever */}
          <section className="card">
            <h2 className="section-title">Opdrachtgever</h2>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="o-cust">Klant uit de lijst</label>
                <select id="o-cust" value={doc.customer_id} onChange={kiesKlant}>
                  <option value="">Nieuwe of andere klant</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="o-proj">Project</label>
                <select id="o-proj" value={doc.project_id} onChange={kiesProject}>
                  <option value="">Geen project</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                </select>
              </div>
              <div className="field full"><label htmlFor="o-rec">{isQuote ? 'Aan' : 'Opdrachtgever'} *</label><input id="o-rec" value={doc.recipient_name} onChange={set('recipient_name')} placeholder="Bedrijfs- of klantnaam" /></div>
              <div className="field"><label htmlFor="o-att">Ten aanzien van</label><input id="o-att" value={doc.attention_to} onChange={set('attention_to')} placeholder="Bijv. dhr. Bhondoe D." /></div>
              <div className="field"><label htmlFor="o-adr">Adres</label><input id="o-adr" value={doc.address} onChange={set('address')} /></div>
              <div className="field"><label htmlFor="o-cp">Contactperso(o)n(en)</label><input id="o-cp" value={doc.contact_persons} onChange={set('contact_persons')} placeholder="Bijv. dhr. Nagai en dhr. Kalloe" /></div>
              <div className="field"><label htmlFor="o-cn">Contact nummers</label><input id="o-cn" value={doc.contact_numbers} onChange={set('contact_numbers')} placeholder="+597 …" /></div>
            </div>
          </section>

          {/* Betreft en werkzaamheden */}
          <section className="card">
            <h2 className="section-title">Betreft</h2>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="o-date">Datum</label>
                <input id="o-date" type="date" value={doc[T.date]} onChange={set(T.date)} />
              </div>
              <div className="field"><label htmlFor="o-place">Plaats</label><input id="o-place" value={doc.place} onChange={set('place')} /></div>
              <div className="field full"><label htmlFor="o-subj">Betreft</label><input id="o-subj" value={doc.subject} onChange={set('subject')} placeholder="Bijv. Generator installatie" /></div>
              <div className="field full">
                <label htmlFor="o-work">Te verrichten werkzaamheden (optioneel, één per regel)</label>
                <textarea id="o-work" rows={4} value={doc.work_items} onChange={set('work_items')} placeholder={'Het opstarten en functioneel testen van de generator installatie.\nHet verplaatsen van de generator met assistentie.'} />
              </div>
            </div>
          </section>

          {/* Begroting */}
          <section className="card">
            <div className="mini-head">
              <h2 className="section-title">Begroting</h2>
              <label className="inline-field">Valuta
                <select value={cur} onChange={set('currency')} disabled={!isQuote && payments.length > 0}>
                  <option>SRD</option><option>USD</option><option>EUR</option>
                </select>
              </label>
            </div>
            <datalist id="o-materials">{materials.map((m) => <option key={m.id} value={m.name}>{m.code}</option>)}</datalist>
            {groups.map((g, gi) => (
              <div className="line-group" key={g.key}>
                {gi > 0 && (
                  <div className="group-head">
                    <input value={g.title} onChange={(e) => renameGroup(gi, e.target.value)} aria-label="Titel van de groep" />
                    <button type="button" className="icon-btn" onClick={() => removeGroup(gi)} aria-label="Groep verwijderen" title="Groep verwijderen"><Trash2 size={15} /></button>
                  </div>
                )}
                <div className="lines-head" aria-hidden="true">
                  <span>Omschrijving</span><span>Aantal</span><span>Eenheid</span><span>Prijs per eenheid</span><span className="num">Totaal</span><span />
                </div>
                {g.lines.map((l, li) => (
                  <div className="line-row" key={l.key}>
                    <input className="l-desc" list="o-materials" value={l.description} onChange={(e) => updateLine(gi, li, 'description', e.target.value)} placeholder="Omschrijving" aria-label="Omschrijving" />
                    <input className="l-qty" type="number" min="0" step="0.01" inputMode="decimal" value={l.quantity} onChange={(e) => updateLine(gi, li, 'quantity', e.target.value)} aria-label="Aantal" />
                    <input className="l-unit" value={l.unit} onChange={(e) => updateLine(gi, li, 'unit', e.target.value)} aria-label="Eenheid" placeholder="st." />
                    <input className="l-price" type="number" min="0" step="0.01" inputMode="decimal" value={l.unit_price} onChange={(e) => updateLine(gi, li, 'unit_price', e.target.value)} aria-label="Prijs per eenheid" placeholder="0,00" />
                    <span className="l-total">{money(Number(l.quantity || 0) * Number(l.unit_price || 0), cur)}</span>
                    <button type="button" className="icon-btn" onClick={() => removeLine(gi, li)} aria-label="Regel verwijderen"><Trash2 size={15} /></button>
                  </div>
                ))}
                <button type="button" className="btn secondary small" onClick={() => addLine(gi)}><Plus size={14} /> Regel</button>
              </div>
            ))}
            <button type="button" className="btn secondary small" onClick={addGroup}><FilePlus2 size={14} /> Groep toevoegen (bijv. extra materialen)</button>
          </section>

          {/* Voorwaarden */}
          <section className="card">
            <h2 className="section-title">Voorwaarden</h2>
            <div className="form-grid">
              {isQuote ? (
                <>
                  <div className="field"><label htmlFor="o-valid">Geldig tot</label><input id="o-valid" type="date" value={doc.valid_until} onChange={set('valid_until')} /></div>
                  <div className="field"><label htmlFor="o-dep">Aanbetaling bij akkoord (%)</label><input id="o-dep" type="number" min="0" max="100" step="1" value={doc.deposit_percentage} onChange={set('deposit_percentage')} /></div>
                </>
              ) : (
                <>
                  <div className="field"><label htmlFor="o-due">Vervaldatum</label><input id="o-due" type="date" min={doc.invoice_date} value={doc.due_date} onChange={set('due_date')} /></div>
                  <div className="field field-end"><label className="check"><input type="checkbox" checked={doc.cancelled} onChange={set('cancelled')} /> Factuur geannuleerd</label></div>
                  {doc.cancelled && <div className="field full"><label htmlFor="o-canc">Reden annulering</label><input id="o-canc" value={doc.cancelled_reason} onChange={set('cancelled_reason')} /></div>}
                </>
              )}
              <div className="field full"><label htmlFor="o-terms">Betalingsvoorwaarden</label><textarea id="o-terms" rows={2} value={doc.payment_terms} onChange={set('payment_terms')} /></div>
              <div className="field full"><label htmlFor="o-notes">Interne notitie (komt niet op de PDF)</label><textarea id="o-notes" rows={2} value={doc.notes} onChange={set('notes')} /></div>
            </div>
          </section>
        </fieldset>

        {/* Totalen en acties */}
        <aside className="order-side">
          <div className="card totals-card">
            <h2 className="section-title">Totaal</h2>
            <fieldset className="plain" disabled={!magBewerken}>
              <div className="field"><label htmlFor="o-lab">Arbeidsloon</label><input id="o-lab" type="number" min="0" step="0.01" inputMode="decimal" value={doc.labor_amount} onChange={set('labor_amount')} /></div>
              <div className="field"><label htmlFor="o-disc">Korting</label><input id="o-disc" type="number" min="0" step="0.01" inputMode="decimal" value={doc.discount_amount} onChange={set('discount_amount')} /></div>
              <div className="vat-row">
                <label className="check"><input type="checkbox" checked={doc.vat_enabled} onChange={set('vat_enabled')} /> BTW</label>
                {doc.vat_enabled && <><input type="number" min="0" max="100" step="0.5" value={doc.vat_percentage} onChange={set('vat_percentage')} aria-label="BTW-percentage" /> %</>}
              </div>
            </fieldset>
            <dl className="totals">
              <dt>Materiaal totaal</dt><dd>{money(totals.material, cur)}</dd>
              {totals.labor > 0 && <><dt>Arbeidsloon</dt><dd>{money(totals.labor, cur)}</dd></>}
              {totals.discount > 0 && <><dt>Korting</dt><dd>− {money(totals.discount, cur)}</dd></>}
              <dt>Subtotaal</dt><dd>{money(totals.subtotal, cur)}</dd>
              {doc.vat_enabled && <><dt>BTW {Number(doc.vat_percentage).toLocaleString('nl-NL')}%</dt><dd>{money(totals.vat, cur)}</dd></>}
              <dt className="grand">Totaal</dt><dd className="grand">{money(totals.total, cur)}</dd>
              {isQuote && totals.deposit > 0 && <><dt>Aanbetaling ({Number(doc.deposit_percentage)}%)</dt><dd>{money(totals.deposit, cur)}</dd></>}
              {!isQuote && !nieuw && <><dt>Betaald</dt><dd>{money(totals.paid, cur)}</dd><dt className="grand">Openstaand</dt><dd className="grand">{money(totals.open, cur)}</dd></>}
            </dl>
            {doc.vat_enabled && !company.fin_number && <p className="small muted">Tip: vul het Fin.-nummer in bij Beheer → Bedrijfsgegevens; dat komt naast de BTW op de PDF.</p>}
            {dirty && !nieuw && <p className="small warn-text">Niet opgeslagen wijzigingen.</p>}
          </div>

          {isQuote && !nieuw && (
            <div className="card side-actions">
              <h2 className="section-title">Status</h2>
              <p className="small muted">
                {status === 'concept' && 'Concept: nog niet verstuurd ter goedkeuring.'}
                {status === 'ter_goedkeuring' && `Ter goedkeuring sinds ${fmtDate(doc.submitted_at)}.`}
                {status === 'goedgekeurd' && `Goedgekeurd op ${fmtDate(doc.approved_at)}.`}
                {status === 'afgewezen' && `Afgewezen op ${fmtDate(doc.approved_at)}.`}
              </p>
              {canEdit('offertes') && ['concept', 'afgewezen'].includes(status) && (
                <button className="btn full" onClick={() => setStatus('ter_goedkeuring')} disabled={busy}><Send size={15} /> Ter goedkeuring sturen</button>
              )}
              {isDirecteur && status === 'concept' && (
                <button className="btn secondary full" onClick={() => setStatus('goedgekeurd')} disabled={busy}><Check size={15} /> Direct goedkeuren</button>
              )}
              {isDirecteur && ['goedgekeurd', 'afgewezen'].includes(status) && !doc.invoice_id && (
                <button className="btn secondary full" onClick={() => setStatus('concept')} disabled={busy}><RotateCcw size={15} /> Heropenen als concept</button>
              )}
              {status === 'goedgekeurd' && (doc.invoice_id ? (
                <Link className="btn secondary full" to={`/facturen/${doc.invoice_id}`}><FileText size={15} /> Naar de factuur</Link>
              ) : canEdit('facturen') && (
                <button className="btn full" onClick={omzetten} disabled={busy}><FileText size={15} /> Omzetten naar factuur</button>
              ))}
              {status === 'goedgekeurd' && !doc.project_id && canEdit('projecten') && (
                <>
                  <button className="btn secondary full" onClick={projectMaken} disabled={busy}><FolderPlus size={15} /> Project aanmaken</button>
                  <p className="small muted">Maakt een project met de klant, het adres, het offertetotaal als budget en de werkzaamheden als checklist.</p>
                </>
              )}
            </div>
          )}

          {!isQuote && !nieuw && (
            <Betalingen invoiceId={id} payments={payments} open={totals.open} currency={cur} mag={canEdit('facturen') || canEdit('financien')} onChanged={load} />
          )}

          {!nieuw && doc.project_id && projById[doc.project_id] && (
            <p className="small muted">Project: <Link to={`/projecten/${doc.project_id}`}>{projById[doc.project_id].code} · {projById[doc.project_id].name}</Link></p>
          )}
          {!isQuote && doc.quote_id && <p className="small muted">Gemaakt van <Link to={`/offertes/${doc.quote_id}`}>offerte {doc.order_number}</Link></p>}

          {!nieuw && isDirecteur && (
            confirmDelete ? (
              <div className="card confirm-box">
                <p><strong>{T.naam} verwijderen?</strong> {isQuote ? '' : 'Ook de betalingen verdwijnen.'} Dit kan niet ongedaan worden.</p>
                <div className="actions">
                  <button className="btn danger" onClick={verwijderen} disabled={busy}>Ja, verwijderen</button>
                  <button className="btn secondary" onClick={() => setConfirmDelete(false)}>Nee</button>
                </div>
              </div>
            ) : (
              <button className="btn danger small" onClick={() => setConfirmDelete(true)}><Trash2 size={14} /> {T.naam} verwijderen</button>
            )
          )}
        </aside>
        {voorbeeld && <Voorbeeld html={voorbeeldHtml} />}
      </div>
    </>
  );
}

// Het voorbeeld zelf: dezelfde opmaak als de PDF, verkleind tot de breedte van het paneel.
// Geen scripts in het voorbeeld (sandbox), dus ook geen afdrukknop of pop-ups.
function Voorbeeld({ html }) {
  const box = useRef(null);
  const [zoom, setZoom] = useState(0.7);
  useEffect(() => {
    const el = box.current;
    if (!el || !window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(([e]) => setZoom(Math.min(1, Math.max(0.35, (e.contentRect.width - 8) / 760))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const doc = html.replace('</head>', `<style>html{zoom:${zoom.toFixed(3)}} .bar{display:none!important} body{background:#fff}</style></head>`);
  return (
    <section className="card order-preview" ref={box} aria-label="Live voorbeeld">
      <div className="order-preview-head">
        <strong>Live voorbeeld</strong>
        <span className="small muted">Zo ziet de PDF eruit. Werkt mee terwijl u typt.</span>
      </div>
      {html ? <iframe title="Voorbeeld van de PDF" sandbox="" srcDoc={doc} /> : <p className="muted small">Voorbeeld wordt gemaakt…</p>}
    </section>
  );
}

function toGroups(lines) {
  const g = groupLines(lines).map((x) => ({ key: newKey(), title: x.title, lines: x.lines }));
  if (!g.length || g[0].title !== '') g.unshift({ key: newKey(), title: '', lines: g.length ? [] : [emptyLine()] });
  return g;
}

function Betalingen({ invoiceId, payments, open, currency, mag, onChanged }) {
  const [form, setForm] = useState({ payment_date: today(), amount: '', kind: 'betaling', method: 'bank', note: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function add(e) {
    e.preventDefault();
    const amount = Number(form.amount || open);
    if (!(amount > 0)) { setMsg({ kind: 'err', text: 'Vul een bedrag in.' }); return; }
    setBusy(true);
    const { error } = await supabase.from('payments').insert({ invoice_id: invoiceId, ...form, amount, note: form.note.trim() });
    setBusy(false);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    setMsg(amount > open ? { kind: 'err', text: 'Let op: er is meer betaald dan openstond.' } : null);
    setForm({ ...form, amount: '', note: '' });
    onChanged();
  }
  async function remove(p) {
    const { error } = await supabase.from('payments').delete().eq('id', p.id);
    if (error) { setMsg({ kind: 'err', text: dbError(error) }); return; }
    onChanged();
  }

  return (
    <div className="card">
      <h2 className="section-title">Betalingen</h2>
      {payments.length === 0 ? <p className="small muted">Nog geen betalingen ontvangen.</p> : (
        <ul className="pay-list">
          {payments.map((p) => (
            <li key={p.id}>
              <span><strong>{money(p.amount, p.currency)}</strong> <span className="muted small">{fmtDate(p.payment_date)} · {p.kind === 'aanbetaling' ? 'aanbetaling' : 'betaling'} · {p.method}{p.note && ` · ${p.note}`}</span></span>
              {mag && <button className="icon-btn" onClick={() => remove(p)} aria-label="Betaling verwijderen"><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
      {mag && open > 0 && (
        <form onSubmit={add} className="pay-form">
          <div className="form-grid">
            <div className="field"><label htmlFor="p-date">Datum</label><input id="p-date" type="date" value={form.payment_date} onChange={set('payment_date')} /></div>
            <div className="field"><label htmlFor="p-amt">Bedrag ({currency})</label><input id="p-amt" type="number" min="0.01" step="0.01" inputMode="decimal" value={form.amount} onChange={set('amount')} placeholder={String(open)} /></div>
            <div className="field">
              <label htmlFor="p-kind">Soort</label>
              <select id="p-kind" value={form.kind} onChange={set('kind')}><option value="betaling">Betaling</option><option value="aanbetaling">Aanbetaling</option></select>
            </div>
            <div className="field">
              <label htmlFor="p-meth">Via</label>
              <select id="p-meth" value={form.method} onChange={set('method')}><option value="bank">Bank</option><option value="contant">Contant</option><option value="cheque">Cheque</option></select>
            </div>
            <div className="field full"><label htmlFor="p-note">Opmerking</label><input id="p-note" value={form.note} onChange={set('note')} /></div>
          </div>
          <Message msg={msg} />
          <div className="actions modal-actions"><button className="btn" disabled={busy}><Plus size={15} /> Betaling registreren</button></div>
          <p className="small muted">Laat het bedrag leeg voor het volledige openstaande bedrag.</p>
        </form>
      )}
      {mag && open <= 0 && <Message msg={msg} />}
    </div>
  );
}