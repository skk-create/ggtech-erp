import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Receipt, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Badge, Message, fmtDate, money } from '../components/ui';
import { PAY_STATUS } from '../lib/orders';

const OPEN = ['openstaand', 'deels_betaald', 'te_laat'];

function perValuta(rows, field) {
  const t = {};
  rows.forEach((r) => { t[r.currency] = (t[r.currency] ?? 0) + Number(r[field] || 0); });
  const parts = Object.entries(t).filter(([, v]) => v).map(([c, v]) => money(v, c));
  return parts.length ? parts : ['—'];
}

export default function Facturen() {
  const { canEdit } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('open');
  const [jaar, setJaar] = useState('');

  useEffect(() => {
    supabase.from('invoice_overview').select('*').order('invoice_date', { ascending: false }).order('order_number', { ascending: false })
      .then(({ data, error }) => {
        if (error) setMsg({ kind: 'err', text: 'Facturen konden niet worden geladen.' });
        setRows(data ?? []);
        setLoading(false);
      });
  }, []);

  const jaren = [...new Set(rows.map((r) => r.invoice_date.slice(0, 4)))].sort().reverse();
  const visible = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'open' && !OPEN.includes(r.pay_status)) return false;
      if (!['open', 'alle'].includes(filter) && r.pay_status !== filter) return false;
      if (jaar && !r.invoice_date.startsWith(jaar)) return false;
      return !s || [r.order_number, r.recipient_name, r.subject].some((v) => (v || '').toLowerCase().includes(s));
    });
  }, [rows, q, filter, jaar]);

  const open = rows.filter((r) => OPEN.includes(r.pay_status));
  const teLaat = rows.filter((r) => r.pay_status === 'te_laat');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Facturen</h1>
          <p className="sub"></p>
        </div>
        {canEdit('facturen') && <button className="btn" onClick={() => navigate('/facturen/nieuw')}><Plus size={16} /> Nieuwe factuur</button>}
      </div>

      <div className="stats">
        <div className="card"><div className="stat-label">Openstaande facturen</div><div className="stat-value">{open.length}</div></div>
        <div className="card"><div className="stat-label">Nog te ontvangen</div><div className="stat-value small-value">{perValuta(open, 'open_amount').map((p) => <div key={p}>{p}</div>)}</div></div>
        <div className="card"><div className="stat-label">Te laat</div><div className={`stat-value${teLaat.length ? ' bad' : ''}`}>{teLaat.length}</div></div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Zoek op ordernummer of klant" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Zoek factuur" />
        </label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter op status">
          <option value="open">Nog niet (volledig) betaald</option>
          {Object.entries(PAY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          <option value="alle">Alle facturen</option>
        </select>
        {jaren.length > 1 && (
          <select value={jaar} onChange={(e) => setJaar(e.target.value)} aria-label="Jaar">
            <option value="">Alle jaren</option>
            {jaren.map((j) => <option key={j}>{j}</option>)}
          </select>
        )}
      </div>

      <Message msg={msg} />

      {loading ? <p className="muted">Laden…</p> : visible.length === 0 ? (
        <div className="card empty-state">
          <Receipt size={28} aria-hidden="true" />
          <p>{rows.length === 0 ? 'Er zijn nog geen facturen. Een goedgekeurde offerte zet u met één klik om naar een factuur.' : 'Geen facturen met deze zoekopdracht of filter.'}</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="clickable">
            <thead><tr><th>Nr.</th><th>Datum</th><th>Opdrachtgever</th><th>Betreft</th><th className="num">Totaal</th><th className="num">Openstaand</th><th>Vervaldatum</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} onClick={() => navigate(`/facturen/${r.id}`)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/facturen/${r.id}`)} className={r.cancelled ? 'dim' : ''}>
                  <td><span className="pc-code">{r.order_number}</span></td>
                  <td>{fmtDate(r.invoice_date)}</td>
                  <td><strong>{r.recipient_name}</strong></td>
                  <td>{r.subject || '—'}</td>
                  <td className="num">{money(r.total, r.currency)}</td>
                  <td className="num">{Number(r.open_amount) > 0 && !r.cancelled ? <strong>{money(r.open_amount, r.currency)}</strong> : '—'}</td>
                  <td>{fmtDate(r.due_date)}</td>
                  <td><Badge tone={PAY_STATUS[r.pay_status].tone}>{PAY_STATUS[r.pay_status].label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}