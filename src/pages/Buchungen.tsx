import { useMemo, useState } from 'react';
import { useApp } from '../lib/kontext';
import { dateiOeffnen, q, sb } from '../lib/supabase';
import { useLaden } from '../lib/hooks';
import { csvBetrag, csvHerunterladen, datum, eur, heute, zeit } from '../lib/format';
import type { Beleg, Buchung, Protokolleintrag } from '../lib/types';
import { Dialog, Feld, Kopf, Laden, Leer, Pill, useAktion, useToast } from '../components/ui';
import BuchungDialog from '../components/BuchungDialog';

type Ansicht = 'journal' | 'kassenbuch' | 'protokoll';

export default function Buchungen() {
  const { darf, stamm, person, neuLaden } = useApp();
  const toast = useToast();
  const { ausfuehren, laeuft } = useAktion();
  const [ansicht, setAnsicht] = useState<Ansicht>('journal');
  const [jahr, setJahr] = useState(heute().slice(0, 4));
  const [konto, setKonto] = useState(String(stamm.konten.find(k => k.typ === 'kasse')?.id ?? stamm.konten[0]?.id ?? ''));
  const [veranst, setVeranst] = useState('');
  const [suche, setSuche] = useState('');
  const [neu, setNeu] = useState(false);
  const [storno, setStorno] = useState<Buchung | null>(null);
  const [fest, setFest] = useState(false);

  const { daten, laedt, neu: laden } = useLaden(async () => {
    const [buchungen, belege] = await Promise.all([
      q<Buchung[]>(sb.from('buchungen').select('*').order('datum').order('id')),
      q<Pick<Beleg, 'id' | 'belegnr' | 'datei_pfad'>[]>(sb.from('belege').select('id,belegnr,datei_pfad').eq('status', 'gebucht')),
    ]);
    return { buchungen, belege: new Map(belege.map(b => [b.id, b])) };
  });

  const kName = (id?: number | null) => stamm.konten.find(k => k.id === id)?.name ?? '';
  const katName = (id?: number | null) => stamm.kategorien.find(k => k.id === id)?.name ?? '';
  const vName = (id?: number | null) => stamm.veranstaltungen.find(v => v.id === id)?.name ?? '';
  const vorz = (b: Buchung) => (b.storno_von ? -1 : 1);

  const journal = useMemo(() => (daten?.buchungen ?? [])
    .filter(b => b.datum.startsWith(jahr) && (!veranst || String(b.veranstaltung_id) === veranst)
      && `${b.text} ${daten?.belege.get(b.beleg_id ?? '')?.belegnr ?? ''}`.toLowerCase().includes(suche.toLowerCase()))
    .slice().reverse(), [daten, jahr, veranst, suche]);

  const jahre = Array.from({ length: Number(heute().slice(0, 4)) - stamm.startJahr + 1 }, (_, i) => String(Number(heute().slice(0, 4)) - i));

  const exportieren = () => {
    csvHerunterladen(`Buchungsjournal_${jahr}.csv`, [
      ['Nr', 'Datum', 'Art', 'Text', 'Konto', 'Gegenkonto', 'Kategorie', 'Veranstaltung', 'Betrag', 'Beleg', 'Storno von', 'Storniert', 'Erfasst von', 'Erfasst am'],
      ...journal.slice().reverse().map(b => [
        b.id, datum(b.datum), { E: 'Einnahme', A: 'Ausgabe', U: 'Umbuchung' }[b.art], b.text, kName(b.konto_id), kName(b.gegenkonto_id),
        katName(b.kategorie_id), vName(b.veranstaltung_id), csvBetrag(b.betrag * vorz(b)),
        daten?.belege.get(b.beleg_id ?? '')?.belegnr ?? '', b.storno_von ?? '', b.storniert ? 'ja' : '', person(b.erstellt_von), zeit(b.erstellt_am),
      ]),
    ]);
  };

  return (
    <>
      <Kopf titel="Buchungen" untertitel={stamm.festBis > '1900-01-01' ? `Festgeschrieben bis ${datum(stamm.festBis)}. Festgeschriebene Buchungen lassen sich nur noch stornieren.` : 'Noch nichts festgeschrieben.'}>
        <button onClick={exportieren} disabled={!journal.length}>CSV-Export</button>
        {darf('festschreiben') && <button onClick={() => setFest(true)}>Festschreiben</button>}
        {darf('buchen') && <button className="pri" onClick={() => setNeu(true)}>Neue Buchung</button>}
      </Kopf>

      <div className="segment" role="group" aria-label="Ansicht">
        <button className="sm" aria-pressed={ansicht === 'journal'} onClick={() => setAnsicht('journal')}>Journal</button>
        <button className="sm" aria-pressed={ansicht === 'kassenbuch'} onClick={() => setAnsicht('kassenbuch')}>Kassenbuch</button>
        {darf('protokoll') && <button className="sm" aria-pressed={ansicht === 'protokoll'} onClick={() => setAnsicht('protokoll')}>Änderungsprotokoll</button>}
      </div>

      {ansicht !== 'protokoll' && (
        <div className="filter">
          <Feld label="Jahr"><select value={jahr} onChange={e => setJahr(e.target.value)}>{jahre.map(j => <option key={j}>{j}</option>)}</select></Feld>
          {ansicht === 'journal' ? <>
            <Feld label="Veranstaltung"><select value={veranst} onChange={e => setVeranst(e.target.value)}>
              <option value="">Alle</option>{stamm.veranstaltungen.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Feld>
            <Feld label="Suchen"><input value={suche} onChange={e => setSuche(e.target.value)} placeholder="Text oder Belegnummer" /></Feld>
          </> : (
            <Feld label="Konto"><select value={konto} onChange={e => setKonto(e.target.value)}>{stamm.konten.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Feld>
          )}
        </div>
      )}

      {ansicht === 'protokoll' ? <Protokoll /> : laedt || !daten ? <Laden /> : ansicht === 'journal' ? (
        !journal.length ? <Leer>Keine Buchungen für diese Auswahl.</Leer> : (
          <div className="scroll">
            <table className="stack">
              <thead><tr><th>Datum</th><th>Text</th><th>Konto</th><th>Kategorie</th><th>Veranstaltung</th><th className="n">Betrag</th><th>Beleg</th><th></th></tr></thead>
              <tbody>
                {journal.map(b => {
                  const beleg = daten.belege.get(b.beleg_id ?? '');
                  const ein = b.art === 'E' ? vorz(b) > 0 : b.art === 'A' ? vorz(b) < 0 : null;
                  return (
                    <tr key={b.id} className={b.storniert ? 'aus' : ''}>
                      <td>{datum(b.datum)}</td>
                      <td>{b.text}{b.storno_von && <div className="note">Storno zu Buchung #{b.storno_von}</div>}<div className="note">#{b.id} · {person(b.erstellt_von)}</div></td>
                      <td>{b.art === 'U' ? `${kName(b.konto_id)} → ${kName(b.gegenkonto_id)}` : kName(b.konto_id)}</td>
                      <td>{b.art === 'U' ? 'Umbuchung' : katName(b.kategorie_id)}</td>
                      <td>{vName(b.veranstaltung_id)}</td>
                      <td className={`n ${ein === null ? '' : ein ? 'pos' : 'neg'}`}>{ein === null ? '' : ein ? '+' : '−'}{eur(b.betrag)}</td>
                      <td>{beleg ? (beleg.datei_pfad
                        ? <button className="sm" onClick={() => dateiOeffnen('belege', beleg.datei_pfad!).catch(() => toast('Datei konnte nicht geöffnet werden', true))}>{beleg.belegnr}</button>
                        : <Pill>{beleg.belegnr}</Pill>) : b.art !== 'U' && !b.storno_von ? <Pill ton="rot">fehlt</Pill> : ''}</td>
                      <td>{b.datum <= stamm.festBis ? <span className="lock">🔒 fest</span> : null}
                        {darf('buchen') && !b.storniert && !b.storno_von && <button className="sm" onClick={() => setStorno(b)}>Stornieren</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : <Kassenbuch buchungen={daten.buchungen} kontoId={Number(konto)} jahr={jahr} belegNr={id => daten.belege.get(id ?? '')?.belegnr ?? ''} />}

      <BuchungDialog offen={neu} schliessen={() => setNeu(false)} gespeichert={laden} />

      <Dialog titel="Buchung stornieren" offen={!!storno} schliessen={() => setStorno(null)}>
        {storno && <>
          <p><b>{storno.text}</b><br />{datum(storno.datum)} · {eur(storno.betrag)}</p>
          <p className="note">Es wird eine Gegenbuchung mit dem heutigen Datum angelegt. Die Originalbuchung bleibt sichtbar und wird als storniert markiert. Danach kannst du sie richtig neu buchen.</p>
          <div className="zeile rechts" style={{ marginTop: 12 }}>
            <button onClick={() => setStorno(null)}>Abbrechen</button>
            <button className="pri" disabled={laeuft} onClick={async () => {
              const o = storno;
              const ok = await ausfuehren(() => q(sb.from('buchungen').insert({
                storno_von: o.id, datum: heute(), betrag: o.betrag, art: o.art, konto_id: o.konto_id,
                gegenkonto_id: o.gegenkonto_id, kategorie_id: o.kategorie_id, text: 'Storno',
              })), 'Buchung storniert');
              if (ok) { setStorno(null); laden(); }
            }}>Stornieren</button>
          </div>
        </>}
      </Dialog>

      <FestschreibenDialog offen={fest} schliessen={() => setFest(false)} fertig={async () => { await neuLaden(); laden(); }} />
    </>
  );
}

function Kassenbuch({ buchungen, kontoId, jahr, belegNr }: { buchungen: Buchung[]; kontoId: number; jahr: string; belegNr: (id: string | null) => string }) {
  const { stamm } = useApp();
  const k = stamm.konten.find(x => x.id === kontoId);
  if (!k) return <Leer>Kein Konto gewählt.</Leer>;
  const wirkung = (b: Buchung) => {
    const s = b.storno_von ? -1 : 1;
    if (b.art === 'U') return (b.konto_id === kontoId ? -b.betrag : b.betrag) * s;
    return (b.art === 'E' ? b.betrag : -b.betrag) * s;
  };
  const betroffen = buchungen.filter(b => b.konto_id === kontoId || b.gegenkonto_id === kontoId);
  let stand = k.anfangsbestand + betroffen.filter(b => b.datum < `${jahr}-01-01`).reduce((s, b) => s + wirkung(b), 0);
  const start = stand;
  const zeilen = betroffen.filter(b => b.datum.startsWith(jahr)).map(b => ({ b, w: wirkung(b), s: (stand += wirkung(b)) }));
  return (
    <div className="scroll">
      <table className="stack">
        <thead><tr><th>Datum</th><th>Text</th><th>Beleg</th><th className="n">Einnahme</th><th className="n">Ausgabe</th><th className="n">Bestand</th></tr></thead>
        <tbody>
          <tr><td>01.01.{jahr}</td><td><b>Anfangsbestand</b></td><td></td><td></td><td></td><td className="n"><b>{eur(start)}</b></td></tr>
          {zeilen.map(({ b, w, s }) => (
            <tr key={b.id} className={b.storniert ? 'aus' : ''}>
              <td>{datum(b.datum)}</td><td>{b.text}</td><td>{belegNr(b.beleg_id)}</td>
              <td className="n pos">{w > 0 ? eur(w) : ''}</td><td className="n neg">{w < 0 ? eur(-w) : ''}</td>
              <td className={`n ${s < 0 ? 'neg' : ''}`}><b>{eur(s)}</b></td>
            </tr>
          ))}
          <tr><td></td><td><b>Endbestand</b></td><td></td><td></td><td></td><td className="n"><b>{eur(stand)}</b></td></tr>
        </tbody>
      </table>
    </div>
  );
}

function Protokoll() {
  const { person } = useApp();
  const [tabelle, setTabelle] = useState('');
  const { daten, laedt } = useLaden(() => {
    let abfrage = sb.from('protokoll').select('*').order('zeitpunkt', { ascending: false }).limit(300);
    if (tabelle) abfrage = abfrage.eq('tabelle', tabelle);
    return q<Protokolleintrag[]>(abfrage);
  }, [tabelle]);
  const AKTION: Record<string, string> = { INSERT: 'angelegt', UPDATE: 'geändert', DELETE: 'gelöscht' };
  const beschreibung = (p: Protokolleintrag) => {
    const r = (p.neu ?? p.alt ?? {}) as Record<string, unknown>;
    const titel = r.text ?? r.partner ?? r.name ?? r.titel ?? r.benutzername ?? r.anzeigename ?? '';
    if (p.aktion === 'UPDATE' && p.alt && p.neu) {
      const geaendert = Object.keys(p.neu).filter(k => JSON.stringify(p.neu![k]) !== JSON.stringify(p.alt![k]));
      return `${titel} · ${geaendert.map(k => `${k}: ${String(p.alt![k] ?? '–')} → ${String(p.neu![k] ?? '–')}`).join(', ')}`;
    }
    return String(titel);
  };
  return (
    <>
      <div className="filter">
        <Feld label="Bereich"><select value={tabelle} onChange={e => setTabelle(e.target.value)}>
          <option value="">Alle</option>
          {['buchungen', 'belege', 'festschreibungen', 'jahressummen', 'konten', 'kategorien', 'veranstaltungen', 'inventar', 'ausleihen', 'dokumente', 'profile']
            .map(t => <option key={t} value={t}>{t}</option>)}
        </select></Feld>
      </div>
      <p className="note">Jede Änderung wird automatisch von der Datenbank protokolliert und kann nicht gelöscht werden. Angezeigt werden die letzten 300 Einträge.</p>
      {laedt ? <Laden /> : !daten?.length ? <Leer>Keine Einträge.</Leer> : (
        <table className="stack">
          <thead><tr><th>Zeitpunkt</th><th>Wer</th><th>Bereich</th><th>Aktion</th><th>Details</th></tr></thead>
          <tbody>{daten.map(p => (
            <tr key={p.id}><td>{zeit(p.zeitpunkt)}</td><td>{p.nutzer_id ? person(p.nutzer_id) : 'System'}</td><td>{p.tabelle}</td>
              <td>{AKTION[p.aktion] ?? p.aktion}</td><td style={{ overflowWrap: 'anywhere' }}>{beschreibung(p)}</td></tr>
          ))}</tbody>
        </table>
      )}
    </>
  );
}

function FestschreibenDialog({ offen, schliessen, fertig }: { offen: boolean; schliessen: () => void; fertig: () => void }) {
  const { stamm } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  // Mögliche Stichtage: Monatsenden nach der letzten Festschreibung bis Ende Vormonat
  const ende = (j: number, m: number) => new Date(Date.UTC(j, m + 1, 0)).toISOString().slice(0, 10);
  const optionen: string[] = [];
  const h = new Date();
  for (let i = 1; i <= 24; i++) {
    const d = ende(h.getFullYear(), h.getMonth() - i);
    if (d > stamm.festBis && Number(d.slice(0, 4)) >= stamm.startJahr) optionen.push(d);
  }
  const [bis, setBis] = useState('');
  return (
    <Dialog titel="Zeitraum festschreiben" offen={offen} schliessen={schliessen}>
      {!optionen.length ? <p>Alle abgeschlossenen Monate sind bereits festgeschrieben.</p> : <>
        <p className="note">Nach dem Festschreiben können Buchungen bis zu diesem Tag nicht mehr angelegt werden. Fehler lassen sich dann nur noch per Storno mit heutigem Datum korrigieren. Das kann nicht rückgängig gemacht werden.</p>
        <Feld label="Festschreiben bis einschließlich">
          <select value={bis} onChange={e => setBis(e.target.value)}>
            <option value="">Bitte wählen</option>{optionen.map(o => <option key={o} value={o}>{datum(o)}</option>)}
          </select>
        </Feld>
        <div className="zeile rechts" style={{ marginTop: 12 }}>
          <button onClick={schliessen}>Abbrechen</button>
          <button className="pri" disabled={!bis || laeuft} onClick={async () => {
            if (await ausfuehren(() => q(sb.from('festschreibungen').insert({ bis })), `Festgeschrieben bis ${datum(bis)}`)) { setBis(''); schliessen(); fertig(); }
          }}>Endgültig festschreiben</button>
        </div>
      </>}
    </Dialog>
  );
}
