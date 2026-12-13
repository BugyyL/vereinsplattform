import { Link } from 'react-router-dom';
import { useApp } from '../lib/kontext';
import { q, sb } from '../lib/supabase';
import { useLaden, summe } from '../lib/hooks';
import { datum, eur, eurKurz, heute, tageBis } from '../lib/format';
import type { Ausleihe, Beleg, Buchung, Dokument, FinanzZeile, Inventar, Kontostand, Sicherungslauf } from '../lib/types';
import { ladeSicherungsstatus, sicherungsWarnungen } from '../lib/sicherung';
import { BudgetKarte, ladeBudgetStand } from './Budget';
import Verlauf from '../components/Verlauf';
import { Kopf, Laden } from '../components/ui';

export default function Uebersicht() {
  const { darf, stamm, profil } = useApp();
  const fin = darf('finanzenSehen');
  const jetzt = Number(heute().slice(0, 4));

  const { daten, laedt } = useLaden(async () => {
    const [finanzen, staende, belege, ohneBeleg, doks, inv, aus, laeufe, budgets] = await Promise.all([
      fin ? q<FinanzZeile[]>(sb.from('v_finanzen').select('*')) : Promise.resolve([]),
      fin ? q<Kontostand[]>(sb.from('v_kontostaende').select('*')) : Promise.resolve([]),
      q<Beleg[]>(sb.from('belege').select('id,status,hochgeladen_von,partner,ablehnungsgrund').in('status', ['hochgeladen', 'geprueft', 'abgelehnt'])),
      fin ? q<Buchung[]>(sb.from('buchungen').select('id').is('beleg_id', null).neq('art', 'U').is('storno_von', null).eq('storniert', false)) : Promise.resolve([]),
      q<Dokument[]>(sb.from('dokumente').select('id,titel,gueltig_bis').not('gueltig_bis', 'is', null)),
      q<Inventar[]>(sb.from('inventar').select('id,name,menge,mindestbestand').eq('aktiv', true).not('mindestbestand', 'is', null)),
      q<(Ausleihe & { inventar: { name: string } })[]>(sb.from('ausleihen').select('*, inventar(name)').is('zurueck_am', null)),
      fin ? ladeSicherungsstatus((art, nurOk, anzahl, aelteste) => {
        let a = sb.from('sicherungslaeufe').select('*').eq('art', art);
        if (nurOk) a = a.eq('erfolgreich', true);
        return q<Sicherungslauf[]>(a.order('zeitpunkt', { ascending: !!aelteste }).limit(anzahl));
      }) : Promise.resolve([] as Sicherungslauf[]),
      ladeBudgetStand().catch(() => []),
    ]);
    return { finanzen, staende, belege, ohneBeleg, doks, inv, aus, laeufe, budgets };
  }, [fin]);

  if (laedt || !daten) return <Laden />;
  const { finanzen, staende, belege, ohneBeleg, doks, inv, aus, laeufe, budgets } = daten;
  const kommendeBudgets = budgets.filter(b => b.aktiv && (b.bis ?? b.von ?? '9999') >= heute()).slice(0, 3);

  // Jahreswerte seit Gründung
  const jahre = [...new Set(finanzen.map(f => f.jahr))].sort();
  const proJahr = jahre.map(j => ({ jahr: j, ...summe(finanzen.filter(f => f.jahr === j)) }));
  const dieses = proJahr.find(j => j.jahr === jetzt), vorjahr = proJahr.find(j => j.jahr === jetzt - 1);
  const geld = staende.reduce((s, k) => s + k.stand, 0);

  // Letzte Kirmes mit Zahlen
  const kirmesIds = stamm.veranstaltungen.filter(v => v.typ === 'Kirmes').sort((a, b) => (b.jahr ?? 0) - (a.jahr ?? 0));
  const letzteKirmes = kirmesIds.find(v => finanzen.some(f => f.veranstaltung_id === v.id));
  const kirmes = letzteKirmes ? summe(finanzen.filter(f => f.veranstaltung_id === letzteKirmes.id)) : null;

  const offen = belege.filter(b => b.status === 'hochgeladen' || b.status === 'geprueft');
  const meineAbgelehnt = belege.filter(b => b.status === 'abgelehnt' && b.hochgeladen_von === profil?.id);

  const aufgaben: { text: string; link: string }[] = [];
  if (fin) sicherungsWarnungen(laeufe).forEach(text => aufgaben.push({ text, link: darf('datensicherung') ? '/verwaltung?bereich=datensicherung' : '/' }));
  if (darf('belegPruefen')) {
    const h = offen.filter(b => b.status === 'hochgeladen').length, g = offen.filter(b => b.status === 'geprueft').length;
    if (h) aufgaben.push({ text: `${h} Beleg${h > 1 ? 'e' : ''} warten auf Prüfung`, link: '/belege' });
    if (g) aufgaben.push({ text: `${g} geprüfte${g > 1 ? '' : 'r'} Beleg${g > 1 ? 'e' : ''} warten auf Buchung`, link: '/belege' });
  }
  if (darf('buchen') && ohneBeleg.length) aufgaben.push({ text: `${ohneBeleg.length} Buchung${ohneBeleg.length > 1 ? 'en' : ''} ohne Beleg`, link: '/buchungen' });
  meineAbgelehnt.forEach(b => aufgaben.push({ text: `Dein Beleg „${b.partner}“ wurde abgelehnt: ${b.ablehnungsgrund}`, link: '/belege' }));
  doks.filter(d => d.gueltig_bis && tageBis(d.gueltig_bis) <= 60).forEach(d =>
    aufgaben.push({ text: `${tageBis(d.gueltig_bis!) < 0 ? 'Abgelaufen' : 'Läuft bald ab'}: ${d.titel} (${datum(d.gueltig_bis)})`, link: '/dokumente' }));
  inv.filter(i => i.mindestbestand != null && i.menge < i.mindestbestand).forEach(i =>
    aufgaben.push({ text: `Unter Mindestbestand: ${i.name} (${i.menge} von ${i.mindestbestand})`, link: '/inventar' }));
  aus.forEach(a => aufgaben.push({ text: `Ausgeliehen: ${a.inventar?.name} bei ${a.an_person} seit ${datum(a.von)}`, link: '/inventar' }));

  return (
    <>
      <Kopf titel="Übersicht" untertitel={`Stand ${datum(heute())}`} />
      {fin && (
        <div className="grid kpis">
          <div className="kpi"><span>Vereinsvermögen (Geld)</span><b>{eur(geld)}</b>
            <span>{staende.map(k => `${k.name} ${eurKurz(k.stand)}`).join(' · ')}</span></div>
          <div className="kpi"><span>Ergebnis {jetzt} bisher</span><b className={(dieses?.ergebnis ?? 0) >= 0 ? 'pos' : 'neg'}>{eur(dieses?.ergebnis ?? 0)}</b>
            <span>{vorjahr ? `Vorjahr gesamt ${eur(vorjahr.ergebnis)}` : 'Kein Vorjahr erfasst'}</span></div>
          <div className="kpi"><span>{letzteKirmes ? `${letzteKirmes.name} Ergebnis` : 'Kirmes'}</span>
            <b className={(kirmes?.ergebnis ?? 0) >= 0 ? 'pos' : 'neg'}>{kirmes ? eur(kirmes.ergebnis) : '–'}</b>
            <span>{kirmes ? `Einnahmen ${eurKurz(kirmes.e)} · Ausgaben ${eurKurz(kirmes.a)}` : 'Noch keine Zahlen'}</span></div>
          <div className="kpi"><span>Offene Belege</span><b>{offen.length}</b><span>hochgeladen oder geprüft, noch nicht gebucht</span></div>
        </div>
      )}
      {kommendeBudgets.length > 0 && (
        <section style={{ marginTop: 16 }}>
          <div className="kopf" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>Budget kommende Veranstaltungen</h3>
            <div className="aktionen"><Link to="/budget">Alle Budgets</Link></div></div>
          <div className="grid budgets">{kommendeBudgets.map(b => <BudgetKarte key={b.veranstaltung_id} s={b} />)}</div>
        </section>
      )}
      <div className={`grid ${fin ? 'zwei' : ''}`} style={{ marginTop: 16 }}>
        {fin && (
          <section className="karte">
            <h3>Einnahmen und Ausgaben seit Gründung</h3>
            {proJahr.length ? <Verlauf jahre={proJahr} /> : <p className="note">Noch keine Zahlen. Vorjahre lassen sich unter Verwaltung → Vorjahre erfassen.</p>}
          </section>
        )}
        <section className="karte">
          <h3>Zu erledigen</h3>
          <ul className="todo">
            {aufgaben.length ? aufgaben.map((a, i) => <li key={i}><Link to={a.link}>{a.text}</Link></li>) : <li>Alles erledigt.</li>}
          </ul>
          {darf('belegHochladen') && <p style={{ marginTop: 12 }}><Link to="/belege" className="knopf pri">Beleg hochladen</Link></p>}
        </section>
      </div>
    </>
  );
}
