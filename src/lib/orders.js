// Gedeelde logica voor offertes en facturen: labels, totalen en de afdruk/PDF in GGTECH-huisstijl.
import { esc } from '../components/ui';

export const QUOTE_STATUS = {
  concept: { label: 'Concept', tone: 'grey' },
  ter_goedkeuring: { label: 'Ter goedkeuring', tone: 'amber' },
  goedgekeurd: { label: 'Goedgekeurd', tone: 'green' },
  afgewezen: { label: 'Afgewezen', tone: 'red' },
};

export const PAY_STATUS = {
  openstaand: { label: 'Openstaand', tone: 'blue' },
  deels_betaald: { label: 'Deels betaald', tone: 'amber' },
  te_laat: { label: 'Te laat', tone: 'red' },
  betaald: { label: 'Betaald', tone: 'green' },
  geannuleerd: { label: 'Geannuleerd', tone: 'grey' },
};

const r2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

// Zelfde rekenregels als de database (quote_overview / invoice_overview).
export function calcTotals(doc, lines, paid = 0) {
  const material = r2(lines.reduce((t, l) => t + r2(Number(l.quantity || 0) * Number(l.unit_price || 0)), 0));
  const labor = Number(doc.labor_amount || 0);
  const discount = Number(doc.discount_amount || 0);
  const subtotal = r2(material + labor - discount);
  const vat = doc.vat_enabled ? r2(subtotal * Number(doc.vat_percentage || 0) / 100) : 0;
  const total = r2(subtotal + vat);
  const deposit = r2(total * Number(doc.deposit_percentage || 0) / 100);
  return { material, labor, discount, subtotal, vat, total, deposit, paid: r2(paid), open: Math.max(r2(total - paid), 0) };
}

// Bedrag zoals op de GGTECH-documenten: 18,382.82
export function amountEn(v) {
  return Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function longDate(iso) {
  if (!iso) return '';
  return new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('nl-NL', { day: '2-digit', month: 'long', year: 'numeric' });
}

function qtyText(q, unit) {
  const n = Number(q || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return `${n} ${unit || ''}`.trim();
}

// Lijnen groeperen: eerst de hoofdbegroting (zonder groepstitel), dan de groepen in volgorde.
export function groupLines(lines) {
  const groups = [];
  [...lines].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).forEach((l) => {
    const title = l.group_title || '';
    let g = groups.find((x) => x.title === title);
    if (!g) { g = { title, lines: [] }; groups.push(g); }
    g.lines.push(l);
  });
  return groups;
}

const LOGO = `
<svg class="logo" viewBox="0 0 600 195" xmlns="http://www.w3.org/2000/svg" aria-label="GG TECH – Meten is weten">
  <rect width="600" height="195" fill="#cce953"/>
  <path d="M246 47 L293 25 M253 43 V72 H347 V43 M336 31 L354 44" fill="none" stroke="#1d1d1b" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/>
  <polygon points="309,16 333,16 322,33 331,33 302,58 314,39 305,39" fill="#1d1d1b"/>
  <text x="300" y="128" text-anchor="middle" font-family="'Arial Black', 'Archivo Black', Archivo, Arial, sans-serif" font-weight="900" font-size="66" letter-spacing="5" fill="#1d1d1b">GG TECH</text>
  <text x="300" y="164" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="21" letter-spacing="13" fill="#1d1d1b">Meten is weten</text>
</svg>`;

// Bouwt het complete HTML-document voor afdrukken of opslaan als PDF.
export function buildOrderHtml({ type, doc, lines, company: c = {}, payments = [] }) {
  const isQuote = type === 'offerte';
  const cur = doc.currency || 'SRD';
  const t = calcTotals(doc, lines, payments.reduce((s, p) => s + Number(p.amount), 0));
  const groups = groupLines(lines);
  const items = String(doc.work_items || '').split('\n').map((s) => s.trim()).filter(Boolean);

  const info = (rows) => rows.filter(([, v]) => v).map(([k, v]) => `<tr><th>${esc(k)}</th><td>: ${esc(v)}</td></tr>`).join('');
  const lineTable = (g, i) => `
    ${g.title ? `<h3>${esc(g.title)}</h3>` : (i === 0 ? '<h3>Begroting:</h3>' : '')}
    <table class="lines">
      <thead><tr><th>Omschrijving aankoop materialen</th><th class="q">Aantal</th><th class="n">Prijs per eenheid (${esc(cur)})</th><th class="n">Totaal (${esc(cur)})</th></tr></thead>
      <tbody>${g.lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="q">${esc(qtyText(l.quantity, l.unit))}</td><td class="n">${amountEn(l.unit_price)}</td><td class="n">${amountEn(r2(Number(l.quantity) * Number(l.unit_price)))}</td></tr>`).join('')}</tbody>
    </table>`;
  const sumRow = (label, value, sign = '') => `<tr><th>${label}</th><td class="cur">${esc(cur)}</td><td class="n">${amountEn(value)}</td><td class="sign">${sign}</td></tr>`;
  const bankLine = [c.bank_account, c.bank_name].filter(Boolean).join(' --- ');
  const contactLines = [
    c.address && `${c.address} – Suriname`,
    c.phone && `Tel.: ${c.phone}`,
    c.social_media,
    c.email && `Email: ${c.email}`,
    c.website && `Website: ${c.website}`,
  ].filter(Boolean);

  return `<!doctype html><html lang="nl"><head><meta charset="utf-8">
<title>${isQuote ? 'Offerte' : 'Factuur'} ${esc(doc.order_number || '')}${doc.recipient_name ? ` - ${esc(doc.recipient_name)}` : ''}</title>
<style>
  @page { size: letter; margin: 12mm 16mm 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Times New Roman', Times, serif; font-size: 12.5px; color: #111; }
  .bar { position: sticky; top: 0; background: #2f400c; color: #fff; padding: 10px 16px; display: flex; gap: 12px; align-items: center; font-family: Arial, sans-serif; font-size: 13px; z-index: 2; }
  .bar button { background: #9dd532; color: #2f400c; border: 0; border-radius: 6px; padding: 8px 14px; font-weight: 800; cursor: pointer; }
  .page { max-width: 720px; margin: 24px auto 60px; padding: 0 8px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; margin-bottom: 22px; }
  .logo { width: 300px; height: auto; display: block; }
  .logo-img { width: auto; max-width: 300px; max-height: 110px; object-fit: contain; }
  .contact { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 13px; line-height: 1.45; text-align: left; }
  h1 { font-size: 13px; margin: 0 0 8px; }
  table.info { border-collapse: collapse; margin-bottom: 12px; }
  table.info th { text-align: left; font-weight: bold; padding: 1px 34px 1px 0; vertical-align: top; white-space: nowrap; }
  table.info td { padding: 1px 0; }
  .place { margin: 18px 0 14px; }
  .subject { margin: 0 0 14px; }
  h3 { font-size: 12.5px; margin: 14px 0 3px; text-decoration: underline; }
  ul { margin: 4px 0 12px 22px; padding-left: 14px; }
  table.lines { width: calc(100% - 2px); margin-left: 1px; border-collapse: collapse; margin-bottom: 6px; }
  table.lines th, table.lines td { border: 1px solid #333; padding: 2px 6px; }
  table.lines th { text-align: left; font-weight: bold; }
  .n { text-align: right; white-space: nowrap; }
  .q { white-space: nowrap; }
  table.sum { border-collapse: collapse; margin: 14px 0 6px; }
  table.sum th { text-align: left; padding: 1px 40px 1px 0; }
  table.sum td { padding: 1px 0 1px 6px; }
  table.sum td.cur { text-decoration: underline; }
  table.sum td.n { text-decoration: underline; font-weight: bold; padding-left: 8px; }
  table.sum td.sign { padding-left: 4px; font-weight: bold; }
  table.sum tr.total th, table.sum tr.total td { font-weight: bold; }
  .terms { margin: 12px 0; white-space: pre-wrap; }
  .bank { margin-top: 18px; line-height: 1.4; }
  .closing { margin: 34px auto 0; max-width: 560px; text-align: center; color: #5b8f1f; font-size: 13px; white-space: pre-wrap; }
  footer { text-align: center; font-weight: bold; font-size: 18px; margin-top: 40px; }
  table.wrap { width: 100%; border-collapse: collapse; }
  table.wrap > tbody > tr > td, table.wrap > tfoot > tr > td { padding: 0; }
  .footer-space { display: none; }
  .stamp { display: inline-block; border: 2px solid #b3261e; color: #b3261e; font-family: Arial, sans-serif; font-weight: 800; padding: 3px 10px; margin-left: 10px; font-size: 11px; letter-spacing: .08em; }
  @media print {
    .bar { display: none; }
    .page { margin: 0; max-width: none; padding: 0; }
    footer { position: fixed; bottom: 0; left: 0; right: 0; margin: 0; }
    .footer-space { display: block; height: 16mm; }
    tr { page-break-inside: avoid; }
  }
</style></head><body>
<div class="bar"><button onclick="window.print()">Afdrukken / opslaan als PDF</button><span>Kies bij de printer "Opslaan als PDF". Op de iPhone: Deel → Opties → PDF.</span></div>
<div class="page"><table class="wrap"><tbody><tr><td>
  <header>${c.logo_src ? `<img class="logo logo-img" src="${esc(c.logo_src)}" alt="${esc(c.short_name || 'Logo')}">` : LOGO}<div class="contact">${contactLines.map(esc).join('<br>')}</div></header>
  <h1>${isQuote ? 'Offerte' : 'Factuur'}${!isQuote && doc.cancelled ? '<span class="stamp">GEANNULEERD</span>' : ''}</h1>
  <table class="info">
    ${info([['Van', c.short_name || 'GGTECH'], ['Contactnummer', c.phone], ['Ordernummer', doc.order_number], ['KKF', c.kkf_number]])}
    <tr><td colspan="2" style="height:10px"></td></tr>
    ${info([[isQuote ? 'Aan' : 'Opdrachtgever', doc.recipient_name], ['Ten aanzien van', doc.attention_to], ['Adres', doc.address],
            [doc.contact_persons && doc.contact_persons.includes(' en ') ? 'Contactpersonen' : 'Contactpersoon', doc.contact_persons], ['Contact nummers', doc.contact_numbers]])}
  </table>
  <div class="place">${esc(doc.place || c.city || 'Wanica')}, ${esc(longDate(isQuote ? doc.quote_date : doc.invoice_date))}</div>
  ${doc.subject ? `<p class="subject"><b>Betreft:</b> ${esc(doc.subject)}</p>` : ''}
  ${items.length ? `<p style="margin:0"><b>Te verrichten werkzaamheden:</b></p><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  ${groups.length ? groups.map(lineTable).join('') : ''}
  <table class="sum">
    ${sumRow('Materiaal totaal', t.material)}
    ${t.labor ? sumRow('Arbeidskosten', t.labor, '(+)') : ''}
    ${t.discount ? sumRow('Korting', t.discount, '(-)') : ''}
    ${sumRow('Sub totaal', t.subtotal)}
    ${doc.vat_enabled ? sumRow(`${c.fin_number ? `Fin. nr. ${esc(c.fin_number)} ` : ''}BTW ${Number(doc.vat_percentage).toLocaleString('nl-NL')}%`, t.vat, '(+)') : ''}
    ${payments.length ? sumRow('Totaal', t.total) : ''}
    ${payments.map((p) => sumRow(`Reeds betaald d.d. ${esc(longDate(p.payment_date))}`, p.amount, '(-)')).join('')}
    <tr class="total">${payments.length ? `<th>Nog te betalen</th><td class="cur">${esc(cur)}</td><td class="n">${amountEn(t.open)}</td><td></td>` : `<th>Totaal</th><td class="cur">${esc(cur)}</td><td class="n">${amountEn(t.total)}</td><td></td>`}</tr>
    ${isQuote && t.deposit ? sumRow(`Aanbetaling bij akkoord (${Number(doc.deposit_percentage).toLocaleString('nl-NL')}%)`, t.deposit) : ''}
  </table>
  ${isQuote && doc.valid_until ? `<p>Deze offerte is geldig tot en met ${esc(longDate(doc.valid_until))}.</p>` : ''}
  ${!isQuote && doc.due_date ? `<p>Gelieve te betalen vóór ${esc(longDate(doc.due_date))} onder vermelding van ordernummer ${esc(doc.order_number)}.</p>` : ''}
  ${doc.payment_terms ? `<div class="terms"><b>Betalingsvoorwaarden:</b> ${esc(doc.payment_terms)}</div>` : ''}
  ${bankLine ? `<div class="bank"><b>Bankgegevens:</b><br><b>Naam:</b> ${esc(c.short_name || 'GGTECH')}<br><b>${esc(cur)} :</b> ${esc(bankLine)}</div>` : ''}
  ${c.closing_text ? `<div class="closing">${esc(c.closing_text)}</div>` : ''}
  </td></tr></tbody><tfoot><tr><td><span class="footer-space"></span></td></tr></tfoot></table>
  <footer>${esc(c.footer_text || 'German Gio Technical --- afgekort GGTECH | est. 2009')}</footer>
</div></body></html>`;
}

// Opent het afdrukvenster. Roep aan vanuit een klik (anders blokkeert de browser het venster).
export function openPrintWindow() {
  const w = window.open('', '_blank');
  if (!w) { window.alert('Het afdrukvenster werd geblokkeerd. Sta pop-ups toe voor deze site.'); return null; }
  w.document.write('<p style="font-family:sans-serif;padding:30px">Document wordt klaargezet…</p>');
  return w;
}
export function writePrintWindow(w, html) {
  w.document.open();
  w.document.write(html);
  w.document.close();
}

// Eigen logo (Beheer → Bedrijfsgegevens) als data-URL, zodat de PDF op zichzelf staat.
// Geen logo of niet te laden: null, dan gebruikt de PDF het standaardlogo.
export async function loadLogoDataUrl(supabase, path) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from('bedrijfslogo').download(path);
  if (error || !data) return null;
  return new Promise((resolve) => {
    const r = new window.FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(data);
  });
}