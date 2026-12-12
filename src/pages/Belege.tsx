import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useApp } from '../lib/kontext';
import { dateiEndung, dateiOeffnen, q, sb, sha256 } from '../lib/supabase';
import { FUER_BELEGE, mb, verkleinern } from '../lib/bild';
import { useLaden } from '../lib/hooks';
import { centAus, datum, eur, heute } from '../lib/format';
import type { Beleg, BelegStatus } from '../lib/types';
import { Dialog, Feld, Kopf, Laden, Leer, Pill, useAktion, useToast } from '../components/ui';
import BuchungDialog from '../components/BuchungDialog';

const STATUS: Record<BelegStatus, { name: string; ton: 'gelb' | 'blau' | 'gruen' | 'rot' }> = {
  hochgeladen: { name: 'Hochgeladen', ton: 'gelb' },
  geprueft: { name: 'Geprüft', ton: 'blau' },
  gebucht: { name: 'Gebucht', ton: 'gruen' },
  abgelehnt: { name: 'Abgelehnt', ton: 'rot' },
};

export default function Belege() {
  const { darf, person, profil } = useApp();
  const toast = useToast();
  const { ausfuehren, laeuft } = useAktion();
  const [filter, setFilter] = useState<'alle' | BelegStatus>(darf('belegPruefen') ? 'hochgeladen' : 'alle');
  const [jahr, setJahr] = useState(heute().slice(0, 4));
  const [suche, setSuche] = useState('');
  const [buchen, setBuchen] = useState<Beleg | null>(null);
  const [ablehnen, setAblehnen] = useState<Beleg | null>(null);
  const [grund, setGrund] = useState('');

  const { daten, laedt, neu } = useLaden(() => q<Beleg[]>(
    sb.from('belege').select('*').gte('datum', `${jahr}-01-01`).lte('datum', `${jahr}-12-31`).order('datum', { ascending: false }),
  ), [jahr]);

  const liste = useMemo(() => (daten ?? []).filter(b =>
    (filter === 'alle' || b.status === filter) &&
    `${b.partner} ${b.zweck ?? ''} ${b.belegnr ?? ''}`.toLowerCase().includes(suche.toLowerCase())), [daten, filter, suche]);

  const status = (b: Beleg, s: BelegStatus, extra: Record<string, unknown> = {}) =>
    ausfuehren(async () => { await q(sb.from('belege').update({ status: s, ...extra }).eq('id', b.id)); await neu(); },
      s === 'geprueft' ? 'Beleg geprüft' : s === 'abgelehnt' ? 'Beleg abgelehnt' : 'Status zurückgesetzt');

  const jahre = Array.from({ length: Number(heute().slice(0, 4)) - 2018 }, (_, i) => String(Number(heute().slice(0, 4)) - i));

  return (
    <>
      <Kopf titel="Belege" untertitel="Ablauf: Hochgeladen → Geprüft → Gebucht" />
      {darf('belegHochladen') && <Hochladen fertig={() => { neu(); setFilter('alle'); }} />}

      <div className="filter">
        <Feld label="Jahr"><select value={jahr} onChange={e => setJahr(e.target.value)}>{jahre.map(j => <option key={j}>{j}</option>)}</select></Feld>
        <Feld label="Suchen"><input value={suche} onChange={e => setSuche(e.target.value)} placeholder="Lieferant, Zweck, Nummer" /></Feld>
      </div>
      <div className="segment" role="group" aria-label="Status filtern">
        {(['alle', 'hochgeladen', 'geprueft', 'gebucht', 'abgelehnt'] as const).map(s => (
          <button key={s} className="sm" aria-pressed={filter === s} onClick={() => setFilter(s)}>
            {s === 'alle' ? 'Alle' : STATUS[s].name} {s !== 'alle' && `(${(daten ?? []).filter(b => b.status === s).length})`}
          </button>
        ))}
      </div>

      {laedt ? <Laden /> : !liste.length ? <Leer>Keine Belege für diese Auswahl.</Leer> : (
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Datum</th><th>Lieferant / Zweck</th><th className="n">Betrag</th><th>Status</th><th>Nr.</th><th>Datei</th><th></th></tr></thead>
            <tbody>
              {liste.map(b => (
                <tr key={b.id}>
                  <td>{datum(b.datum)}</td>
                  <td><b>{b.partner}</b>{b.zweck && <> – {b.zweck}</>}{b.eigenbeleg && <> <Pill>Eigenbeleg</Pill></>}
                    {b.ablehnungsgrund && b.status === 'abgelehnt' && <div className="note">Grund: {b.ablehnungsgrund}</div>}
                    <div className="note">von {person(b.hochgeladen_von)}</div></td>
                  <td className="n">{eur(b.betrag)}</td>
                  <td><Pill ton={STATUS[b.status].ton}>{STATUS[b.status].name}</Pill></td>
                  <td>{b.belegnr}</td>
                  <td>{b.datei_pfad && <button className="sm" onClick={() => dateiOeffnen('belege', b.datei_pfad!).catch(() => toast('Datei konnte nicht geöffnet werden', true))}>Ansehen</button>}</td>
                  <td>
                    <div className="zeile">
                      {darf('belegPruefen') && b.status === 'hochgeladen' && <>
                        <button className="sm" disabled={laeuft} onClick={() => status(b, 'geprueft')}>Prüfen</button>
                        <button className="sm" disabled={laeuft} onClick={() => { setGrund(''); setAblehnen(b); }}>Ablehnen</button>
                      </>}
                      {darf('buchen') && b.status === 'geprueft' && <button className="sm pri" onClick={() => setBuchen(b)}>Buchen</button>}
                      {darf('belegPruefen') && (b.status === 'geprueft' || b.status === 'abgelehnt') &&
                        <button className="sm" disabled={laeuft} onClick={() => status(b, 'hochgeladen', { ablehnungsgrund: null })}>Zurücksetzen</button>}
                      {b.status === 'hochgeladen' && (b.hochgeladen_von === profil?.id || darf('nutzer')) &&
                        <button className="sm" disabled={laeuft} onClick={() => ausfuehren(async () => { await q(sb.from('belege').delete().eq('id', b.id)); await neu(); }, 'Beleg entfernt')}>Entfernen</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <BuchungDialog offen={!!buchen} beleg={buchen} schliessen={() => setBuchen(null)} gespeichert={neu} />
      <Dialog titel="Beleg ablehnen" offen={!!ablehnen} schliessen={() => setAblehnen(null)}>
        <form onSubmit={async e => { e.preventDefault(); if (ablehnen && await status(ablehnen, 'abgelehnt', { ablehnungsgrund: grund })) setAblehnen(null); }}>
          <p className="note">{ablehnen?.partner} · {ablehnen && eur(ablehnen.betrag)}</p>
          <Feld label="Grund (sieht die Person, die den Beleg hochgeladen hat)"><input value={grund} onChange={e => setGrund(e.target.value)} required /></Feld>
          <div className="zeile rechts" style={{ marginTop: 12 }}>
            <button type="button" onClick={() => setAblehnen(null)}>Abbrechen</button><button className="pri" disabled={laeuft}>Ablehnen</button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function Hochladen({ fertig }: { fertig: () => void }) {
  const { stamm } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const toast = useToast();
  const dateiRef = useRef<HTMLInputElement>(null);
  const [datei, setDatei] = useState<File | null>(null);
  const [vorschau, setVorschau] = useState<string | null>(null);
  const [f, setF] = useState({ datum: heute(), betrag: '', partner: '', zweck: '', veranstaltung: '', eigenbeleg: false });
  const [fehler, setFehler] = useState('');

  const waehlen = (file: File | null) => {
    setDatei(file);
    if (vorschau) URL.revokeObjectURL(vorschau);
    setVorschau(file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
  };

  const senden = async (e: FormEvent) => {
    e.preventDefault();
    setFehler('');
    const betrag = centAus(f.betrag);
    if (!betrag) return setFehler('Bitte einen Betrag größer 0 eingeben');
    if (!datei && !f.eigenbeleg) return setFehler('Bitte ein Foto oder PDF wählen oder „Eigenbeleg“ ankreuzen');
    let meldung = 'Beleg hochgeladen';
    const ok = await ausfuehren(async () => {
      let pfad: string | null = null, hash: string | null = null;
      if (datei) {
        // Fotos werden auf gut lesbare Größe verkleinert; Fingerabdruck und Ablage gelten für die gespeicherte Datei
        const ablage = await verkleinern(datei, FUER_BELEGE);
        if (ablage.size > 20 * 1024 * 1024) throw new Error('Die Datei ist größer als 20 MB');
        if (ablage !== datei) meldung = `Beleg hochgeladen (Foto verkleinert: ${mb(datei.size)} → ${mb(ablage.size)})`;
        pfad = `${f.datum.slice(0, 4)}/${crypto.randomUUID()}.${dateiEndung(ablage.name)}`;
        hash = await sha256(ablage);
        await q(sb.storage.from('belege').upload(pfad, ablage, { contentType: ablage.type || undefined }));
      }
      await q(sb.from('belege').insert({
        datum: f.datum, betrag, partner: f.partner.trim(), zweck: f.zweck.trim() || null,
        veranstaltung_id: f.veranstaltung ? Number(f.veranstaltung) : null,
        eigenbeleg: f.eigenbeleg, datei_pfad: pfad, datei_name: datei?.name ?? null, datei_hash: hash,
      }));
    });
    if (ok) {
      toast(meldung);
      setF({ datum: heute(), betrag: '', partner: '', zweck: '', veranstaltung: f.veranstaltung, eigenbeleg: false });
      waehlen(null);
      if (dateiRef.current) dateiRef.current.value = '';
      fertig();
    }
  };

  return (
    <section className="karte" style={{ marginBottom: 18 }}>
      <h3>Beleg hochladen</h3>
      <form onSubmit={senden} className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))' }}>
        <div className="drop">
          <label className="feld"><span style={{ color: 'var(--ink)', fontSize: 15 }}><b>Foto oder PDF wählen</b><br />Am Handy kannst du direkt fotografieren. Fotos werden automatisch auf gut lesbare Größe verkleinert.</span>
            <input ref={dateiRef} type="file" accept="image/*,application/pdf" onChange={e => waehlen(e.target.files?.[0] ?? null)} style={{ marginTop: 8 }} />
          </label>
          {vorschau && <img src={vorschau} alt="Vorschau des Belegs" />}
          {datei && !vorschau && <p className="note">{datei.name}</p>}
        </div>
        <div className="formular">
          <Feld label="Belegdatum"><input type="date" value={f.datum} onChange={e => setF({ ...f, datum: e.target.value })} required /></Feld>
          <Feld label="Betrag in €"><input inputMode="decimal" value={f.betrag} onChange={e => setF({ ...f, betrag: e.target.value })} placeholder="z. B. 24,90" required /></Feld>
          <Feld label="Lieferant / Zahler" breit><input value={f.partner} onChange={e => setF({ ...f, partner: e.target.value })} placeholder="z. B. Baumarkt Erfurt" required /></Feld>
          <Feld label="Wofür?" breit><input value={f.zweck} onChange={e => setF({ ...f, zweck: e.target.value })} placeholder="z. B. Kabelbinder für den Aufbau" /></Feld>
          <Feld label="Veranstaltung">
            <select value={f.veranstaltung} onChange={e => setF({ ...f, veranstaltung: e.target.value })}>
              <option value="">Weiß nicht / keine</option>
              {stamm.veranstaltungen.filter(v => v.aktiv).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </Feld>
          <label className="zeile" style={{ fontSize: 14 }}><input type="checkbox" checked={f.eigenbeleg} onChange={e => setF({ ...f, eigenbeleg: e.target.checked })} /> Eigenbeleg (kein Originalbeleg vorhanden)</label>
          {fehler && <p className="fehlertext feld breit" role="alert">{fehler}</p>}
          <button className="pri" disabled={laeuft}>{laeuft ? 'Lädt hoch …' : 'Hochladen'}</button>
        </div>
      </form>
    </section>
  );
}
