import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../lib/kontext';
import { q, sb } from '../lib/supabase';
import { centAus, centZuText, datum as dDatum, heute } from '../lib/format';
import type { Beleg } from '../lib/types';
import { Dialog, Feld, useAktion } from './ui';

type Art = 'E' | 'A' | 'U';

export default function BuchungDialog({ offen, beleg, schliessen, gespeichert }: {
  offen: boolean; beleg?: Beleg | null; schliessen: () => void; gespeichert: () => void;
}) {
  const { stamm } = useApp();
  const { laeuft, ausfuehren } = useAktion();
  const konten = stamm.konten.filter(k => k.aktiv);
  const allgemein = stamm.veranstaltungen.find(v => v.typ === 'Allgemein');

  const [f, setF] = useState({
    datum: heute(), betrag: '', art: 'A' as Art, konto: '', gegenkonto: '', kategorie: '', veranstaltung: '', text: '',
  });
  const [fehler, setFehler] = useState('');

  useEffect(() => {
    if (!offen) return;
    setFehler('');
    setF({
      datum: beleg?.datum ?? heute(),
      betrag: beleg ? centZuText(beleg.betrag) : '',
      art: 'A',
      konto: String(konten.find(k => k.typ === 'bank')?.id ?? konten[0]?.id ?? ''),
      gegenkonto: '',
      kategorie: '',
      veranstaltung: String(beleg?.veranstaltung_id ?? allgemein?.id ?? ''),
      text: beleg ? [beleg.partner, beleg.zweck].filter(Boolean).join(' – ') : '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen, beleg]);

  const kats = stamm.kategorien.filter(k => k.aktiv && k.art === f.art);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));

  const speichern = async (e: FormEvent) => {
    e.preventDefault();
    setFehler('');
    const betrag = centAus(f.betrag);
    if (!betrag) return setFehler('Bitte einen Betrag größer 0 eingeben');
    if (f.datum <= stamm.festBis) return setFehler(`Bis ${dDatum(stamm.festBis)} ist festgeschrieben. Bitte ein späteres Datum wählen.`);
    if (Number(f.datum.slice(0, 4)) < stamm.startJahr) return setFehler(`Einzelbuchungen erst ab ${stamm.startJahr}. Vorjahre unter Verwaltung → Vorjahre erfassen.`);
    if (f.art === 'U' && (!f.gegenkonto || f.gegenkonto === f.konto)) return setFehler('Bitte zwei verschiedene Konten wählen');
    if (f.art !== 'U' && !f.kategorie) return setFehler('Bitte eine Kategorie wählen');
    const ok = await ausfuehren(() => q(sb.from('buchungen').insert({
      datum: f.datum, betrag, art: f.art, text: f.text.trim(),
      konto_id: Number(f.konto),
      gegenkonto_id: f.art === 'U' ? Number(f.gegenkonto) : null,
      kategorie_id: f.art === 'U' ? null : Number(f.kategorie),
      veranstaltung_id: f.veranstaltung ? Number(f.veranstaltung) : null,
      beleg_id: beleg?.id ?? null,
    })), beleg ? 'Beleg gebucht' : 'Gebucht');
    if (ok) { gespeichert(); schliessen(); }
  };

  return (
    <Dialog titel={beleg ? 'Beleg buchen' : 'Neue Buchung'} offen={offen} schliessen={schliessen}>
      {beleg && <p className="note">{beleg.partner}{beleg.zweck ? ` – ${beleg.zweck}` : ''}</p>}
      <form onSubmit={speichern}>
        <div className="formular" style={{ marginTop: 10 }}>
          <Feld label="Art">
            <select value={f.art} onChange={e => setF(x => ({ ...x, art: e.target.value as Art, kategorie: '' }))}>
              <option value="A">Ausgabe</option><option value="E">Einnahme</option>{!beleg && <option value="U">Umbuchung</option>}
            </select>
          </Feld>
          <Feld label="Datum"><input type="date" value={f.datum} onChange={set('datum')} required /></Feld>
          <Feld label="Betrag in €"><input inputMode="decimal" value={f.betrag} onChange={set('betrag')} placeholder="0,00" required /></Feld>
          <Feld label={f.art === 'U' ? 'Von Konto' : 'Konto'}>
            <select value={f.konto} onChange={set('konto')}>{konten.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
          </Feld>
          {f.art === 'U' ? (
            <Feld label="Auf Konto">
              <select value={f.gegenkonto} onChange={set('gegenkonto')} required>
                <option value="">Bitte wählen</option>
                {konten.filter(k => String(k.id) !== f.konto).map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </Feld>
          ) : (
            <Feld label="Kategorie">
              <select value={f.kategorie} onChange={set('kategorie')} required>
                <option value="">Bitte wählen</option>
                {kats.map(k => <option key={k.id} value={k.id}>{k.nummer ? `${k.nummer} ` : ''}{k.name}</option>)}
              </select>
            </Feld>
          )}
          <Feld label="Veranstaltung">
            <select value={f.veranstaltung} onChange={set('veranstaltung')}>
              <option value="">Keine</option>
              {stamm.veranstaltungen.filter(v => v.aktiv).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Feld>
          <Feld label="Buchungstext" breit><input value={f.text} onChange={set('text')} required maxLength={200} /></Feld>
        </div>
        {fehler && <p className="fehlertext" role="alert">{fehler}</p>}
        <p className="note">Buchungen lassen sich danach nicht mehr ändern, nur stornieren.</p>
        <div className="zeile rechts" style={{ marginTop: 12 }}>
          <button type="button" onClick={schliessen}>Abbrechen</button>
          <button className="pri" disabled={laeuft}>{laeuft ? 'Buchen …' : 'Buchen'}</button>
        </div>
      </form>
    </Dialog>
  );
}
