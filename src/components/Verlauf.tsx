import { useEffect, useRef } from 'react';
import { eur } from '../lib/format';

export interface Jahreswert { jahr: number; e: number; a: number }

/** Balken Einnahmen/Ausgaben je Jahr + Linie Vermögen kumuliert */
export default function Verlauf({ jahre }: { jahre: Jahreswert[] }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    let kum = 0;
    const werte = jahre.map(j => ({ ...j, k: (kum += j.e - j.a) }));
    const zeichnen = () => {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W || !werte.length) { svg.innerHTML = ''; return; }
      const schmal = W < 520;
      const pl = schmal ? 38 : 64, pr = 12, pt = 14, pb = 28, iw = W - pl - pr, ih = H - pt - pb;
      const max = Math.max(1, ...werte.flatMap(j => [j.e, j.a, j.k])) * 1.08;
      const min = Math.min(0, ...werte.map(j => j.k));
      const Y = (v: number) => pt + ih - ((v - min) / (max - min)) * ih;
      const g = iw / werte.length, bw = Math.min(24, g * 0.32);
      const schritt = [100000, 250000, 500000, 1000000, 2500000, 5000000].find(s => max / s <= 6) ?? 10000000;
      let o = '';
      for (let v = Math.ceil(min / schritt) * schritt; v < max; v += schritt) {
        o += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/>`;
        o += `<text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${schmal ? Math.round(v / 100000) + 'k' : (v / 100).toLocaleString('de-DE') + ' €'}</text>`;
      }
      werte.forEach((j, i) => {
        const cx = pl + g * i + g / 2;
        o += `<rect x="${cx - bw - 1}" y="${Y(j.e)}" width="${bw}" height="${Math.max(0, Y(0) - Y(j.e))}" rx="2" fill="var(--red)"><title>${j.jahr} Einnahmen ${eur(j.e)}</title></rect>`;
        o += `<rect x="${cx + 1}" y="${Y(j.a)}" width="${bw}" height="${Math.max(0, Y(0) - Y(j.a))}" rx="2" fill="var(--slate)"><title>${j.jahr} Ausgaben ${eur(j.a)}</title></rect>`;
        o += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--mute)">${schmal ? "'" + String(j.jahr).slice(2) : j.jahr}</text>`;
      });
      const pts = werte.map((j, i) => `${pl + g * i + g / 2},${Y(j.k)}`).join(' ');
      o += `<polyline points="${pts}" fill="none" stroke="var(--gold)" stroke-width="3" stroke-linejoin="round"/>`;
      werte.forEach((j, i) => { o += `<circle cx="${pl + g * i + g / 2}" cy="${Y(j.k)}" r="4" fill="var(--gold)"><title>${j.jahr} Überschuss kumuliert ${eur(j.k)}</title></circle>`; });
      svg.innerHTML = o;
    };
    const ro = new ResizeObserver(zeichnen);
    ro.observe(svg);
    zeichnen();
    return () => ro.disconnect();
  }, [jahre]);

  return (
    <>
      <div className="legende">
        <span><i style={{ background: 'var(--red)' }} />Einnahmen</span>
        <span><i style={{ background: 'var(--slate)' }} />Ausgaben</span>
        <span><i style={{ background: 'var(--gold)' }} />Überschuss kumuliert</span>
      </div>
      <div className="fig"><svg ref={ref} role="img" aria-label="Einnahmen und Ausgaben je Jahr" /></div>
    </>
  );
}
