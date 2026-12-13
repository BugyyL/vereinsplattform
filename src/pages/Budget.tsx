import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../lib/kontext';
import { q, sb } from '../lib/supabase';
import { useLaden } from '../lib/hooks';
import { centAus, centZuText, datum, eur, eurKurz, heute } from '../lib/format';
import type { BudgetStand, BudgetZeile, Veranstaltung } from '../lib/types';
import { Dialog, Kopf, Laden, Leer, Pill, useAktion } from '../components/ui';

/** Alle 60 Sekunden und beim Zurückkehren in die App neu laden – die Anzeige bleibt aktuell */
function useAktualisieren(neu: () => void) {
  useEffect(() => {
    const t = window.setInterval(neu, 60_000);
    const sichtbar = () => { if (document.visibilityState === 'visible') neu(); };
    document.addEventListener('visibilitychange', sichtbar);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', sichtbar); };
  }, [neu]);
}

export const ladeBudgetStand = () => q<BudgetStand[]>(sb.rpc('budget_stand'));

const kommend = (s: { bis: string | null; von: string | null; aktiv: boolean }) =>
  s.aktiv && (s.bis ?? s.von ?? '9999') >= heute();

/** Ampel: unter 75 % verbraucht grün, bis 100 % gelb, darüber rot */
export function ampel(s: Pick<BudgetStand, 'budget' | 'ausgegeben' | 'vorgemerkt' | 'verfuegbar'>) {
  if (s.verfuegbar < 0) return 'ueber';
  return s.budget && (s.ausgegeben + s.vorgemerkt) / s.budget >= 0.75 ? 'knapp' : 'ok';
}

export function Balken({ budget, ausgegeben, vorgemerkt = 0, duenn }: { budget: number; ausgegeben: number; vorgemerkt?: number; duenn?: boolean }) {
  const basis = Math.max(budget, ausgegeben + vorgemerkt, 1);
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / basis) * 100))}%`;
  const ueber = ausgegeben + vorgemerkt > budget;
  return (
    <div className={`balken ${duenn ? 'duenn' : ''} ${ueber ? 'ueber' : ''}`} role="img"
      aria-label={`${eurKurz(ausgegeben)} ausgegeben, ${eurKurz(vorgemerkt)} vorgemerkt von ${eurKurz(budget)}`}>
      <i className="aus" style={{ width: pct(ausgegeben) }} />
      <i className="vor" style={{ width: pct(vorgemerkt) }} />
    </div>
  );
}

/** Karte mit dem Gesamtstand einer Veranstaltung – für alle sichtbar */
export function BudgetKarte({ s, onClick, gewaehlt }: { s: BudgetStand; onClick?: () => void; gewaehlt?: boolean }) {
  const a = ampel(s);
  const verbraucht = s.budget ? Math.round(((s.ausgegeben + s.vorgemerkt) / s.budget) * 100) : 0;
  const inhalt = (
    <>
      <div className="kopfzeile">
        <h4>{s.name}</h4>
        <span className="note">{s.von ? `${datum(s.von)}${s.bis && s.bis !== s.von ? ' – ' + datum(s.bis) : ''}` : ''}</span>
      </div>
      <div className={`rest ${a}`}>
        {a === 'ueber' ? `${eur(-s.verfuegbar)} drüber` : eur(s.verfuegbar)}
        <small>{a === 'ueber' ? 'Budget überschritten' : 'noch verfügbar'} · {verbraucht} % verplant</small>
      </div>
      <Balken budget={s.budget} ausgegeben={s.ausgegeben} vorgemerkt={s.vorgemerkt} />
      <div className="legende">
        <span><i className="punkt aus" />ausgegeben {eurKurz(s.ausgegeben)}</span>
        {s.vorgemerkt > 0 && <span><i className="punkt vor" />vorgemerkt {eurKurz(s.vorgemerkt)}</span>}
        <span><i className="punkt frei" />Budget {eurKurz(s.budget)}</span>
      </div>
    </>
  );
  return onClick
    ? <button type="button" className={`budget ${gewaehlt ? 'gewaehlt' : ''}`} onClick={onClick} aria-pressed={gewaehlt}>{inhalt}</button>
    : <div className="budget">{inhalt}</div>;
}

export default function Budget() {
  const { darf, stamm } = useApp();
  const details = darf('budgetDetails'), pflegen = darf('budgetPflegen');
  const [alle, setAlle] = useState(false);
  const [gewaehlt, setGewaehlt] = useState<number | null>(null);
  const [bearbeiten, setBearbeiten] = useState<Veranstaltung | null>(null);
  const [neuWaehlen, setNeuWaehlen] = useState(false);
  const { daten, laedt, fehler, neu } = useLaden(ladeBudgetStand, []);
  useAktualisieren(neu);

  const liste = useMemo(() => (daten ?? []).filter(s => alle || kommend(s)), [daten, alle]);
  const auswahl = liste.find(s => s.veranstaltung_id === gewaehlt) ?? (details ? liste[0] : undefined);
  const ohneBudget = stamm.veranstaltungen.filter(v => v.aktiv && !(daten ?? []).some(s => s.veranstaltung_id === v.id));

  return (
    <>
      <Kopf titel="Budget" untertitel="Wie viel Geld für die Veranstaltungen noch zur Verfügung steht – aktualisiert sich von selbst">
        {pflegen && <button className="pri" onClick={() => setNeuWaehlen(true)}>Budget anlegen</button>}
      </Kopf>
      <div className="segment" role="group" aria-label="Veranstaltungen" style={{ marginBottom: 14 }}>
        <button className="sm" aria-pressed={!alle} onClick={() => setAlle(false)}>Kommende</button>
        <button className="sm" aria-pressed={alle} onClick={() => setAlle(true)}>Alle</button>
      </div>

      {fehler && <p className="note" style={{ color: 'var(--neg)' }}>{fehler}</p>}
      {laedt && !daten ? <Laden /> : liste.length ? (
        <div className="grid budgets">
          {liste.map(s => <BudgetKarte key={s.veranstaltung_id} s={s} gewaehlt={details && auswahl?.veranstaltung_id === s.veranstaltung_id}
            onClick={details ? () => setGewaehlt(s.veranstaltung_id) : undefined} />)}
        </div>
      ) : (
        <Leer>{alle ? 'Noch für keine Veranstaltung ein Budget festgelegt.' : 'Für keine kommende Veranstaltung ist ein Budget festgelegt.'}
          {pflegen && ' Über „Budget anlegen“ geht es los.'}</Leer>
      )}
      <p className="note" style={{ marginTop: 10 }}>
        <b>Ausgegeben</b> = gebuchte Ausgaben der Veranstaltung. <b>Vorgemerkt</b> = Belege, die für die Veranstaltung hochgeladen,
        aber noch nicht gebucht sind. Beim Hochladen eines Belegs also die Veranstaltung mit auswählen.
      </p>

      {details && auswahl && (
        <Aufteilung key={auswahl.veranstaltung_id} s={auswahl} pflegen={pflegen}
          bearbeiten={() => setBearbeiten(stamm.veranstaltungen.find(v => v.id === auswahl.veranstaltung_id) ?? null)} />
      )}

      <Dialog titel="Budget anlegen – Veranstaltung wählen" offen={neuWaehlen} schliessen={() => setNeuWaehlen(false)}>
        {ohneBudget.length ? (
          <div className="grid" style={{ gap: 8 }}>
            {ohneBudget.map(v => <button key={v.id} onClick={() => { setNeuWaehlen(false); setBearbeiten(v); }}>{v.name}</button>)}
          </div>
        ) : <p className="note">Alle aktiven Veranstaltungen haben schon ein Budget. Neue Veranstaltungen legst du unter Verwaltung → Veranstaltungen an.</p>}
      </Dialog>
      {bearbeiten && <BudgetBearbeiten v={bearbeiten} schliessen={() => setBearbeiten(null)}
        fertig={() => { setGewaehlt(bearbeiten.id); setAlle(a => a || !kommend({ ...bearbeiten })); setBearbeiten(null); neu(); }} />}
    </>
  );
}

/** Aufteilung nach Kategorien – Vorstand, Kasse, Jugendorga */
function Aufteilung({ s, pflegen, bearbeiten }: { s: BudgetStand; pflegen: boolean; bearbeiten: () => void }) {
  const { daten, laedt, neu } = useLaden(() => q<BudgetZeile[]>(sb.rpc('budget_details', { p_veranstaltung: s.veranstaltung_id })), [s.veranstaltung_id, s.ausgegeben, s.budget]);
  useAktualisieren(neu);
  if (laedt && !daten) return <Laden />;
  const zeilen = daten ?? [];
  const aus = zeilen.filter(z => z.art === 'A'), ein = zeilen.filter(z => z.art === 'E');
  const ePlan = s.einnahmen_plan ?? 0, eIst = s.einnahmen_ist ?? 0;
  return (
    <section className="karte" style={{ marginTop: 18 }}>
      <div className="kopf" style={{ marginBottom: 6 }}>
        <div><h3 style={{ margin: 0 }}>{s.name} – Aufteilung</h3><p className="note">Budget je Kategorie und was davon schon ausgegeben ist</p></div>
        {pflegen && <div className="aktionen"><button onClick={bearbeiten}>Budget bearbeiten</button></div>}
      </div>
      <table className="stack">
        <thead><tr><th>Kategorie</th><th className="n">Budget</th><th className="n">Ausgegeben</th><th className="n">Noch frei</th><th style={{ width: '28%' }}></th></tr></thead>
        <tbody>
          {aus.map(z => (
            <tr key={z.kategorie_id}>
              <td data-l="Kategorie">{[z.nummer, z.kategorie].filter(Boolean).join(' ')}
                {!z.budget && <> <Pill ton="gelb">ohne Budget</Pill></>}{z.notiz && <div className="note">{z.notiz}</div>}</td>
              <td data-l="Budget" className="n">{eur(z.budget)}</td>
              <td data-l="Ausgegeben" className="n">{eur(z.ist)}</td>
              <td data-l="Noch frei" className={`n ${z.budget - z.ist < 0 ? 'neg' : ''}`}>{eur(z.budget - z.ist)}</td>
              <td><Balken budget={z.budget} ausgegeben={z.ist} duenn /></td>
            </tr>
          ))}
          {s.vorgemerkt > 0 && (
            <tr>
              <td data-l="Kategorie"><i className="punkt vor" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, marginInlineEnd: 6 }} />
                Vorgemerkt <span className="note">(offene Belege, noch keiner Kategorie zugeordnet)</span></td>
              <td></td><td data-l="Vorgemerkt" className="n">{eur(s.vorgemerkt)}</td><td></td><td></td>
            </tr>
          )}
          <tr style={{ fontWeight: 700 }}>
            <td data-l="">Gesamt</td><td data-l="Budget" className="n">{eur(s.budget)}</td>
            <td data-l="Ausgegeben + vorgemerkt" className="n">{eur(s.ausgegeben + s.vorgemerkt)}</td>
            <td data-l="Noch verfügbar" className={`n ${s.verfuegbar < 0 ? 'neg' : 'pos'}`}>{eur(s.verfuegbar)}</td><td></td>
          </tr>
        </tbody>
      </table>
      {!aus.length && <Leer>Noch keine Ausgaben-Kategorien budgetiert.</Leer>}

      {(ein.length > 0 || ePlan > 0) && (
        <details className="einnahmen">
          <summary>Einnahmen-Plan und geplantes Ergebnis</summary>
          <table className="stack" style={{ marginTop: 8 }}>
            <thead><tr><th>Einnahme</th><th className="n">Geplant</th><th className="n">Bisher</th><th style={{ width: '28%' }}></th></tr></thead>
            <tbody>
              {ein.map(z => (
                <tr key={z.kategorie_id}>
                  <td data-l="Einnahme">{[z.nummer, z.kategorie].filter(Boolean).join(' ')}{!z.budget && <> <Pill>ohne Plan</Pill></>}</td>
                  <td data-l="Geplant" className="n">{eur(z.budget)}</td><td data-l="Bisher" className="n">{eur(z.ist)}</td>
                  <td><Balken budget={z.budget} ausgegeben={z.ist} duenn /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid kpis" style={{ marginTop: 12 }}>
            <div className="kpi"><span>Geplantes Ergebnis</span><b className={ePlan - s.budget >= 0 ? 'pos' : 'neg'}>{eur(ePlan - s.budget)}</b>
              <span>Einnahmen-Plan {eurKurz(ePlan)} − Budget {eurKurz(s.budget)}</span></div>
            <div className="kpi"><span>Ergebnis bisher</span><b className={eIst - s.ausgegeben >= 0 ? 'pos' : 'neg'}>{eur(eIst - s.ausgegeben)}</b>
              <span>Einnahmen {eurKurz(eIst)} − Ausgaben {eurKurz(s.ausgegeben)}</span></div>
          </div>
        </details>
      )}
    </section>
  );
}

/** Budget je Kategorie festlegen – Admin und Kassenwart */
function BudgetBearbeiten({ v, schliessen, fertig }: { v: Veranstaltung; schliessen: () => void; fertig: () => void }) {
  const { stamm } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const [werte, setWerte] = useState<Record<number, string> | null>(null);
  const [vorher, setVorher] = useState<Record<number, number>>({});

  useEffect(() => {
    q<{ kategorie_id: number; betrag: number }[]>(sb.from('budgets').select('kategorie_id,betrag').eq('veranstaltung_id', v.id)).then(rows => {
      const m = Object.fromEntries(rows.map(r => [r.kategorie_id, r.betrag]));
      setVorher(m);
      setWerte(Object.fromEntries(rows.map(r => [r.kategorie_id, centZuText(r.betrag)])));
    });
  }, [v.id]);

  const kat = stamm.kategorien.filter(k => k.aktiv || vorher[k.id]);
  const aus = kat.filter(k => k.art === 'A'), ein = kat.filter(k => k.art === 'E');
  const summe = (ks: typeof kat) => ks.reduce((s, k) => s + (centAus(werte?.[k.id] ?? '') ?? 0), 0);

  const speichern = async (e: FormEvent) => {
    e.preventDefault();
    if (!werte) return;
    const ok = await ausfuehren(async () => {
      const upsert: { veranstaltung_id: number; kategorie_id: number; betrag: number }[] = [];
      const loeschen: number[] = [];
      for (const k of kat) {
        const cent = centAus(werte[k.id] ?? '') ?? 0;
        if (cent > 0 && cent !== vorher[k.id]) upsert.push({ veranstaltung_id: v.id, kategorie_id: k.id, betrag: cent });
        if (cent <= 0 && vorher[k.id]) loeschen.push(k.id);
      }
      if (upsert.length) await q(sb.from('budgets').upsert(upsert, { onConflict: 'veranstaltung_id,kategorie_id' }));
      if (loeschen.length) await q(sb.from('budgets').delete().eq('veranstaltung_id', v.id).in('kategorie_id', loeschen));
    }, 'Budget gespeichert');
    if (ok) fertig();
  };

  const zeile = (k: (typeof kat)[number]) => (
    <label key={k.id} style={{ display: 'contents' }}>
      <span>{[k.nummer, k.name].filter(Boolean).join(' ')}</span>
      <input inputMode="decimal" placeholder="0,00" value={werte?.[k.id] ?? ''}
        onChange={e => setWerte(w => ({ ...(w ?? {}), [k.id]: e.target.value }))} aria-label={`Budget ${k.name} in Euro`} />
    </label>
  );

  return (
    <Dialog titel={`Budget ${v.name}`} offen schliessen={schliessen} breit>
      {!werte ? <Laden /> : (
        <form onSubmit={speichern}>
          <p className="note" style={{ marginTop: 0 }}>Beträge in Euro. Leer lassen oder 0 = kein Budget für diese Kategorie.</p>
          <h4 style={{ margin: '12px 0 8px' }}>Ausgaben</h4>
          <div className="budget-eingabe">{aus.map(zeile)}</div>
          <p style={{ textAlign: 'right', fontWeight: 700, margin: '8px 0 0' }}>Budget gesamt: {eur(summe(aus))}</p>
          <details className="einnahmen" open={summe(ein) > 0}>
            <summary>Geplante Einnahmen (optional)</summary>
            <div className="budget-eingabe" style={{ marginTop: 8 }}>{ein.map(zeile)}</div>
            <p style={{ textAlign: 'right', margin: '8px 0 0' }}>Einnahmen geplant: {eur(summe(ein))} · geplantes Ergebnis: <b>{eur(summe(ein) - summe(aus))}</b></p>
          </details>
          <div className="zeile rechts" style={{ marginTop: 16 }}>
            <button type="button" onClick={schliessen}>Abbrechen</button><button className="pri" disabled={laeuft}>Speichern</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
