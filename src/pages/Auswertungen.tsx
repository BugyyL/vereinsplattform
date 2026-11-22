import { useMemo, useState } from 'react';
import { useApp } from '../lib/kontext';
import { q, sb } from '../lib/supabase';
import { summe, useLaden } from '../lib/hooks';
import { csvBetrag, csvHerunterladen, datum, eur, eurKurz, heute } from '../lib/format';
import type { FinanzZeile, Kategorie, Kontostand } from '../lib/types';
import { Feld, Kopf, Laden, Leer } from '../components/ui';

const SPHAERE: Record<string, string> = {
  ideell: 'Ideeller Bereich', vermoegensverwaltung: 'Vermögensverwaltung',
  zweckbetrieb: 'Zweckbetrieb', wirtschaftlich: 'Wirtschaftlicher Geschäftsbetrieb',
};

export default function Auswertungen() {
  const { stamm } = useApp();
  const aktJahr = Number(heute().slice(0, 4));
  const [jahr, setJahr] = useState(aktJahr);
  const [veranst, setVeranst] = useState<number | 'alle' | 'ohne'>('alle');

  const { daten, laedt } = useLaden(async () => {
    const [fin, staende, inv] = await Promise.all([
      q<FinanzZeile[]>(sb.from('v_finanzen').select('*')),
      q<Kontostand[]>(sb.from('v_kontostaende').select('*')),
      q<{ anschaffung_wert: number | null }[]>(sb.from('inventar').select('anschaffung_wert').eq('aktiv', true)),
    ]);
    return { fin, staende, sachwert: inv.reduce((s, i) => s + (i.anschaffung_wert ?? 0), 0) };
  });

  const vName = (id: number | null) => id == null ? 'Ohne Veranstaltung' : stamm.veranstaltungen.find(v => v.id === id)?.name ?? '?';
  const vTyp = (id: number | null) => id == null ? null : stamm.veranstaltungen.find(v => v.id === id)?.typ ?? null;

  const jahre = useMemo(() => {
    const s = new Set((daten?.fin ?? []).map(f => f.jahr));
    s.add(aktJahr);
    return [...s].sort((a, b) => b - a);
  }, [daten, aktJahr]);

  if (laedt || !daten) return <Laden />;

  const imJahr = daten.fin.filter(f => f.jahr === jahr);
  const veranstIds = [...new Set(imJahr.map(f => f.veranstaltung_id))]
    .sort((a, b) => (vTyp(a) === 'Allgemein' ? 1 : 0) - (vTyp(b) === 'Allgemein' ? 1 : 0) || vName(a).localeCompare(vName(b)));
  const gewaehlt = veranst === 'alle' ? imJahr : imJahr.filter(f => (veranst === 'ohne' ? f.veranstaltung_id == null : f.veranstaltung_id === veranst));
  const s = summe(gewaehlt);

  const proKat = (art: 'E' | 'A') => {
    const m = new Map<number, number>();
    gewaehlt.filter(f => f.art === art).forEach(f => m.set(f.kategorie_id, (m.get(f.kategorie_id) ?? 0) + f.betrag));
    return [...m.entries()].filter(([, v]) => v !== 0)
      .map(([id, v]) => ({ kat: stamm.kategorien.find(k => k.id === id) as Kategorie, v })).sort((a, b) => b.v - a.v);
  };
  const ein = proKat('E'), aus = proKat('A');

  // Vergleich über die Jahre: bei gewählter Veranstaltung gleicher Typ (z. B. alle Kirmes-Jahre)
  const typ = typeof veranst === 'number' ? vTyp(veranst) : null;
  const vergleich = [...new Set(daten.fin.map(f => f.jahr))].sort((a, b) => b - a).map(j => {
    const z = daten.fin.filter(f => f.jahr === j && (veranst === 'alle' ? true : veranst === 'ohne' ? f.veranstaltung_id == null : vTyp(f.veranstaltung_id) === typ));
    return { jahr: j, ...summe(z), hat: z.length > 0 };
  }).filter(x => x.hat);

  const wechselJahr = (j: number) => {
    setJahr(j);
    if (typeof veranst === 'number' && typ) {
      const passend = stamm.veranstaltungen.find(v => v.typ === typ && (v.jahr === j || v.jahr == null));
      setVeranst(passend ? passend.id : 'alle');
    }
  };

  const sphaeren = Object.entries(SPHAERE).map(([key, name]) => {
    const z = gewaehlt.filter(f => stamm.kategorien.find(k => k.id === f.kategorie_id)?.sphaere === key);
    return { name, ...summe(z), n: z.length };
  }).filter(x => x.n);

  const titel = veranst === 'alle' ? `${jahr}` : vName(veranst === 'ohne' ? null : veranst);
  const geld = daten.staende.reduce((x, k) => x + k.stand, 0);

  const csv = () => csvHerunterladen(`EUER_${titel.replace(/\s+/g, '_')}.csv`, [
    ['Einnahmenüberschussrechnung', titel], [],
    ['Einnahmen', 'Betrag'], ...ein.map(x => [x.kat?.name ?? '?', csvBetrag(x.v)]), ['Summe Einnahmen', csvBetrag(s.e)], [],
    ['Ausgaben', 'Betrag'], ...aus.map(x => [x.kat?.name ?? '?', csvBetrag(x.v)]), ['Summe Ausgaben', csvBetrag(s.a)], [],
    ['Ergebnis', csvBetrag(s.ergebnis)],
  ]);

  const tabelle = (zeilen: typeof ein, gesamt: number, farbe: string) => zeilen.map(x => (
    <tr key={x.kat?.id}><td>{x.kat?.name}</td><td className="n">{eur(x.v)}</td>
      <td style={{ width: '35%' }} className="nodruck"><div className="meter"><i style={{ width: `${Math.max(0, x.v / (gesamt || 1) * 100)}%`, background: farbe }} /></div></td></tr>
  ));

  return (
    <>
      <Kopf titel="Auswertungen">
        <button onClick={csv}>CSV-Export</button>
        <button onClick={() => window.print()}>Kassenbericht drucken / PDF</button>
      </Kopf>
      <div className="nurdruck"><h1>{stamm.vereinsname}</h1><p>Kassenbericht {titel} · erstellt am {datum(heute())}</p></div>

      <div className="filter">
        <Feld label="Jahr"><select value={jahr} onChange={e => wechselJahr(Number(e.target.value))}>{jahre.map(j => <option key={j}>{j}</option>)}</select></Feld>
        <Feld label="Veranstaltung">
          <select value={String(veranst)} onChange={e => setVeranst(e.target.value === 'alle' || e.target.value === 'ohne' ? e.target.value : Number(e.target.value))}>
            <option value="alle">Ganzes Jahr</option>
            {veranstIds.map(id => <option key={String(id)} value={id == null ? 'ohne' : id}>{vName(id)}</option>)}
          </select>
        </Feld>
      </div>

      {!imJahr.length ? <Leer>Für {jahr} gibt es noch keine Zahlen.{jahr < stamm.startJahr && ' Vorjahre werden unter Verwaltung → Vorjahre erfasst.'}</Leer> : <>
        <div className="evs" role="group" aria-label="Veranstaltungen">
          {(['alle', ...veranstIds] as const).map(id => {
            const z = id === 'alle' ? imJahr : imJahr.filter(f => f.veranstaltung_id === id);
            const r = summe(z);
            const wert = id === 'alle' ? 'alle' : id == null ? 'ohne' : id;
            return (
              <button key={String(id)} className="evc" aria-pressed={veranst === wert} onClick={() => setVeranst(wert)}>
                <span>{id === 'alle' ? 'Ganzes Jahr' : vName(id)}</span>
                <b className={r.ergebnis >= 0 ? 'pos' : 'neg'}>{eur(r.ergebnis)}</b>
                <small>+{eurKurz(r.e)} / −{eurKurz(r.a)}</small>
              </button>
            );
          })}
        </div>
        {jahr < stamm.startJahr && <p className="note">Vorjahr: Zahlen aus der erfassten Jahresübersicht.</p>}

        <div className="grid zwei" style={{ marginTop: 12 }}>
          <section className="karte">
            <h3>Einnahmenüberschussrechnung {titel}</h3>
            <p className="note">{jahr === aktJahr ? `1.1.–${datum(heute())}` : `1.1.–31.12.${jahr}`}</p>
            <table style={{ marginTop: 6 }}>
              <thead><tr><th>Einnahmen</th><th className="n">Betrag</th><th className="nodruck"></th></tr></thead>
              <tbody>{tabelle(ein, s.e, 'var(--red)')}
                <tr><td><b>Summe Einnahmen</b></td><td className="n"><b>{eur(s.e)}</b></td><td className="nodruck"></td></tr></tbody>
            </table>
            <table style={{ marginTop: 14 }}>
              <thead><tr><th>Ausgaben</th><th className="n">Betrag</th><th className="nodruck"></th></tr></thead>
              <tbody>{tabelle(aus, s.a, 'var(--slate)')}
                <tr><td><b>Summe Ausgaben</b></td><td className="n"><b>{eur(s.a)}</b></td><td className="nodruck"></td></tr>
                <tr><td><b>{s.ergebnis >= 0 ? 'Überschuss' : 'Fehlbetrag'}</b></td><td className={`n ${s.ergebnis >= 0 ? 'pos' : 'neg'}`}><b>{eur(s.ergebnis)}</b></td><td className="nodruck"></td></tr>
              </tbody>
            </table>
          </section>

          <div className="grid" style={{ alignContent: 'start' }}>
            <section className="karte">
              <h3>{typ && typ !== 'Allgemein' ? `${typ} im Jahresvergleich` : veranst === 'alle' ? 'Jahresvergleich' : `${titel} im Jahresvergleich`}</h3>
              <div className="scroll">
                <table>
                  <thead><tr><th>Jahr</th><th className="n">Einnahmen</th><th className="n">Ausgaben</th><th className="n">Ergebnis</th></tr></thead>
                  <tbody>{vergleich.map(v => (
                    <tr key={v.jahr} className={`klick ${v.jahr === jahr ? 'gewaehlt' : ''}`} onClick={() => wechselJahr(v.jahr)}>
                      <td>{v.jahr}{v.jahr === aktJahr && ' (bisher)'}</td><td className="n">{eurKurz(v.e)}</td><td className="n">{eurKurz(v.a)}</td>
                      <td className={`n ${v.ergebnis >= 0 ? 'pos' : 'neg'}`}>{eurKurz(v.ergebnis)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="note nodruck">Zeile anklicken, um das Jahr zu öffnen.</p>
            </section>

            {sphaeren.length > 0 && (
              <section className="karte">
                <h3>Nach Sphären</h3>
                <table><tbody>{sphaeren.map(x => (
                  <tr key={x.name}><td>{x.name}<div className="note">+{eurKurz(x.e)} / −{eurKurz(x.a)}</div></td>
                    <td className={`n ${x.ergebnis >= 0 ? 'pos' : 'neg'}`}>{eur(x.ergebnis)}</td></tr>
                ))}</tbody></table>
              </section>
            )}

            {jahr === aktJahr && veranst === 'alle' && (
              <section className="karte">
                <h3>Vermögensübersicht {datum(heute())}</h3>
                <table><tbody>
                  {daten.staende.map(k => <tr key={k.konto_id}><td>{k.name}</td><td className="n">{eur(k.stand)}</td></tr>)}
                  <tr><td>Inventar (Anschaffungswerte)</td><td className="n">{eur(daten.sachwert)}</td></tr>
                  <tr><td><b>Gesamt</b></td><td className="n"><b>{eur(geld + daten.sachwert)}</b></td></tr>
                </tbody></table>
                <p className="note">Ohne Abschreibungen, Forderungen und Verbindlichkeiten.</p>
              </section>
            )}
          </div>
        </div>
      </>}
    </>
  );
}
