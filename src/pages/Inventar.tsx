import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../lib/kontext';
import { dateiEndung, dateiOeffnen, q, sb } from '../lib/supabase';
import { useLaden } from '../lib/hooks';
import { FUER_FOTOS, verkleinern } from '../lib/bild';
import { centAus, centZuText, csvBetrag, csvHerunterladen, datum, eur, heute } from '../lib/format';
import type { Ausleihe, Inventar as Artikel } from '../lib/types';
import { Dialog, Feld, Kopf, Laden, Leer, Pill, useAktion, useToast } from '../components/ui';

const LEER = { name: '', kategorie: '', menge: '1', einheit: 'Stk', lagerort: '', zustand: 'gut', mindestbestand: '', anschaffung_datum: '', anschaffung_wert: '', notiz: '' };

export default function Inventar() {
  const { darf, stamm } = useApp();
  const toast = useToast();
  const { ausfuehren, laeuft } = useAktion();
  const [suche, setSuche] = useState('');
  const [kat, setKat] = useState('');
  const [ort, setOrt] = useState('');
  const [bearbeiten, setBearbeiten] = useState<Artikel | 'neu' | null>(null);
  const [ausgeben, setAusgeben] = useState<Artikel | null>(null);

  const { daten, laedt, neu } = useLaden(async () => {
    const [artikel, ausleihen] = await Promise.all([
      q<Artikel[]>(sb.from('inventar').select('*').eq('aktiv', true).order('kategorie').order('name')),
      q<Ausleihe[]>(sb.from('ausleihen').select('*').is('zurueck_am', null)),
    ]);
    return { artikel, ausleihen };
  });

  const ortName = (id: number | null) => stamm.lagerorte.find(l => l.id === id)?.name ?? '–';
  const kategorien = useMemo(() => [...new Set((daten?.artikel ?? []).map(a => a.kategorie))].sort(), [daten]);
  const liste = (daten?.artikel ?? []).filter(a =>
    (!kat || a.kategorie === kat) && (!ort || String(a.lagerort_id) === ort) &&
    `${a.name} ${a.notiz ?? ''} ${ortName(a.lagerort_id)}`.toLowerCase().includes(suche.toLowerCase()));

  const export_ = () => csvHerunterladen(`Inventar_${heute()}.csv`, [
    ['Gegenstand', 'Kategorie', 'Menge', 'Einheit', 'Lagerort', 'Zustand', 'Mindestbestand', 'Angeschafft', 'Wert', 'Ausgeliehen an', 'Notiz'],
    ...liste.map(a => [a.name, a.kategorie, String(a.menge).replace('.', ','), a.einheit, ortName(a.lagerort_id), a.zustand, a.mindestbestand ?? '',
      datum(a.anschaffung_datum), a.anschaffung_wert != null ? csvBetrag(a.anschaffung_wert) : '',
      daten!.ausleihen.filter(x => x.inventar_id === a.id).map(x => `${x.an_person} (${x.menge})`).join(', '), a.notiz ?? '']),
  ]);

  return (
    <>
      <Kopf titel="Inventar" untertitel={daten && `${daten.artikel.length} Gegenstände · Anschaffungswert ${eur(daten.artikel.reduce((s, a) => s + (a.anschaffung_wert ?? 0), 0))} · ${daten.ausleihen.length} ausgeliehen`}>
        <button onClick={export_} disabled={!liste.length}>Bestandsliste (CSV)</button>
        {darf('inventar') && <button className="pri" onClick={() => setBearbeiten('neu')}>Gegenstand anlegen</button>}
      </Kopf>
      <div className="filter">
        <Feld label="Suchen"><input value={suche} onChange={e => setSuche(e.target.value)} placeholder="z. B. Zapfanlage" /></Feld>
        <Feld label="Kategorie"><select value={kat} onChange={e => setKat(e.target.value)}><option value="">Alle</option>{kategorien.map(k => <option key={k}>{k}</option>)}</select></Feld>
        <Feld label="Lagerort"><select value={ort} onChange={e => setOrt(e.target.value)}><option value="">Alle</option>{stamm.lagerorte.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Feld>
      </div>

      {laedt || !daten ? <Laden /> : !liste.length ? <Leer>{daten.artikel.length ? 'Nichts gefunden.' : 'Noch kein Inventar erfasst.'}</Leer> : (
        <table className="stack">
          <thead><tr><th>Gegenstand</th><th>Kategorie</th><th className="n">Menge</th><th>Lagerort</th><th>Zustand</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {liste.map(a => {
              const aus = daten.ausleihen.filter(x => x.inventar_id === a.id);
              const knapp = a.mindestbestand != null && a.menge < a.mindestbestand;
              return (
                <tr key={a.id}>
                  <td><b>{a.name}</b>{a.notiz && <div className="note">{a.notiz}</div>}
                    {a.foto_pfad && <button className="link note" onClick={() => dateiOeffnen('inventar', a.foto_pfad!).catch(() => toast('Foto konnte nicht geöffnet werden', true))}>Foto</button>}</td>
                  <td>{a.kategorie}</td>
                  <td className={`n ${knapp ? 'neg' : ''}`}>{String(a.menge).replace('.', ',')} {a.einheit}{a.mindestbestand != null && <div className="note">min. {a.mindestbestand}</div>}</td>
                  <td>{ortName(a.lagerort_id)}</td>
                  <td>{a.zustand}</td>
                  <td>{aus.length ? aus.map(x => <div key={x.id}><Pill ton="gelb">bei {x.an_person}{x.menge !== 1 ? ` (${x.menge})` : ''}</Pill><div className="note">seit {datum(x.von)}</div></div>) : <Pill ton="gruen">im Lager</Pill>}</td>
                  <td>{darf('inventar') && <div className="zeile">
                    <button className="sm" onClick={() => setBearbeiten(a)}>Bearbeiten</button>
                    <button className="sm" onClick={() => setAusgeben(a)}>Ausgeben</button>
                    {aus.map(x => <button key={x.id} className="sm" disabled={laeuft}
                      onClick={() => ausfuehren(async () => { await q(sb.from('ausleihen').update({ zurueck_am: heute() }).eq('id', x.id)); await neu(); }, 'Zurückgegeben')}>
                      Zurück von {x.an_person}</button>)}
                  </div>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <ArtikelDialog artikel={bearbeiten} kategorien={kategorien} schliessen={() => setBearbeiten(null)} gespeichert={neu} />
      <AusgebenDialog artikel={ausgeben} schliessen={() => setAusgeben(null)} gespeichert={neu} />
    </>
  );
}

function ArtikelDialog({ artikel, kategorien, schliessen, gespeichert }: { artikel: Artikel | 'neu' | null; kategorien: string[]; schliessen: () => void; gespeichert: () => void }) {
  const { stamm } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const [f, setF] = useState(LEER);
  const [foto, setFoto] = useState<File | null>(null);
  const [geladen, setGeladen] = useState<Artikel | 'neu' | null>(null);
  if (artikel !== geladen) {
    setGeladen(artikel);
    setFoto(null);
    setF(artikel && artikel !== 'neu' ? {
      name: artikel.name, kategorie: artikel.kategorie, menge: String(artikel.menge).replace('.', ','), einheit: artikel.einheit,
      lagerort: String(artikel.lagerort_id ?? ''), zustand: artikel.zustand, mindestbestand: artikel.mindestbestand?.toString() ?? '',
      anschaffung_datum: artikel.anschaffung_datum ?? '', anschaffung_wert: centZuText(artikel.anschaffung_wert), notiz: artikel.notiz ?? '',
    } : { ...LEER, lagerort: String(stamm.lagerorte[0]?.id ?? '') });
  }
  const set = (k: keyof typeof LEER) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));
  const zahl = (t: string) => t.trim() === '' ? null : Number(t.replace(',', '.'));

  const speichern = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await ausfuehren(async () => {
      let foto_pfad = artikel && artikel !== 'neu' ? artikel.foto_pfad : null;
      if (foto) {
        const klein = await verkleinern(foto, FUER_FOTOS);
        foto_pfad = `${crypto.randomUUID()}.${dateiEndung(klein.name)}`;
        await q(sb.storage.from('inventar').upload(foto_pfad, klein, { contentType: klein.type || undefined }));
      }
      const werte = {
        name: f.name.trim(), kategorie: f.kategorie.trim(), menge: zahl(f.menge) ?? 0, einheit: f.einheit.trim() || 'Stk',
        lagerort_id: f.lagerort ? Number(f.lagerort) : null, zustand: f.zustand.trim() || 'gut', mindestbestand: zahl(f.mindestbestand),
        anschaffung_datum: f.anschaffung_datum || null, anschaffung_wert: centAus(f.anschaffung_wert), notiz: f.notiz.trim() || null, foto_pfad,
      };
      if (artikel === 'neu') await q(sb.from('inventar').insert(werte));
      else if (artikel) await q(sb.from('inventar').update(werte).eq('id', artikel.id));
    }, 'Gespeichert');
    if (ok) { gespeichert(); schliessen(); }
  };

  const ausmustern = async () => {
    if (!artikel || artikel === 'neu') return;
    if (await ausfuehren(() => q(sb.from('inventar').update({ aktiv: false }).eq('id', artikel.id)), 'Ausgemustert')) { gespeichert(); schliessen(); }
  };

  return (
    <Dialog titel={artikel === 'neu' ? 'Gegenstand anlegen' : 'Gegenstand bearbeiten'} offen={!!artikel} schliessen={schliessen} breit>
      <form onSubmit={speichern}>
        <div className="formular">
          <Feld label="Bezeichnung" breit><input value={f.name} onChange={set('name')} required /></Feld>
          <Feld label="Kategorie"><input value={f.kategorie} onChange={set('kategorie')} list="inv-kat" required placeholder="z. B. Technik" />
            <datalist id="inv-kat">{kategorien.map(k => <option key={k} value={k} />)}</datalist></Feld>
          <Feld label="Menge"><input inputMode="decimal" value={f.menge} onChange={set('menge')} required /></Feld>
          <Feld label="Einheit"><input value={f.einheit} onChange={set('einheit')} /></Feld>
          <Feld label="Lagerort"><select value={f.lagerort} onChange={set('lagerort')}><option value="">–</option>{stamm.lagerorte.filter(l => l.aktiv).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Feld>
          <Feld label="Zustand"><input value={f.zustand} onChange={set('zustand')} /></Feld>
          <Feld label="Mindestbestand (optional)"><input inputMode="decimal" value={f.mindestbestand} onChange={set('mindestbestand')} /></Feld>
          <Feld label="Angeschafft am"><input type="date" value={f.anschaffung_datum} onChange={set('anschaffung_datum')} /></Feld>
          <Feld label="Anschaffungswert in €"><input inputMode="decimal" value={f.anschaffung_wert} onChange={set('anschaffung_wert')} /></Feld>
          <Feld label="Foto (optional)"><input type="file" accept="image/*" onChange={e => setFoto(e.target.files?.[0] ?? null)} /></Feld>
          <Feld label="Notiz" breit><input value={f.notiz} onChange={set('notiz')} /></Feld>
        </div>
        <div className="zeile rechts" style={{ marginTop: 14 }}>
          {artikel && artikel !== 'neu' && <button type="button" onClick={ausmustern} disabled={laeuft} style={{ marginRight: 'auto' }}>Ausmustern</button>}
          <button type="button" onClick={schliessen}>Abbrechen</button>
          <button className="pri" disabled={laeuft}>Speichern</button>
        </div>
      </form>
    </Dialog>
  );
}

function AusgebenDialog({ artikel, schliessen, gespeichert }: { artikel: Artikel | null; schliessen: () => void; gespeichert: () => void }) {
  const { ausfuehren, laeuft } = useAktion();
  const [an, setAn] = useState('');
  const [menge, setMenge] = useState('1');
  const [notiz, setNotiz] = useState('');
  return (
    <Dialog titel={`${artikel?.name ?? ''} ausgeben`} offen={!!artikel} schliessen={schliessen}>
      <form onSubmit={async e => {
        e.preventDefault();
        if (!artikel) return;
        const ok = await ausfuehren(() => q(sb.from('ausleihen').insert({ inventar_id: artikel.id, an_person: an.trim(), menge: Number(menge.replace(',', '.')) || 1, notiz: notiz.trim() || null })), 'Ausgegeben');
        if (ok) { setAn(''); setMenge('1'); setNotiz(''); gespeichert(); schliessen(); }
      }}>
        <div className="formular">
          <Feld label="An wen?" breit><input value={an} onChange={e => setAn(e.target.value)} required /></Feld>
          <Feld label="Menge"><input inputMode="decimal" value={menge} onChange={e => setMenge(e.target.value)} /></Feld>
          <Feld label="Notiz"><input value={notiz} onChange={e => setNotiz(e.target.value)} placeholder="z. B. für Geburtstag" /></Feld>
        </div>
        <div className="zeile rechts" style={{ marginTop: 14 }}>
          <button type="button" onClick={schliessen}>Abbrechen</button><button className="pri" disabled={laeuft}>Ausgeben</button>
        </div>
      </form>
    </Dialog>
  );
}
