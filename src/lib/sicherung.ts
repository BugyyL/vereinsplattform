import type { Sicherungslauf } from './types';

/** Grenzwerte aus dem Datensicherungskonzept (Abschnitt 8 „Überwachung“) */
export const GRENZEN = {
  sicherungStunden: 36,
  testTage: 100,
  jahresarchivBisMonat: 2, // Ende Februar
};

const STUNDE = 3600_000;

/**
 * Warnungen zur Datensicherung für die Übersicht.
 * `laeufe` = Einträge aus public.sicherungslaeufe, beliebige Reihenfolge.
 */
export function sicherungsWarnungen(laeufe: Sicherungslauf[], jetzt = new Date()): string[] {
  const w: string[] = [];
  const neu = [...laeufe].sort((a, b) => b.zeitpunkt.localeCompare(a.zeitpunkt));
  const alter = (l: Sicherungslauf) => (jetzt.getTime() - new Date(l.zeitpunkt).getTime()) / STUNDE;

  const letzte = neu.find(l => l.art === 'sicherung');
  const letzteOk = neu.find(l => l.art === 'sicherung' && l.erfolgreich);
  if (!letzte) w.push('Datensicherung: Es gibt noch keine Sicherung.');
  else if (!letzte.erfolgreich) w.push(`Datensicherung: Die letzte Sicherung ist fehlgeschlagen${letzte.meldung ? ` (${letzte.meldung})` : ''}.`);
  if (letzteOk && alter(letzteOk) > GRENZEN.sicherungStunden)
    w.push(`Datensicherung: Die letzte erfolgreiche Sicherung ist ${Math.floor(alter(letzteOk))} Stunden alt.`);

  const test = neu.find(l => l.art === 'wiederherstellungstest' && l.erfolgreich);
  const testFehler = neu.find(l => l.art === 'wiederherstellungstest');
  if (testFehler && !testFehler.erfolgreich) w.push('Datensicherung: Der letzte Wiederherstellungstest ist fehlgeschlagen.');
  if (!test) w.push('Datensicherung: Es gibt noch keinen bestandenen Wiederherstellungstest.');
  else if (alter(test) / 24 > GRENZEN.testTage)
    w.push(`Datensicherung: Der letzte bestandene Wiederherstellungstest ist ${Math.floor(alter(test) / 24)} Tage alt.`);

  // Ein Jahresarchiv wird nur erwartet, wenn die Plattform im Vorjahr schon in Betrieb war
  // (es gab im Vorjahr oder früher bereits eine Sicherung)
  const vorjahr = jetzt.getFullYear() - 1;
  const ersteSicherung = [...neu].reverse().find(l => l.art === 'sicherung');
  const imBetrieb = !!ersteSicherung && new Date(ersteSicherung.zeitpunkt).getFullYear() <= vorjahr;
  const archiv = neu.some(l => l.art === 'jahresarchiv' && l.erfolgreich && Number(l.details?.jahr) === vorjahr);
  if (imBetrieb && !archiv && jetzt.getMonth() + 1 > GRENZEN.jahresarchivBisMonat)
    w.push(`Datensicherung: Das Jahresarchiv ${vorjahr} fehlt.`);

  return w;
}

/** Lädt genau die Einträge, die für die Warnungen nötig sind (je Art letzter und letzter erfolgreicher Lauf, dazu die erste Sicherung) */
export async function ladeSicherungsstatus(
  abfrage: (art: Sicherungslauf['art'], nurOk: boolean, anzahl: number, aelteste?: boolean) => Promise<Sicherungslauf[]>,
): Promise<Sicherungslauf[]> {
  const teile = await Promise.all([
    abfrage('sicherung', false, 1, true),
    abfrage('sicherung', false, 1), abfrage('sicherung', true, 1),
    abfrage('wiederherstellungstest', false, 1), abfrage('wiederherstellungstest', true, 1),
    abfrage('jahresarchiv', true, 50),
  ]);
  const gesehen = new Set<number>();
  return teile.flat().filter(l => !gesehen.has(l.id) && gesehen.add(l.id));
}
