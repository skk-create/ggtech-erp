import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3, CalendarDays, ClipboardList, Clock, FileSpreadsheet, FolderKanban, Package, Printer, Receipt, Truck, UserX, Wallet, Wrench,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import {
  MAANDEN, Message, PROJECT_STATUS, TOOL_STATUS, daysBetween, esc, fmtDate, money, today,
} from '../components/ui';
import { PAY_STATUS } from '../lib/orders';
import { GROUPS } from '../lib/modules';

// ---------------------------------------------------------------------------
// Periode
// ---------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate();
function preset(key) {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (key === 'maand') return { start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
  if (key === 'vorige') {
    const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1;
    return { start: `${py}-${pad(pm)}-01`, end: `${py}-${pad(pm)}-${pad(lastDay(py, pm))}` };
  }
  if (key === 'jaar') return { start: `${y}-01-01`, end: `${y}-12-31` };
  if (key === 'vorigjaar') return { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` };
  return null;
}
function periodLabel({ start, end }) {
  const [y1, m1, d1] = start.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  if (d1 === 1 && y1 === y2 && m1 === m2 && d2 === lastDay(y2, m2)) return `${MAANDEN[m1 - 1]} ${y1}`;
  if (d1 === 1 && m1 === 1 && y1 === y2 && m2 === 12 && d2 === 31) return `${y1}`;
  return `${fmtDate(start)} t/m ${fmtDate(end)}`;
}
// Aantal dagen van een periode [a, b] dat binnen [start, end] valt.
function overlapDays(a, b, start, end) {
  const s = a > start ? a : start;
  const e = b < end ? b : end;
  return e < s ? 0 : daysBetween(s, e);
}

// ---------------------------------------------------------------------------
// Rapporten. Elk rapport: wie het ziet (needs), filters, en run() → { columns, rows }.
// Het kopje komt uit het menu (src/lib/modules.js): het rapport staat onder de groep van zijn eerste module in needs.
// Kolomtypes: text, num, money (met row.currency), date, pct.
// ---------------------------------------------------------------------------
const nameMap = (rows, f = (r) => r.name) => Object.fromEntries((rows ?? []).map((r) => [r.id, f(r)]));

const REPORTS = [
  {
    key: 'uren', icon: Clock, title: 'Uren per medewerker', needs: ['presentie'], period: true,
    desc: 'Gewerkte dagen en uren per medewerker in de periode.',
    async run({ start, end }) {
      const { data, error } = await supabase.rpc('hours_summary', { p_start: start, p_end: end });
      if (error) throw error;
      return {
        columns: [{ h: 'Nr.', k: 'employee_number' }, { h: 'Medewerker', k: 'full_name' }, { h: 'Dagen', k: 'days', t: 'num', sum: true }, { h: 'Uren', k: 'hours', t: 'num', sum: true }],
        rows: data ?? [],
      };
    },
  },
  {
    key: 'uren_project', icon: FolderKanban, title: 'Uren per project', needs: ['presentie'], period: true, projectFilter: true,
    desc: 'Op welk project is hoeveel gewerkt, en door wie.',
    async run({ start, end, project }) {
      let q = supabase.from('attendance').select('employee_id, project_id, work_date, hours').gte('work_date', start).lte('work_date', end);
      if (project) q = q.eq('project_id', project);
      const [a, e, p] = await Promise.all([q, supabase.from('employees').select('id, full_name'), supabase.from('projects').select('id, code, name')]);
      if (a.error) throw a.error;
      const emp = nameMap(e.data, (r) => r.full_name);
      const proj = nameMap(p.data, (r) => `${r.code} · ${r.name}`);
      const g = {};
      (a.data ?? []).forEach((r) => {
        const key = `${r.project_id ?? '-'}|${r.employee_id}`;
        g[key] ??= { project: r.project_id ? proj[r.project_id] ?? '—' : 'Geen project / werkplaats', employee: emp[r.employee_id] ?? '—', days: 0, hours: 0 };
        g[key].days += 1; g[key].hours += Number(r.hours);
      });
      return {
        columns: [{ h: 'Project', k: 'project' }, { h: 'Medewerker', k: 'employee' }, { h: 'Dagen', k: 'days', t: 'num', sum: true }, { h: 'Uren', k: 'hours', t: 'num', sum: true }],
        rows: Object.values(g).sort((x, y) => x.project.localeCompare(y.project) || x.employee.localeCompare(y.employee)),
      };
    },
  },
  {
    key: 'verlof', icon: UserX, title: 'Verlof en ziekte', needs: ['presentie', 'personeel'], period: true,
    desc: 'Aantal dagen verlof, ziekte en overig per medewerker in de periode.',
    async run({ start, end }) {
      const [l, e] = await Promise.all([
        supabase.from('leave').select('employee_id, kind, start_date, end_date').lte('start_date', end).gte('end_date', start),
        supabase.from('employees').select('id, employee_number, full_name, active').order('full_name'),
      ]);
      if (l.error) throw l.error;
      const per = {};
      (l.data ?? []).forEach((r) => {
        per[r.employee_id] ??= { verlof: 0, ziek: 0, overig: 0 };
        per[r.employee_id][r.kind] += overlapDays(r.start_date, r.end_date, start, end);
      });
      return {
        columns: [{ h: 'Nr.', k: 'employee_number' }, { h: 'Medewerker', k: 'full_name' }, { h: 'Verlof (dagen)', k: 'verlof', t: 'num', sum: true },
          { h: 'Ziek (dagen)', k: 'ziek', t: 'num', sum: true }, { h: 'Overig (dagen)', k: 'overig', t: 'num', sum: true }],
        rows: (e.data ?? []).filter((x) => x.active || per[x.id]).map((x) => ({ ...x, ...(per[x.id] ?? { verlof: 0, ziek: 0, overig: 0 }) })),
      };
    },
  },
  {
    key: 'projecten', icon: FolderKanban, title: 'Projectoverzicht', needs: ['projecten'],
    desc: 'Alle projecten met status, voortgang en deadline (met budget voor wie kosten mag zien).',
    async run({ seesCosts }) {
      const [o, c, b] = await Promise.all([
        supabase.from('project_overview').select('*').order('code'),
        supabase.from('customers').select('id, name'),
        seesCosts ? supabase.rpc('project_budget_status') : Promise.resolve({ data: [] }),
      ]);
      if (o.error) throw o.error;
      const cust = nameMap(c.data);
      const bud = Object.fromEntries((b.data ?? []).map((x) => [x.project_id, x]));
      const columns = [{ h: 'Code', k: 'code' }, { h: 'Project', k: 'name' }, { h: 'Klant', k: 'customer' }, { h: 'Status', k: 'status_label' },
        { h: 'Voortgang', k: 'progress_pct', t: 'pct' }, { h: 'Deadline', k: 'deadline', t: 'date' }];
      if (seesCosts) columns.push({ h: 'Budget', k: 'budget', t: 'money' }, { h: 'Uitgegeven', k: 'spent', t: 'money' }, { h: 'Over budget', k: 'over' });
      return {
        columns,
        rows: (o.data ?? []).map((r) => ({
          ...r, customer: cust[r.customer_id] ?? '—', status_label: PROJECT_STATUS[r.status]?.label ?? r.status,
          budget: bud[r.id]?.budget ?? null, spent: bud[r.id]?.spent ?? null, currency: bud[r.id]?.currency ?? 'SRD', over: bud[r.id]?.over_budget ? 'Ja' : '',
        })),
      };
    },
  },
  {
    key: 'dagrapporten', icon: ClipboardList, title: 'Dagrapporten', needs: ['dagrapporten'], period: true, projectFilter: true,
    desc: 'Wat er per dag gedaan is en welke problemen er waren.',
    async run({ start, end, project }) {
      let q = supabase.from('daily_reports').select('*').gte('report_date', start).lte('report_date', end).order('report_date');
      if (project) q = q.eq('project_id', project);
      const [d, p, e] = await Promise.all([q, supabase.from('projects').select('id, code'), supabase.from('employees').select('id, full_name')]);
      if (d.error) throw d.error;
      const proj = nameMap(p.data, (r) => r.code);
      const emp = nameMap(e.data, (r) => r.full_name);
      return {
        columns: [{ h: 'Datum', k: 'report_date', t: 'date' }, { h: 'Project', k: 'project' }, { h: 'Uitvoering', k: 'employee' },
          { h: 'Werkzaamheden', k: 'work_done', wide: true }, { h: 'Problemen / vertraging', k: 'issues', wide: true }],
        rows: (d.data ?? []).map((r) => ({ ...r, project: proj[r.project_id] ?? '—', employee: emp[r.employee_id] ?? '' })),
      };
    },
  },
  {
    key: 'voorraad', icon: Package, title: 'Voorraadlijst', needs: ['materialen'],
    desc: 'Alle artikelen met voorraad in het magazijn, op projecten en de waarde.',
    async run() {
      const { data, error } = await supabase.from('material_overview').select('*').eq('active', true).order('code');
      if (error) throw error;
      return {
        columns: [{ h: 'Code', k: 'code' }, { h: 'Artikel', k: 'name' }, { h: 'Categorie', k: 'category' }, { h: 'Eenheid', k: 'unit' },
          { h: 'Magazijn', k: 'warehouse_qty', t: 'num' }, { h: 'Op projecten', k: 'project_qty', t: 'num' }, { h: 'Minimum', k: 'min_stock', t: 'num' },
          { h: 'Kostprijs', k: 'cost_price', t: 'money' }, { h: 'Waarde magazijn', k: 'value', t: 'money', sum: true }, { h: 'Bijbestellen', k: 'below' }],
        rows: (data ?? []).map((r) => ({ ...r, value: r.cost_price === null ? null : Number(r.warehouse_qty) * Number(r.cost_price), below: r.below_min ? 'Ja' : '' })),
      };
    },
  },
  {
    key: 'materiaal_project', icon: Package, title: 'Materiaalverbruik per project', needs: ['materialen'], projectFilter: true,
    desc: 'Welk materiaal netto naar elk project is gegaan, met de kosten.',
    async run({ project, seesCosts }) {
      let q = supabase.from('project_material_usage').select('*').order('code');
      if (project) q = q.eq('project_id', project);
      const [u, p] = await Promise.all([q, supabase.from('projects').select('id, code, name')]);
      if (u.error) throw u.error;
      const proj = nameMap(p.data, (r) => `${r.code} · ${r.name}`);
      const columns = [{ h: 'Project', k: 'project' }, { h: 'Code', k: 'code' }, { h: 'Artikel', k: 'name' }, { h: 'Aantal', k: 'quantity', t: 'num' }, { h: 'Eenheid', k: 'unit' }];
      if (seesCosts) columns.push({ h: 'Kosten', k: 'cost', t: 'money', sum: true });
      return {
        columns,
        rows: (u.data ?? []).filter((r) => Number(r.quantity) !== 0).map((r) => ({ ...r, project: proj[r.project_id] ?? '—' }))
          .sort((x, y) => x.project.localeCompare(y.project) || x.code.localeCompare(y.code)),
      };
    },
  },
  {
    key: 'gereedschap', icon: Wrench, title: 'Gereedschap en boekwaarde', needs: ['gereedschap'],
    desc: 'Alle gereedschap en machines met aanschafprijs, boekwaarde en vervangdatum.',
    async run() {
      const [t, e] = await Promise.all([supabase.from('tool_overview').select('*').order('code'), supabase.from('employees').select('id, full_name')]);
      if (t.error) throw t.error;
      const emp = nameMap(e.data, (r) => r.full_name);
      return {
        columns: [{ h: 'Code', k: 'code' }, { h: 'Omschrijving', k: 'name' }, { h: 'Categorie', k: 'category' }, { h: 'Bij / locatie', k: 'where' },
          { h: 'Aanschaf', k: 'purchase_date', t: 'date' }, { h: 'Aanschafprijs', k: 'purchase_price', t: 'money', sum: true },
          { h: 'Boekwaarde', k: 'book_value', t: 'money', sum: true }, { h: 'Vervangen', k: 'replace_date', t: 'date' }, { h: 'Status', k: 'status_label' }],
        rows: (t.data ?? []).map((r) => ({ ...r, where: emp[r.assigned_employee_id] ?? r.location ?? '', status_label: TOOL_STATUS[r.status]?.label ?? r.status })),
      };
    },
  },
  {
    key: 'wagenpark', icon: Truck, title: 'Wagenpark en onderhoudskosten', needs: ['wagenpark'], period: true,
    desc: 'Keuring, verzekering, km-stand en onderhoud per voertuig in de periode.',
    async run({ start, end }) {
      const [v, m, e] = await Promise.all([
        supabase.from('vehicles').select('*').order('plate'),
        supabase.from('vehicle_maintenance').select('vehicle_id, cost, currency, service_date').gte('service_date', start).lte('service_date', end),
        supabase.from('employees').select('id, full_name'),
      ]);
      if (v.error) throw v.error;
      const emp = nameMap(e.data, (r) => r.full_name);
      const rows = [];
      (v.data ?? []).forEach((x) => {
        const mine = (m.data ?? []).filter((r) => r.vehicle_id === x.id);
        const perCur = {};
        mine.forEach((r) => { if (r.cost !== null) perCur[r.currency] = (perCur[r.currency] ?? 0) + Number(r.cost); });
        const curs = Object.keys(perCur).length ? Object.keys(perCur) : ['SRD'];
        curs.forEach((c, i) => rows.push({
          plate: i === 0 ? x.plate : '', make_model: i === 0 ? x.make_model : '', driver: i === 0 ? emp[x.driver_employee_id] ?? '' : '',
          odometer_km: i === 0 ? x.odometer_km : null, inspection_until: i === 0 ? x.inspection_until : null, insurance_until: i === 0 ? x.insurance_until : null,
          beurten: i === 0 ? mine.length : null, cost: perCur[c] ?? 0, currency: c, active: x.active,
        }));
      });
      return {
        columns: [{ h: 'Kenteken', k: 'plate' }, { h: 'Voertuig', k: 'make_model' }, { h: 'Bestuurder', k: 'driver' }, { h: 'Km-stand', k: 'odometer_km', t: 'num' },
          { h: 'Keuring t/m', k: 'inspection_until', t: 'date' }, { h: 'Verzekering t/m', k: 'insurance_until', t: 'date' },
          { h: 'Beurten in periode', k: 'beurten', t: 'num', sum: true }, { h: 'Onderhoudskosten', k: 'cost', t: 'money', sum: true }],
        rows,
      };
    },
  },
  {
    key: 'debiteuren', icon: Receipt, title: 'Openstaande facturen', needs: ['facturen'],
    desc: 'Alle facturen die nog (deels) betaald moeten worden, met dagen te laat.',
    async run() {
      const { data, error } = await supabase.from('invoice_overview').select('*').in('pay_status', ['openstaand', 'deels_betaald', 'te_laat']).order('due_date');
      if (error) throw error;
      return {
        columns: [{ h: 'Nr.', k: 'order_number' }, { h: 'Datum', k: 'invoice_date', t: 'date' }, { h: 'Opdrachtgever', k: 'recipient_name' },
          { h: 'Vervaldatum', k: 'due_date', t: 'date' }, { h: 'Dagen te laat', k: 'late', t: 'num' }, { h: 'Totaal', k: 'total', t: 'money', sum: true },
          { h: 'Betaald', k: 'paid', t: 'money', sum: true }, { h: 'Open', k: 'open_amount', t: 'money', sum: true }, { h: 'Status', k: 'status_label' }],
        rows: (data ?? []).map((r) => ({
          ...r, late: r.due_date && r.due_date < today() ? daysBetween(r.due_date, today()) - 1 : 0, status_label: PAY_STATUS[r.pay_status]?.label ?? r.pay_status,
        })),
      };
    },
  },
  {
    key: 'omzet_klant', icon: BarChart3, title: 'Omzet per klant', needs: ['facturen'], period: true,
    desc: 'Gefactureerd, betaald en open per klant (factuurdatum in de periode).',
    async run({ start, end }) {
      const { data, error } = await supabase.from('invoice_overview').select('*').gte('invoice_date', start).lte('invoice_date', end).eq('cancelled', false);
      if (error) throw error;
      const g = {};
      (data ?? []).forEach((r) => {
        const key = `${r.recipient_name}|${r.currency}`;
        g[key] ??= { klant: r.recipient_name, currency: r.currency, n: 0, total: 0, paid: 0, open_amount: 0 };
        g[key].n += 1; g[key].total += Number(r.total); g[key].paid += Number(r.paid); g[key].open_amount += Number(r.open_amount);
      });
      return {
        columns: [{ h: 'Klant', k: 'klant' }, { h: 'Facturen', k: 'n', t: 'num', sum: true }, { h: 'Gefactureerd', k: 'total', t: 'money', sum: true },
          { h: 'Betaald', k: 'paid', t: 'money', sum: true }, { h: 'Open', k: 'open_amount', t: 'money', sum: true }],
        rows: Object.values(g).sort((a, b) => b.total - a.total),
      };
    },
  },
  {
    key: 'categorie', icon: Wallet, title: 'Inkomsten en uitgaven per categorie', needs: ['financien'], period: true,
    desc: 'Totalen per categorie in de periode (facturen, lonen en losse boekingen).',
    async run({ start, end }) {
      const { data, error } = await supabase.rpc('finance_entries', { p_start: start, p_end: end });
      if (error) throw error;
      const g = {};
      (data ?? []).forEach((r) => {
        const key = `${r.kind}|${r.category}|${r.currency}`;
        g[key] ??= { soort: r.kind === 'inkomst' ? 'Inkomst' : 'Uitgave', category: r.category, currency: r.currency, n: 0, amount: 0 };
        g[key].n += 1; g[key].amount += Number(r.amount);
      });
      return {
        columns: [{ h: 'Soort', k: 'soort' }, { h: 'Categorie', k: 'category' }, { h: 'Aantal', k: 'n', t: 'num' }, { h: 'Bedrag', k: 'amount', t: 'money' }],
        rows: Object.values(g).sort((a, b) => a.soort.localeCompare(b.soort) || b.amount - a.amount),
      };
    },
  },
];

// ---------------------------------------------------------------------------
// Opmaak en export
// ---------------------------------------------------------------------------
function show(col, row) {
  const v = row[col.k];
  if (v === null || v === undefined || v === '') return col.t === 'num' || col.t === 'money' ? '—' : '';
  if (col.t === 'money') return money(v, row.currency || 'SRD');
  if (col.t === 'num') return Number(v).toLocaleString('nl-NL', { maximumFractionDigits: 2 });
  if (col.t === 'pct') return `${v}%`;
  if (col.t === 'date') return fmtDate(v);
  return String(v);
}

// Totalen per kolom; bedragen per valuta (nooit opgeteld over valuta heen).
function totals(columns, rows) {
  const out = {};
  columns.filter((c) => c.sum).forEach((c) => {
    if (c.t === 'money') {
      const t = {};
      rows.forEach((r) => { if (r[c.k] !== null && r[c.k] !== undefined) t[r.currency || 'SRD'] = (t[r.currency || 'SRD'] ?? 0) + Number(r[c.k]); });
      out[c.k] = Object.entries(t).map(([cur, v]) => money(v, cur)).join(' + ') || '—';
    } else {
      out[c.k] = rows.reduce((s, r) => s + Number(r[c.k] || 0), 0).toLocaleString('nl-NL', { maximumFractionDigits: 2 });
    }
  });
  return out;
}

// CSV voor Excel (Nederlandse instellingen): puntkomma, decimale komma, BOM voor é/ë.
function exportCsv(report, period, columns, rows) {
  const hasMoney = columns.some((c) => c.t === 'money');
  const cols = hasMoney ? [...columns, { h: 'Valuta', k: 'currency' }] : columns;
  const cell = (c, r) => {
    const v = r[c.k];
    if (v === null || v === undefined) return '';
    if (c.t === 'money' || c.t === 'num' || c.t === 'pct') return String(Number(v).toFixed(c.t === 'money' ? 2 : 2).replace(/\.00$/, '')).replace('.', ',');
    if (c.t === 'date') return fmtDate(v) === '—' ? '' : `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`;
    let s = String(v).replace(/\r?\n/g, ' ');
    // Beveiliging: tekst die met = + - @ begint, voert Excel anders uit als formule ("CSV-injectie").
    if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
    return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map((c) => c.h).join(';'), ...rows.map((r) => cols.map((c) => cell(c, r)).join(';'))];
  const blob = new window.Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = window.URL.createObjectURL(blob);
  a.download = `GGTECH ${report.title}${period ? ` ${periodLabel(period)}` : ''}.csv`.replace(/[\\/:*?"<>|]/g, '-');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => window.URL.revokeObjectURL(a.href), 2000);
}

function printReport(report, period, filterText, columns, rows) {
  const w = window.open('', '_blank');
  if (!w) { window.alert('Het afdrukvenster werd geblokkeerd. Sta pop-ups toe voor deze site.'); return; }
  const tot = totals(columns, rows);
  const right = (c) => (c.t === 'num' || c.t === 'money' || c.t === 'pct' ? ' class="n"' : '');
  w.document.write(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>GGTECH · ${esc(report.title)}</title>
  <style>
    @page { size: A4 ${columns.length > 6 ? 'landscape' : 'portrait'}; margin: 12mm; }
    body { font-family: Arial, sans-serif; color: #1d2419; font-size: 11px; margin: 0; }
    .bar { position: sticky; top: 0; background: #2f400c; padding: 10px 16px; }
    .bar button { background: #9dd532; color: #2f400c; border: 0; border-radius: 6px; padding: 8px 14px; font-weight: 800; cursor: pointer; }
    .wrap { padding: 18px 20px; }
    h1 { font-size: 18px; margin: 0 0 2px; } .sub { color: #68705c; margin-bottom: 14px; }
    .brand { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #9dd532; padding-bottom: 8px; margin-bottom: 12px; }
    .brand b { font-size: 14px; letter-spacing: .04em; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 9.5px; text-transform: uppercase; color: #68705c; border-bottom: 1px solid #cfd5c5; padding: 5px; }
    td { padding: 4px 5px; border-bottom: 1px solid #edf0e8; vertical-align: top; }
    .n { text-align: right; white-space: nowrap; }
    tfoot td { font-weight: 800; border-top: 2px solid #1d2419; border-bottom: 0; }
    @media print { .bar { display: none; } .wrap { padding: 0; } thead { display: table-header-group; } tr { page-break-inside: avoid; } }
  </style></head><body>
  <div class="bar"><button onclick="window.print()">Afdrukken / opslaan als PDF</button></div>
  <div class="wrap">
    <div class="brand"><b>GGTECH · Meten is weten</b><span>Gemaakt op ${esc(fmtDate(today()))}</span></div>
    <h1>${esc(report.title)}</h1>
    <div class="sub">${[period && periodLabel(period), filterText].filter(Boolean).map(esc).join(' · ') || '&nbsp;'} · ${rows.length} regels</div>
    <table>
      <thead><tr>${columns.map((c) => `<th${right(c)}>${esc(c.h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${columns.map((c) => `<td${right(c)}>${esc(show(c, r))}</td>`).join('')}</tr>`).join('')}</tbody>
      ${Object.keys(tot).length ? `<tfoot><tr>${columns.map((c, i) => `<td${right(c)}>${i === 0 ? 'Totaal' : esc(tot[c.k] ?? '')}</td>`).join('')}</tr></tfoot>` : ''}
    </table>
  </div></body></html>`);
  w.document.close();
}

// ---------------------------------------------------------------------------
// Scherm
// ---------------------------------------------------------------------------
export default function Rapportages() {
  const { canView, role } = useAuth();
  const seesCosts = ['directeur', 'finance', 'admin'].includes(role);
  const beschikbaar = REPORTS.filter((r) => r.needs.some((m) => canView(m)));
  const [key, setKey] = useState(beschikbaar[0]?.key ?? null);
  const [presetKey, setPresetKey] = useState('maand');
  const [period, setPeriod] = useState(preset('maand'));
  const [project, setProject] = useState('');
  const [projects, setProjects] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);

  const report = beschikbaar.find((r) => r.key === key);
  const ziePro = canView('projecten');

  useEffect(() => {
    if (ziePro) supabase.from('projects').select('id, code, name').order('code').then(({ data }) => setProjects(data ?? []));
  }, [ziePro]);

  useEffect(() => {
    if (!report) return;
    let actief = true;
    setLoading(true); setMsg(null);
    report.run({ start: period.start, end: period.end, project, seesCosts })
      .then((res) => { if (actief) setResult(res); })
      .catch((err) => { if (actief) { setResult(null); setMsg({ kind: 'err', text: err?.message || 'Het rapport kon niet worden gemaakt.' }); } })
      .finally(() => { if (actief) setLoading(false); });
    return () => { actief = false; };
  }, [report, period.start, period.end, project, seesCosts]);

  const groups = useMemo(() => GROUPS.map(([g, keys]) => [g, beschikbaar.filter((r) => keys.includes(r.needs[0]))]).filter(([, l]) => l.length), [beschikbaar]);
  const tot = result ? totals(result.columns, result.rows) : {};
  const projectNaam = projects.find((p) => p.id === project);
  const filterText = report?.projectFilter && projectNaam ? `${projectNaam.code} · ${projectNaam.name}` : '';

  function kiesPreset(k) {
    setPresetKey(k);
    if (k !== 'eigen') setPeriod(preset(k));
  }

  if (!beschikbaar.length) {
    return (
      <>
        <div className="page-head"><div><h1>Rapportages</h1></div></div>
        <div className="card empty-state"><p>Er zijn geen rapporten voor uw functie.</p></div>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Rapportages</h1>
          <p className="sub">Kant-en-klare overzichten om te bekijken, af te drukken of naar Excel te exporteren</p>
        </div>
      </div>

      <div className="report-layout">
        <nav className="report-nav" aria-label="Rapporten">
          {groups.map(([g, list]) => (
            <div key={g}>
              <div className="report-group">{g}</div>
              {list.map((r) => {
                const Icon = r.icon;
                return (
                  <button key={r.key} className={`report-pick${r.key === key ? ' on' : ''}`} onClick={() => setKey(r.key)}>
                    <Icon size={16} aria-hidden="true" /> <span>{r.title}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <section className="report-main">
          {report && (
            <div className="card">
              <div className="mini-head">
                <div>
                  <h2 className="report-title">{report.title}</h2>
                  <p className="small muted" style={{ margin: 0 }}>{report.desc}</p>
                </div>
                <div className="actions">
                  <button className="btn secondary" disabled={!result?.rows.length} onClick={() => printReport(report, report.period ? period : null, filterText, result.columns, result.rows)}>
                    <Printer size={16} /> Afdrukken / PDF
                  </button>
                  <button className="btn" disabled={!result?.rows.length} onClick={() => exportCsv(report, report.period ? period : null, result.columns, result.rows)}>
                    <FileSpreadsheet size={16} /> Naar Excel
                  </button>
                </div>
              </div>

              {(report.period || (report.projectFilter && projects.length > 0)) && (
                <div className="toolbar report-filters">
                  {report.period && (
                    <>
                      <CalendarDays size={16} aria-hidden="true" className="muted" />
                      <select value={presetKey} onChange={(e) => kiesPreset(e.target.value)} aria-label="Periode">
                        <option value="maand">Deze maand</option>
                        <option value="vorige">Vorige maand</option>
                        <option value="jaar">Dit jaar</option>
                        <option value="vorigjaar">Vorig jaar</option>
                        <option value="eigen">Zelf kiezen</option>
                      </select>
                      {presetKey === 'eigen' && (
                        <>
                          <label className="inline-field">Van <input type="date" value={period.start} onChange={(e) => setPeriod({ ...period, start: e.target.value })} /></label>
                          <label className="inline-field">t/m <input type="date" value={period.end} min={period.start} onChange={(e) => setPeriod({ ...period, end: e.target.value })} /></label>
                        </>
                      )}
                    </>
                  )}
                  {report.projectFilter && projects.length > 0 && (
                    <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project">
                      <option value="">Alle projecten</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                    </select>
                  )}
                </div>
              )}

              <Message msg={msg} />

              {loading ? <p className="muted">Laden…</p> : result && (result.rows.length === 0 ? (
                <p className="muted">Geen gegevens{report.period ? ` in ${periodLabel(period)}` : ''}.</p>
              ) : (
                <div className="table-wrap flat">
                  <table className="compact">
                    <thead><tr>{result.columns.map((c) => <th key={c.k} className={['num', 'money', 'pct'].includes(c.t) ? 'num' : ''}>{c.h}</th>)}</tr></thead>
                    <tbody>
                      {result.rows.map((r, i) => (
                        <tr key={i}>
                          {result.columns.map((c) => (
                            <td key={c.k} className={`${['num', 'money', 'pct'].includes(c.t) ? 'num' : ''}${c.wide ? ' wide-cell' : ''}`}>{show(c, r)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {Object.keys(tot).length > 0 && (
                      <tfoot>
                        <tr className="total-row">
                          {result.columns.map((c, i) => <td key={c.k} className={['num', 'money', 'pct'].includes(c.t) ? 'num' : ''}>{i === 0 ? 'Totaal' : tot[c.k] ?? ''}</td>)}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              ))}
              {result?.rows.length > 0 && <p className="small muted">{result.rows.length} regels{report.period ? ` · ${periodLabel(period)}` : ''}. Bedragen staan per valuta en worden nooit omgerekend.</p>}
            </div>
          )}
        </section>
      </div>
    </>
  );
}