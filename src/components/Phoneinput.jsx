import { useState } from 'react';

// Telefoonnummer met landcode. Wordt opgeslagen als één tekst, bijv. "+597 8123456".
// Per land: [code, naam, min. cijfers, max. cijfers, voorbeeld, heeft "0" vooraan in eigen land].
// Het aantal cijfers is ZONDER landcode en zonder de 0 die je binnen het land vooraan typt.
const LANDEN = [
  ['+597', 'Suriname', 6, 7, '8123456', false],
  ['+31', 'Nederland', 9, 9, '612345678', true],
  ['+594', 'Frans-Guyana', 9, 9, '694123456', true],
  ['+592', 'Guyana', 7, 7, '6091234', false],
  ['+599', 'Curaçao', 7, 8, '95181234', false],
  ['+297', 'Aruba', 7, 7, '5601234', false],
  ['+1', 'VS / Canada', 10, 10, '2015550123', false],
  ['+32', 'België', 8, 9, '470123456', true],
  ['+49', 'Duitsland', 6, 11, '15123456789', true],
  ['+44', 'Verenigd Koninkrijk', 9, 10, '7400123456', true],
  ['+55', 'Brazilië', 10, 11, '11961234567', true],
  ['+58', 'Venezuela', 10, 10, '4121234567', true],
  ['+91', 'India', 10, 10, '8123456789', true],
  ['+62', 'Indonesië', 8, 12, '812345678', true],
  ['+86', 'China', 10, 11, '13123456789', true],
];
export const COUNTRIES = LANDEN.map(([c, land]) => [c, land]);
const REGEL = Object.fromEntries(LANDEN.map(([c, land, min, max, voorbeeld, trunk]) => [c, { land, min, max, voorbeeld, trunk }]));
const DEFAULT_CODE = '+597';

// "+597 8123456" → { code: '+597', number: '8123456' }. Een oud nummer zonder landcode blijft gewoon staan.
export function splitPhone(value) {
  const v = String(value ?? '').trim();
  if (!v.startsWith('+')) return { code: DEFAULT_CODE, number: v };
  const match = [...COUNTRIES].sort((a, b) => b[0].length - a[0].length).find(([c]) => v.startsWith(c));
  if (!match) return { code: DEFAULT_CODE, number: v };
  return { code: match[0], number: v.slice(match[0].length).trim() };
}

export function joinPhone(code, number) {
  let n = String(number ?? '').replace(/[^\d ]/g, '').replace(/\s+/g, ' ').trim();
  // De 0 die je binnen het land vooraan typt (bijv. 06… in Nederland) hoort niet bij een internationaal nummer.
  if (REGEL[code]?.trunk) n = n.replace(/^0+\s*/, '');
  return n ? `${code} ${n}` : '';
}

// Controle op het aantal cijfers bij de gekozen landcode. Leeg = geen fout (verplicht of niet bepaalt het formulier).
export function phoneError(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  const { code, number } = splitPhone(v);
  const r = REGEL[code];
  const cijfers = number.replace(/\D/g, '').length;
  if (!r || cijfers === 0) return null;
  if (cijfers >= r.min && cijfers <= r.max) return null;
  const nodig = r.min === r.max ? `${r.min} cijfers` : code === '+597' ? '6 cijfers (vast) of 7 cijfers (mobiel)' : `${r.min} tot ${r.max} cijfers`;
  return `Een nummer uit ${r.land} heeft ${nodig}${r.trunk ? ' (zonder 0 vooraan)' : ''}. Nu: ${cijfers}.`;
}

export default function PhoneInput({ id, value, onChange, disabled = false }) {
  const { code, number } = splitPhone(value);
  const [aangeraakt, setAangeraakt] = useState(false);
  const fout = phoneError(value);
  const r = REGEL[code];
  // Fout pas tonen na het verlaten van het veld, of meteen als er te veel cijfers staan.
  const toon = fout && (aangeraakt || number.replace(/\D/g, '').length > (r?.max ?? 99));
  return (
    <>
    <div className="phone-input">
      <select aria-label="Landcode" value={code} disabled={disabled} onChange={(e) => onChange(joinPhone(e.target.value, number))}>
        {COUNTRIES.map(([c, land]) => <option key={c} value={c}>{c} {land}</option>)}
      </select>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder={r?.voorbeeld ?? '8123456'}
        maxLength={20}
        value={number}
        disabled={disabled}
        aria-invalid={toon ? 'true' : undefined}
        aria-describedby={toon ? `${id}-fout` : undefined}
        onBlur={() => setAangeraakt(true)}
        onChange={(e) => onChange(joinPhone(code, e.target.value))}
      />
    </div>
    {toon && <span id={`${id}-fout`} className="phone-error" role="alert">{fout}</span>}
    </>
  );
}