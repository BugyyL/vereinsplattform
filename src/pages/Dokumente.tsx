import { useState, type FormEvent } from 'react';
import { useApp } from '../lib/kontext';
import { dateiEndung, dateiOeffnen, q, sb } from '../lib/supabase';
import { useLaden } from '../lib/hooks';
import { datum, tageBis } from '../lib/format';
import type { Dokument } from '../lib/types';
import { Dialog, Feld, Kopf, Laden, Leer, Pill, useAktion, useToast } from '../components/ui';

const KATEGORIEN = ['Satzung', 'Protokoll', 'Vertrag', 'Genehmigung', 'Versicherung', 'Behörde', 'Sicherheit', 'Sonstiges'];

export default function Dokumente() {
  const { darf } = useApp();
  const toast = useToast();
  const [kat, setKat] = useState('');
  const [neu, setNeu] = useState<Dokument | 'neu' | null>(null);
  const { daten, laedt, neu: laden } = useLaden(() => q<Dokument[]>(sb.from('dokumente').select('*').order('kategorie').order('titel')));

  const liste = (daten ?? []).filter(d => !kat || d.kategorie === kat)
    .sort((a, b) => (a.gueltig_bis ?? '9999').localeCompare(b.gueltig_bis ?? '9999'));

  const gueltig = (d: Dokument) => {
    if (!d.gueltig_bis) return <Pill>unbefristet</Pill>;
    const n = tageBis(d.gueltig_bis);
    if (n < 0) return <Pill ton="rot">abgelaufen {datum(d.gueltig_bis)}</Pill>;
    if (n <= 60) return <Pill ton="gelb">läuft ab {datum(d.gueltig_bis)}</Pill>;
    return <Pill ton="gruen">gültig bis {datum(d.gueltig_bis)}</Pill>;
  };

  return (
    <>
      <Kopf titel="Dokumente" untertitel="Dokumente mit Ablaufdatum erscheinen 60 Tage vorher in der Übersicht.">
        {darf('dokumente') && <button className="pri" onClick={() => setNeu('neu')}>Dokument hochladen</button>}
      </Kopf>
      <div className="filter">
        <Feld label="Kategorie"><select value={kat} onChange={e => setKat(e.target.value)}><option value="">Alle</option>{KATEGORIEN.map(k => <option key={k}>{k}</option>)}</select></Feld>
      </div>
      {laedt ? <Laden /> : !liste.length ? <Leer>Noch keine Dokumente.</Leer> : (
        <table className="stack">
          <thead><tr><th>Titel</th><th>Kategorie</th><th>Datum</th><th>Gültigkeit</th><th>Sichtbar für</th><th></th></tr></thead>
          <tbody>{liste.map(d => (
            <tr key={d.id}>
              <td><b>{d.titel}</b></td><td>{d.kategorie}</td><td>{datum(d.datum)}</td><td>{gueltig(d)}</td>
              <td>{d.sichtbarkeit === 'alle' ? 'Alle' : 'Ohne Helfer'}</td>
              <td><div className="zeile">
                {d.datei_pfad && <button className="sm" onClick={() => dateiOeffnen('dokumente', d.datei_pfad!).catch(() => toast('Datei konnte nicht geöffnet werden', true))}>Öffnen</button>}
                {darf('dokumente') && <button className="sm" onClick={() => setNeu(d)}>Bearbeiten</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <DokumentDialog dok={neu} schliessen={() => setNeu(null)} gespeichert={laden} />
    </>
  );
}

function DokumentDialog({ dok, schliessen, gespeichert }: { dok: Dokument | 'neu' | null; schliessen: () => void; gespeichert: () => void }) {
  const { ausfuehren, laeuft } = useAktion();
  const [f, setF] = useState({ titel: '', kategorie: 'Vertrag', datum: '', gueltig_bis: '', sichtbarkeit: 'alle' as 'alle' | 'vorstand' });
  const [datei, setDatei] = useState<File | null>(null);
  const [geladen, setGeladen] = useState<typeof dok>(null);
  if (dok !== geladen) {
    setGeladen(dok);
    setDatei(null);
    setF(dok && dok !== 'neu'
      ? { titel: dok.titel, kategorie: dok.kategorie, datum: dok.datum ?? '', gueltig_bis: dok.gueltig_bis ?? '', sichtbarkeit: dok.sichtbarkeit }
      : { titel: '', kategorie: 'Vertrag', datum: '', gueltig_bis: '', sichtbarkeit: 'alle' });
  }
  const speichern = async (e: FormEvent) => {
    e.preventDefault();
    if (dok === 'neu' && !datei) return;
    const ok = await ausfuehren(async () => {
      const werte: Record<string, unknown> = { titel: f.titel.trim(), kategorie: f.kategorie, datum: f.datum || null, gueltig_bis: f.gueltig_bis || null };
      if (datei) {
        // Sichtbarkeit steckt im Pfad, damit auch die Datei selbst geschützt ist
        const pfad = `${f.sichtbarkeit}/${crypto.randomUUID()}.${dateiEndung(datei.name)}`;
        await q(sb.storage.from('dokumente').upload(pfad, datei, { contentType: datei.type || undefined }));
        Object.assign(werte, { datei_pfad: pfad, datei_name: datei.name, sichtbarkeit: f.sichtbarkeit });
      } else if (dok === 'neu') {
        werte.sichtbarkeit = f.sichtbarkeit;
      }
      if (dok === 'neu') await q(sb.from('dokumente').insert(werte));
      else if (dok) await q(sb.from('dokumente').update(werte).eq('id', dok.id));
    }, 'Gespeichert');
    if (ok) { gespeichert(); schliessen(); }
  };
  return (
    <Dialog titel={dok === 'neu' ? 'Dokument hochladen' : 'Dokument bearbeiten'} offen={!!dok} schliessen={schliessen}>
      <form onSubmit={speichern}>
        <div className="formular">
          <Feld label="Titel" breit><input value={f.titel} onChange={e => setF({ ...f, titel: e.target.value })} required /></Feld>
          <Feld label="Kategorie"><select value={f.kategorie} onChange={e => setF({ ...f, kategorie: e.target.value })}>{KATEGORIEN.map(k => <option key={k}>{k}</option>)}</select></Feld>
          <Feld label="Datum"><input type="date" value={f.datum} onChange={e => setF({ ...f, datum: e.target.value })} /></Feld>
          <Feld label="Gültig bis (optional)"><input type="date" value={f.gueltig_bis} onChange={e => setF({ ...f, gueltig_bis: e.target.value })} /></Feld>
          <Feld label="Sichtbar für">
            <select value={f.sichtbarkeit} disabled={dok !== 'neu' && !datei} onChange={e => setF({ ...f, sichtbarkeit: e.target.value as 'alle' | 'vorstand' })}>
              <option value="alle">Alle</option><option value="vorstand">Alle außer Helfer</option>
            </select>
          </Feld>
          <Feld label={dok === 'neu' ? 'Datei' : 'Neue Version hochladen (optional)'} breit>
            <input type="file" onChange={e => setDatei(e.target.files?.[0] ?? null)} required={dok === 'neu'} />
          </Feld>
        </div>
        {dok !== 'neu' && <p className="note">Die Sichtbarkeit lässt sich nur zusammen mit einer neuen Datei ändern.</p>}
        <div className="zeile rechts" style={{ marginTop: 14 }}>
          <button type="button" onClick={schliessen}>Abbrechen</button><button className="pri" disabled={laeuft}>Speichern</button>
        </div>
      </form>
    </Dialog>
  );
}
