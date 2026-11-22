import { useCallback, useEffect, useState } from 'react';
import { meldung } from './supabase';

/** Lädt Daten beim Öffnen und bei Änderung der Abhängigkeiten; `neu()` lädt erneut */
export function useLaden<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [daten, setDaten] = useState<T | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const laden = useCallback(fn, deps);
  const neu = useCallback(async () => {
    setLaedt(true);
    try {
      setDaten(await laden());
      setFehler(null);
    } catch (e) {
      setFehler(meldung(e));
    } finally {
      setLaedt(false);
    }
  }, [laden]);
  useEffect(() => { neu(); }, [neu]);
  return { daten, fehler, laedt, neu };
}

/** Summiert Einnahmen/Ausgaben einer Liste von Finanzzeilen */
export function summe(zeilen: { art: 'E' | 'A'; betrag: number }[]) {
  let e = 0, a = 0;
  for (const z of zeilen) z.art === 'E' ? (e += z.betrag) : (a += z.betrag);
  return { e, a, ergebnis: e - a };
}
