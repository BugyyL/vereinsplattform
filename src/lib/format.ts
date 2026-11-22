const eurFmt = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const eurRund = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

/** Cent → "1.234,56 €" */
export const eur = (cent: number) => eurFmt.format((cent || 0) / 100);
/** Cent → "1.235 €" */
export const eurKurz = (cent: number) => eurRund.format((cent || 0) / 100) + ' €';
/** "2026-11-22" → "22.11.2026" */
export const datum = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '');
export const zeit = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';

/** "1.234,5" / "1234.50" / "12" → Cent, oder null wenn ungültig */
export function centAus(text: string): number | null {
  const t = text.trim().replace(/\s|€/g, '');
  if (!t) return null;
  // Deutsch: Komma = Dezimaltrenner, Punkt = Tausendertrenner ("1.450" = 1450 €).
  // Ohne Komma gilt ein Punkt nur dann als Dezimaltrenner, wenn danach 1–2 Ziffern folgen ("12.5", "12.50").
  let norm: string;
  if (t.includes(',')) norm = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) norm = t.replace(/\./g, '');
  else norm = t;
  const n = Number(norm);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}
/** Cent → "1234,56" für Eingabefelder */
export const centZuText = (cent?: number | null) =>
  cent == null ? '' : (cent / 100).toFixed(2).replace('.', ',');

export const heute = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const tageBis = (iso: string) =>
  Math.round((new Date(iso).getTime() - new Date(heute()).getTime()) / 86400000);

export function csvHerunterladen(dateiname: string, zeilen: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = '﻿' + zeilen.map(z => z.map(esc).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: dateiname });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** Cent als "1234,56" für CSV (Excel-freundlich) */
export const csvBetrag = (cent: number) => (cent / 100).toFixed(2).replace('.', ',');
