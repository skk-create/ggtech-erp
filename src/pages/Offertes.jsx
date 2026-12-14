import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Plus, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, Message, fmtDate, money } from '../components/ui';
import { QUOTE_STATUS } from '../lib/orders';

export default function Offertes() {
  const { canEdit, role } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(role === 'directeur' ? 'ter_goedkeuring' : 'open');

  useEffect(() => {
    supabase.from('quote_overview').select('*').order('quote_date', { ascending: false }).order('order_number', { ascending: false })
      .then(({ data, error }) => {
        if (error) setMsg({ kind: 'err', text: 'Offertes konden niet worden geladen.' });
        setRows(data ?? []);
        setLoading(false);
      });
  }, []);

  const telling = Object.fromEntries(Object.keys(QUOTE_STATUS).map((k) => [k, rows.filter((r) => r.status === k).length]));
  // Directeur zonder openstaande goedkeuringen: toon de open offertes.
  const effFilter = filter === 'ter_goedkeuring' && !loading && telling.ter_goedkeuring === 0 && role === 'directeur' ? 'open' : filter;

  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (effFilter === 'open' && !['concept', 'ter_goedkeuring'].includes(r.status)) return false;
      if (!['open', 'alle'].includes(effFilter) && r.status !== effFilter) return false;
      return !s || [r.order_number, r.recipient_name, r.subject, r.attention_to].some((v) => (v || '').toLowerCase().includes(s));
    });
  }, [rows, q, effFilter]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Offertes</h1>
          <p className="sub"></p>
        </div>
        {canEdit('offertes') && <button className="btn" onClick={() => navigate('/offertes/nieuw')}><Plus size={16} /> Nieuwe offerte</button>}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Concept</div><div className="stat-value">{telling.concept ?? 0}</div></div>
        <div className="card"><div className="stat-label">Wacht op goedkeuring</div><div className={`stat-value${telling.ter_goedkeuring ? ' warn' : ''}`}>{telling.ter_goedkeuring ?? 0}</div></div>
        <div className="card"><div className="stat-label">Goedgekeurd</div><div className="stat-value">{telling.goedgekeurd ?? 0}</div></div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op ordernummer of klant" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek offerte" />
        </label>
        <select value={effFilter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter op status">
          <option value="open">Open (concept en ter goedkeuring)</option>
          {Object.entries(QUOTE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          <option value="alle">Alle offertes</option>
        </select>
      </div>

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state">
          <FileText size={28} aria-hidden="true" />
          <p>{rows.length === 0 ? 'Er zijn nog geen offertes.' : 'Geen offertes met deze zoekopdracht of filter.'}</p>
          {rows.length === 0 && canEdit('offertes')}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="clickable">
            <thead><tr><th>Nr.</th><th>Datum</th><th>Aan</th><th>Betreft</th><th className="num">Totaal</th><th>Status</th><th>Factuur</th></tr></thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/offertes/${r.id}`)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/offertes/${r.id}`)}>
                  <td><span className="pc-code">{r.order_number}</span></td>
                  <td>{fmtDate(r.quote_date)}</td>
                  <td><strong>{r.recipient_name}</strong></td>
                  <td>{r.subject || '—'}</td>
                  <td className="num">{money(r.total, r.currency)}</td>
                  <td><Badge tone={QUOTE_STATUS[r.status].tone}>{QUOTE_STATUS[r.status].label}</Badge></td>
                  <td>{r.invoice_id ? <Link to={`/facturen/${r.invoice_id}`} onClick={(e) => e.stopPropagation()}>Bekijken</Link> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}