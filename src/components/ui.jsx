import { useEffect } from 'react';
import { X } from 'lucide-react';

// ---------- Opmaak van bedragen en datums ----------
export function money(amount, currency = 'SRD') {
  if (amount === null || amount === undefined || amount === '') return '—';
  return `${currency} ${Number(amount).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Projectstatus ----------
export const PROJECT_STATUS = {
  offerte: { label: 'Offerte', tone: 'grey' },
  gepland: { label: 'Gepland', tone: 'blue' },
  in_uitvoering: { label: 'In uitvoering', tone: 'lime' },
  on_hold: { label: 'On hold', tone: 'amber' },
  opgeleverd: { label: 'Opgeleverd', tone: 'green' },
  afgerond: { label: 'Afgerond', tone: 'green' },
};

export function Badge({ tone = 'grey', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function StatusBadge({ status }) {
  const s = PROJECT_STATUS[status] ?? { label: status, tone: 'grey' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function Progress({ value }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="progress" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${v}%` }} />
    </div>
  );
}

export function Message({ msg }) {
  if (!msg) return null;
  return <p className={`form-msg ${msg.kind}`} role="status">{msg.text}</p>;
}

// ---------- Venster bovenop de pagina ----------
export function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Sluiten"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Supabase-foutmeldingen begrijpelijk maken.
export function dbError(error) {
  const m = error?.message || '';
  const dubbel = {
    projects_code_key: 'Dit projectnummer bestaat al.',
    materials_code_key: 'Deze artikelcode bestaat al.',
    tools_code_key: 'Deze gereedschapscode bestaat al.',
    vehicles_plate_key: 'Dit kenteken staat er al in.',
    employees_employee_number_key: 'Dit personeelsnummer bestaat al.',
    documents_storage_path_key: 'Dit bestand is al opgeslagen.',
  };
  const key = Object.keys(dubbel).find((k) => m.includes(k));
  if (key) return dubbel[key];
  if (/duplicate key/i.test(m)) return 'Deze gegevens bestaan al.';
  if (/^Onvoldoende voorraad/.test(m)) return m + '.';
  if (/row-level security/i.test(m)) return 'U heeft geen rechten voor deze wijziging.';
  if (/violates check constraint/i.test(m)) return 'Een van de ingevulde waarden klopt niet.';
  if (/foreign key/i.test(m)) return 'Dit item wordt nog ergens anders gebruikt.';
  return m || 'Er ging iets mis. Probeer het opnieuw.';
}

// ---------- Datumhulp (werkt met 'JJJJ-MM-DD', zonder tijdzone-verrassingen) ----------
export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
export function startOfWeek(iso) {
  const d = new Date(`${iso}T00:00:00`);
  const day = (d.getDay() + 6) % 7; // maandag = 0
  d.setDate(d.getDate() - day);
  return isoDate(d);
}
export function weekdayShort(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
}
export const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

export function hours(v) {
  return Number(v ?? 0).toLocaleString('nl-NL', { maximumFractionDigits: 2 });
}

// Medewerkers en projecten voor keuzelijsten.
export async function loadLookups(supabase, { employees = true, projects = true } = {}) {
  const [e, p] = await Promise.all([
    employees ? supabase.from('employees').select('id, employee_number, full_name, nickname, job_title, active, profile_id').order('full_name') : Promise.resolve({ data: [] }),
    projects ? supabase.from('projects').select('id, code, name, status').order('code') : Promise.resolve({ data: [] }),
  ]);
  return { employees: e.data ?? [], projects: p.data ?? [] };
}

// ---------- Planning, presentie en verlof ----------
export const DAY_STATUS = {
  aanwezig: { label: 'Aan het werk', tone: 'lime' },
  afwezig: { label: 'Afwezig', tone: 'grey' },
  verlof: { label: 'Verlof', tone: 'blue' },
  ziek: { label: 'Ziek', tone: 'red' },
};
export const LEAVE_KIND = {
  verlof: { label: 'Verlof', tone: 'blue' },
  ziek: { label: 'Ziek', tone: 'red' },
  overig: { label: 'Overig', tone: 'grey' },
};
export const ACTIVE_PROJECT = ['offerte', 'gepland', 'in_uitvoering', 'on_hold'];

// Lopende loonperiode: 1–15 (uitbetaling de 15e) of 16–einde maand (uitbetaling laatste dag).
export function currentPayPeriod(iso = today()) {
  const [y, m, d] = iso.split('-').map(Number);
  return { year: y, month: m, half: d <= 15 ? 1 : 2 };
}
export function payPeriodDates(year, month, half) {
  const last = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  return half === 1
    ? { start: `${year}-${mm}-01`, end: `${year}-${mm}-15` }
    : { start: `${year}-${mm}-16`, end: `${year}-${mm}-${String(last).padStart(2, '0')}` };
}

export function daysBetween(start, end) {
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${end}T00:00:00`);
  return Math.round((b - a) / 86400000) + 1;
}

export function employeeLabel(e) {
  if (!e) return '—';
  return e.nickname ? `${e.full_name} (${e.nickname})` : e.full_name;
}

// Tekst veilig in HTML zetten (voor afdrukvensters).
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Materialen, gereedschap, wagenpark, documenten ----------
export const MOVEMENT_KIND = {
  ontvangst: { label: 'Ontvangst', tone: 'green' },
  uitgifte: { label: 'Uitgifte aan project', tone: 'blue' },
  retour: { label: 'Retour van project', tone: 'lime' },
  verplaatsing: { label: 'Verplaatsing', tone: 'grey' },
  correctie: { label: 'Correctie (telling)', tone: 'amber' },
};
export const TOOL_STATUS = {
  in_gebruik: { label: 'In gebruik', tone: 'green' },
  binnenkort_vervangen: { label: 'Binnenkort vervangen', tone: 'amber' },
  afgeschreven: { label: 'Afgeschreven', tone: 'red' },
  buiten_gebruik: { label: 'Buiten gebruik', tone: 'grey' },
};
export const DOC_KIND = {
  technische_tekening: 'Technische tekening',
  contract: 'Projectcontract',
  keuringsrapport: 'Keuringsrapport',
  offerte: 'Offerte',
  factuur: 'Factuur',
  werkbon: 'Werkbon',
  foto: 'Foto',
  overig: 'Overig',
};

export function qty(v) {
  return Number(v ?? 0).toLocaleString('nl-NL', { maximumFractionDigits: 2 });
}

export function fileSize(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1024 / 1024).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} MB`;
}

// Hoeveel dagen tot een datum (negatief = verstreken).
export function daysUntil(iso) {
  if (!iso) return null;
  return Math.round((new Date(`${iso}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 86400000);
}

// Badge voor een vervaldatum: rood als verlopen, oranje binnen 30 dagen.
export function DueBadge({ date, label }) {
  if (!date) return <Badge tone="grey">{label}: onbekend</Badge>;
  const d = daysUntil(date);
  const tone = d < 0 ? 'red' : d <= 30 ? 'amber' : 'green';
  const extra = d < 0 ? ' (verlopen)' : d <= 30 ? ` (nog ${d} ${d === 1 ? 'dag' : 'dagen'})` : '';
  return <Badge tone={tone}>{label} t/m {fmtDate(date)}{extra}</Badge>;
}

// Volgende code voorstellen, bijv. GR-007 na GR-006.
export function nextCode(codes, fallback) {
  const prefix = fallback.replace(/\d+$/, '');
  let max = 0;
  let width = (fallback.match(/\d+$/) || ['001'])[0].length;
  codes.forEach((c) => {
    const m = /^(.*?)(\d+)$/.exec(c || '');
    if (m && m[1] === prefix && Number(m[2]) >= max) { max = Number(m[2]); width = Math.max(width, m[2].length); }
  });
  return `${prefix}${String(max + 1).padStart(width, '0')}`;
}