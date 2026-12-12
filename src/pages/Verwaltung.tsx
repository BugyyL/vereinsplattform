import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/kontext';
import { adminNutzer, q, sb } from '../lib/supabase';
import { summe, useLaden } from '../lib/hooks';
import { centAus, centZuText, datum, eur, eurKurz } from '../lib/format';
import { ROLLEN_NAME, type Recht } from '../lib/rechte';
import type { FinanzZeile, Kategorie, Konto, Profil, Rolle, Sicherungslauf, Veranstaltung } from '../lib/types';
import { sicherungsWarnungen } from '../lib/sicherung';
import { Dialog, Feld, Kopf, Laden, Leer, Pill, useAktion } from '../components/ui';

const BEREICHE: { id: string; name: string; recht: Recht }[] = [
  { id: 'nutzer', name: 'Nutzer', recht: 'nutzer' },
  { id: 'vorjahre', name: 'Vorjahre', recht: 'vorjahre' },
  { id: 'veranstaltungen', name: 'Veranstaltungen', recht: 'veranstaltungen' },
  { id: 'konten', name: 'Konten & Kategorien', recht: 'stammdaten' },
  { id: 'lagerorte', name: 'Lagerorte', recht: 'inventar' },
  { id: 'datensicherung', name: 'Datensicherung', recht: 'datensicherung' },
];

export default function Verwaltung() {
  const { darf } = useApp();
  const sichtbar = BEREICHE.filter(b => darf(b.recht));
  const [param] = useSearchParams();
  const [bereich, setBereich] = useState(sichtbar.find(b => b.id === param.get('bereich'))?.id ?? sichtbar[0]?.id);
  return (
    <>
      <Kopf titel="Verwaltung" />
      <div className="segment" role="group" aria-label="Bereich">
        {sichtbar.map(b => <button key={b.id} className="sm" aria-pressed={bereich === b.id} onClick={() => setBereich(b.id)}>{b.name}</button>)}
      </div>
      {bereich === 'nutzer' && <Nutzer />}
      {bereich === 'vorjahre' && <Vorjahre />}
      {bereich === 'veranstaltungen' && <Veranstaltungen />}
      {bereich === 'konten' && <KontenKategorien />}
      {bereich === 'lagerorte' && <Lagerorte />}
      {bereich === 'datensicherung' && <Datensicherung />}
    </>
  );
}

/* ------------------------------------------------------------------ Nutzer */
const passwortVorschlag = () => {
  const z = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(10)), n => z[n % z.length]).join('');
};
const benutzernameAus = (name: string) => name.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 30);

function Nutzer() {
  const { profil, neuLaden } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const { daten, laedt, neu } = useLaden(() => q<Profil[]>(sb.from('profile').select('*').order('aktiv', { ascending: false }).order('anzeigename')));
  const [anlegen, setAnlegen] = useState(false);
  const [reset, setReset] = useState<Profil | null>(null);
  const [ergebnis, setErgebnis] = useState<{ name: string; benutzer: string; pw: string } | null>(null);

  const aktion = async (body: Record<string, unknown>, text: string) => {
    if (await ausfuehren(() => adminNutzer(body), text)) { await neu(); await neuLaden(); }
  };

  return (
    <>
      <div className="kopf"><p className="note">Anmeldung mit Benutzername und Passwort. Neue Nutzer und zurückgesetzte Passwörter müssen beim nächsten Login ein eigenes Passwort wählen.</p>
        <button className="pri" onClick={() => setAnlegen(true)}>Nutzer anlegen</button></div>
      {laedt || !daten ? <Laden /> : (
        <table className="stack">
          <thead><tr><th>Name</th><th>Benutzername</th><th>Rolle</th><th>Status</th><th></th></tr></thead>
          <tbody>{daten.map(p => (
            <tr key={p.id} className={p.aktiv ? '' : 'aus'}>
              <td><b>{p.anzeigename}</b>{p.id === profil?.id && <span className="note"> (du)</span>}</td>
              <td>{p.benutzername}</td>
              <td><select value={p.rolle} disabled={laeuft} style={{ minHeight: 36, padding: '4px 8px' }}
                onChange={e => aktion({ aktion: 'rolle', id: p.id, rolle: e.target.value }, 'Rolle geändert')}>
                {Object.entries(ROLLEN_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
              <td>{!p.aktiv ? <Pill ton="rot">gesperrt</Pill> : p.passwort_aendern ? <Pill ton="gelb">wartet auf ersten Login</Pill> : <Pill ton="gruen">aktiv</Pill>}</td>
              <td><div className="zeile">
                <button className="sm" onClick={() => setReset(p)}>Passwort zurücksetzen</button>
                {p.id !== profil?.id && <button className="sm" disabled={laeuft} onClick={() => aktion({ aktion: 'aktiv', id: p.id, aktiv: !p.aktiv }, p.aktiv ? 'Gesperrt' : 'Entsperrt')}>{p.aktiv ? 'Sperren' : 'Entsperren'}</button>}
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="note" style={{ marginTop: 12 }}>
        <b>Rollen:</b> Admin – alles inkl. Nutzerverwaltung · Kassenwart – Belege prüfen, buchen, festschreiben, Stammdaten ·
        Vorstand – alles sehen, Belege hochladen, Inventar & Dokumente pflegen · Kassenprüfer – alles lesen inkl. Änderungsprotokoll ·
        Helfer – Belege hochladen, Inventar und freigegebene Dokumente ansehen
      </p>

      <NutzerAnlegen offen={anlegen} schliessen={() => setAnlegen(false)} fertig={async (e) => { setErgebnis(e); await neu(); await neuLaden(); }} />

      <Dialog titel="Passwort zurücksetzen" offen={!!reset} schliessen={() => setReset(null)}>
        {reset && <ResetForm p={reset} fertig={(pw) => { setErgebnis({ name: reset.anzeigename, benutzer: reset.benutzername, pw }); setReset(null); neu(); }} />}
      </Dialog>

      <Dialog titel="Zugangsdaten weitergeben" offen={!!ergebnis} schliessen={() => setErgebnis(null)}>
        {ergebnis && <>
          <p>Gib {ergebnis.name} diese Daten persönlich weiter. Beim ersten Login muss ein eigenes Passwort gewählt werden.</p>
          <table><tbody>
            <tr><td>Benutzername</td><td><b>{ergebnis.benutzer}</b></td></tr>
            <tr><td>Startpasswort</td><td><b style={{ fontFamily: 'monospace', fontSize: 17 }}>{ergebnis.pw}</b></td></tr>
            <tr><td>Adresse</td><td style={{ overflowWrap: 'anywhere' }}>{location.origin + location.pathname}</td></tr>
          </tbody></table>
          <div className="zeile rechts" style={{ marginTop: 12 }}>
            <button onClick={() => navigator.clipboard?.writeText(`Vereinsplattform: ${location.origin + location.pathname}\nBenutzername: ${ergebnis.benutzer}\nStartpasswort: ${ergebnis.pw}`)}>Kopieren</button>
            <button className="pri" onClick={() => setErgebnis(null)}>Fertig</button>
          </div>
        </>}
      </Dialog>
    </>
  );
}

function NutzerAnlegen({ offen, schliessen, fertig }: { offen: boolean; schliessen: () => void; fertig: (e: { name: string; benutzer: string; pw: string }) => void }) {
  const { ausfuehren, laeuft } = useAktion();
  const [f, setF] = useState({ anzeigename: '', benutzername: '', rolle: 'helfer' as Rolle, passwort: '' });
  const [selbst, setSelbst] = useState(false);
  useEffect(() => { if (offen) { setF({ anzeigename: '', benutzername: '', rolle: 'helfer', passwort: passwortVorschlag() }); setSelbst(false); } }, [offen]);
  return (
    <Dialog titel="Nutzer anlegen" offen={offen} schliessen={schliessen}>
      <form onSubmit={async e => {
        e.preventDefault();
        const ok = await ausfuehren(() => adminNutzer({ aktion: 'anlegen', ...f }), 'Nutzer angelegt');
        if (ok) { schliessen(); fertig({ name: f.anzeigename, benutzer: f.benutzername, pw: f.passwort }); }
      }}>
        <div className="formular">
          <Feld label="Name" breit><input value={f.anzeigename} required
            onChange={e => setF({ ...f, anzeigename: e.target.value, benutzername: selbst ? f.benutzername : benutzernameAus(e.target.value) })} /></Feld>
          <Feld label="Benutzername (zum Anmelden)"><input value={f.benutzername} required pattern="[a-z0-9._\-]{3,30}" title="3–30 Zeichen: Kleinbuchstaben, Ziffern, Punkt, Bindestrich, Unterstrich"
            onChange={e => { setSelbst(true); setF({ ...f, benutzername: e.target.value.toLowerCase() }); }} /></Feld>
          <Feld label="Rolle"><select value={f.rolle} onChange={e => setF({ ...f, rolle: e.target.value as Rolle })}>
            {Object.entries(ROLLEN_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Feld>
          <Feld label="Startpasswort" breit><input value={f.passwort} minLength={8} required onChange={e => setF({ ...f, passwort: e.target.value })} /></Feld>
        </div>
        <div className="zeile rechts" style={{ marginTop: 14 }}>
          <button type="button" onClick={schliessen}>Abbrechen</button><button className="pri" disabled={laeuft}>Anlegen</button>
        </div>
      </form>
    </Dialog>
  );
}

function ResetForm({ p, fertig }: { p: Profil; fertig: (pw: string) => void }) {
  const { ausfuehren, laeuft } = useAktion();
  const [pw, setPw] = useState(passwortVorschlag);
  return (
    <form onSubmit={async e => { e.preventDefault(); if (await ausfuehren(() => adminNutzer({ aktion: 'passwort_zuruecksetzen', id: p.id, passwort: pw }), 'Passwort zurückgesetzt')) fertig(pw); }}>
      <p className="note">{p.anzeigename} bekommt ein neues Startpasswort und muss beim nächsten Login ein eigenes wählen.</p>
      <Feld label="Neues Startpasswort"><input value={pw} onChange={e => setPw(e.target.value)} minLength={8} required /></Feld>
      <div className="zeile rechts" style={{ marginTop: 12 }}><button className="pri" disabled={laeuft}>Zurücksetzen</button></div>
    </form>
  );
}

/* ------------------------------------------------------------------ Vorjahre */
interface Summe { id: number; jahr: number; veranstaltung_id: number | null; kategorie_id: number; betrag: number }

function Vorjahre() {
  const { stamm, neuLaden } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const jahre = Array.from({ length: stamm.startJahr - 2019 }, (_, i) => stamm.startJahr - 1 - i);
  const [jahr, setJahr] = useState(jahre[0] ?? 2025);
  const [werte, setWerte] = useState<Record<string, string>>({});
  const [neuTyp, setNeuTyp] = useState('');

  const { daten, laedt, neu } = useLaden(async () => {
    const [summen, alle] = await Promise.all([
      q<Summe[]>(sb.from('jahressummen').select('*').eq('jahr', jahr)),
      q<FinanzZeile[]>(sb.from('v_finanzen').select('*').eq('quelle', 'vorjahr')),
    ]);
    return { summen, alle };
  }, [jahr]);

  const allgemein = stamm.veranstaltungen.find(v => v.typ === 'Allgemein' && v.jahr == null);
  const spalten: Veranstaltung[] = useMemo(() => [
    ...stamm.veranstaltungen.filter(v => v.jahr === jahr).sort((a, b) => a.typ.localeCompare(b.typ)),
    ...(allgemein ? [allgemein] : []),
  ], [stamm.veranstaltungen, jahr, allgemein]);
  const kats = stamm.kategorien.filter(k => k.aktiv || daten?.summen.some(s => s.kategorie_id === k.id));
  const key = (v: number | null, k: number) => `${v ?? 'x'}-${k}`;

  useEffect(() => {
    if (!daten) return;
    setWerte(Object.fromEntries(daten.summen.map(s => [key(s.veranstaltung_id, s.kategorie_id), centZuText(s.betrag)])));
  }, [daten]);

  const wert = (v: number | null, k: number) => centAus(werte[key(v, k)] ?? '') ?? 0;
  const spaltenSumme = (v: number | null, art: 'E' | 'A') => kats.filter(k => k.art === art).reduce((s, k) => s + wert(v, k.id), 0);
  const typen = [...new Set(stamm.veranstaltungen.filter(v => v.typ !== 'Allgemein').map(v => v.typ))];

  const speichern = () => ausfuehren(async () => {
    const vorhanden = new Map((daten?.summen ?? []).map(s => [key(s.veranstaltung_id, s.kategorie_id), s]));
    for (const v of spalten) for (const k of kats) {
      const text = werte[key(v.id, k.id)] ?? '';
      const cent = centAus(text);
      if (text.trim() && cent == null) throw new Error(`Ungültiger Betrag bei ${v.name} / ${k.name}`);
      const alt = vorhanden.get(key(v.id, k.id));
      if (!cent && alt) await q(sb.from('jahressummen').delete().eq('id', alt.id));
      else if (cent && alt && alt.betrag !== cent) await q(sb.from('jahressummen').update({ betrag: cent }).eq('id', alt.id));
      else if (cent && !alt) await q(sb.from('jahressummen').insert({ jahr, veranstaltung_id: v.id, kategorie_id: k.id, betrag: cent }));
    }
    await neu();
  }, `Vorjahr ${jahr} gespeichert`);

  const veranstaltungAnlegen = async (e: FormEvent) => {
    e.preventDefault();
    if (await ausfuehren(() => q(sb.from('veranstaltungen').insert({ typ: neuTyp.trim(), jahr })), `${neuTyp} ${jahr} angelegt`)) { setNeuTyp(''); await neuLaden(); }
  };

  // Plausibilität: Summe aller Überschüsse vs. Anfangsbestände
  const kumuliert = daten ? summe(daten.alle).ergebnis : 0;
  const anfang = stamm.konten.reduce((s, k) => s + k.anfangsbestand, 0);

  if (!jahre.length) return <Leer>Das Startjahr ist {stamm.startJahr}; es gibt keine Vorjahre zu erfassen.</Leer>;
  return (
    <>
      <p className="note">Für die Jahre vor {stamm.startJahr} gibt es keine Einzelbuchungen. Trage hier die Jahressummen je Veranstaltung und Kategorie ein,
        z. B. aus den Kassenberichten der Mitgliederversammlungen. Leere Felder zählen als 0.</p>
      <div className="filter" style={{ marginTop: 10 }}>
        <Feld label="Jahr"><select value={jahr} onChange={e => setJahr(Number(e.target.value))}>{jahre.map(j => <option key={j}>{j}</option>)}</select></Feld>
        <form className="zeile" onSubmit={veranstaltungAnlegen} style={{ alignItems: 'end' }}>
          <Feld label={`Veranstaltung ${jahr} hinzufügen`}><input value={neuTyp} onChange={e => setNeuTyp(e.target.value)} list="v-typen" placeholder="z. B. Kirmes" required />
            <datalist id="v-typen">{typen.map(t => <option key={t} value={t} />)}</datalist></Feld>
          <button disabled={laeuft}>Hinzufügen</button>
        </form>
      </div>
      {laedt || !daten ? <Laden /> : (
        <div className="scroll">
          <table className="raster">
            <thead><tr><th>Kategorie</th>{spalten.map(v => <th key={v.id} className="n">{v.name}</th>)}<th className="n">Summe</th></tr></thead>
            <tbody>
              {(['E', 'A'] as const).map(art => [
                <tr key={art}><td colSpan={spalten.length + 2}><b>{art === 'E' ? 'Einnahmen' : 'Ausgaben'}</b></td></tr>,
                ...kats.filter(k => k.art === art).map((k: Kategorie) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    {spalten.map(v => <td key={v.id}><input inputMode="decimal" aria-label={`${k.name} ${v.name}`} value={werte[key(v.id, k.id)] ?? ''}
                      onChange={e => setWerte(w => ({ ...w, [key(v.id, k.id)]: e.target.value }))} /></td>)}
                    <td className="n">{eurKurz(spalten.reduce((s, v) => s + wert(v.id, k.id), 0))}</td>
                  </tr>
                )),
                <tr key={art + 's'}><td><b>Summe {art === 'E' ? 'Einnahmen' : 'Ausgaben'}</b></td>
                  {spalten.map(v => <td key={v.id} className="n"><b>{eurKurz(spaltenSumme(v.id, art))}</b></td>)}
                  <td className="n"><b>{eurKurz(spalten.reduce((s, v) => s + spaltenSumme(v.id, art), 0))}</b></td></tr>,
              ])}
              <tr><td><b>Ergebnis</b></td>
                {spalten.map(v => { const r = spaltenSumme(v.id, 'E') - spaltenSumme(v.id, 'A'); return <td key={v.id} className={`n ${r >= 0 ? 'pos' : 'neg'}`}><b>{eurKurz(r)}</b></td>; })}
                <td className="n"><b>{eurKurz(spalten.reduce((s, v) => s + spaltenSumme(v.id, 'E') - spaltenSumme(v.id, 'A'), 0))}</b></td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="zeile rechts" style={{ marginTop: 14 }}><button className="pri" disabled={laeuft} onClick={speichern}>Jahr {jahr} speichern</button></div>
      <section className="karte" style={{ marginTop: 18 }}>
        <h3>Abgleich mit den Anfangsbeständen</h3>
        <table><tbody>
          <tr><td>Summe aller Überschüsse 2019–{stamm.startJahr - 1} (gespeichert)</td><td className="n">{eur(kumuliert)}</td></tr>
          <tr><td>Anfangsbestände aller Konten am 1.1.{stamm.startJahr}</td><td className="n">{eur(anfang)}</td></tr>
          <tr><td><b>Differenz</b></td><td className={`n ${kumuliert === anfang ? 'pos' : 'neg'}`}><b>{eur(anfang - kumuliert)}</b></td></tr>
        </tbody></table>
        <p className="note">Wenn alle Vorjahre vollständig erfasst sind, sollte die Differenz 0 sein (Startkapital bei Gründung ausgenommen).</p>
      </section>
    </>
  );
}

/* ------------------------------------------------------------------ Veranstaltungen */
function Veranstaltungen() {
  const { stamm, neuLaden } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const [f, setF] = useState({ typ: '', jahr: String(new Date().getFullYear()), von: '', bis: '' });
  const typen = [...new Set(stamm.veranstaltungen.map(v => v.typ))];
  return (
    <>
      <form className="formular karte" style={{ marginBottom: 16 }} onSubmit={async e => {
        e.preventDefault();
        const ok = await ausfuehren(() => q(sb.from('veranstaltungen').insert({ typ: f.typ.trim(), jahr: f.jahr ? Number(f.jahr) : null, von: f.von || null, bis: f.bis || null })), 'Veranstaltung angelegt');
        if (ok) { setF({ ...f, typ: '', von: '', bis: '' }); await neuLaden(); }
      }}>
        <Feld label="Art"><input value={f.typ} onChange={e => setF({ ...f, typ: e.target.value })} list="v-typen2" placeholder="z. B. Kirmes" required />
          <datalist id="v-typen2">{typen.map(t => <option key={t} value={t} />)}</datalist></Feld>
        <Feld label="Jahr (leer = jahresübergreifend)"><input inputMode="numeric" value={f.jahr} onChange={e => setF({ ...f, jahr: e.target.value })} /></Feld>
        <Feld label="Von"><input type="date" value={f.von} onChange={e => setF({ ...f, von: e.target.value })} /></Feld>
        <Feld label="Bis"><input type="date" value={f.bis} onChange={e => setF({ ...f, bis: e.target.value })} /></Feld>
        <button className="pri" disabled={laeuft}>Anlegen</button>
      </form>
      <table className="stack">
        <thead><tr><th>Veranstaltung</th><th>Zeitraum</th><th>Status</th><th></th></tr></thead>
        <tbody>{stamm.veranstaltungen.map(v => (
          <tr key={v.id} className={v.aktiv ? '' : 'aus'}>
            <td><b>{v.name}</b></td><td>{v.von ? `${v.von.split('-').reverse().join('.')} – ${v.bis?.split('-').reverse().join('.') ?? ''}` : ''}</td>
            <td>{v.aktiv ? <Pill ton="gruen">auswählbar</Pill> : <Pill>archiviert</Pill>}</td>
            <td><button className="sm" disabled={laeuft} onClick={async () => { if (await ausfuehren(() => q(sb.from('veranstaltungen').update({ aktiv: !v.aktiv }).eq('id', v.id)))) await neuLaden(); }}>
              {v.aktiv ? 'Archivieren' : 'Wieder aktivieren'}</button></td>
          </tr>
        ))}</tbody>
      </table>
      <p className="note">Archivierte Veranstaltungen bleiben in Auswertungen erhalten, stehen aber bei neuen Buchungen nicht mehr zur Auswahl.</p>
    </>
  );
}

/* ------------------------------------------------------------------ Konten & Kategorien */
function KontenKategorien() {
  const { stamm, neuLaden } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const [konto, setKonto] = useState<Konto | 'neu' | null>(null);
  const [kat, setKat] = useState({ nummer: '', name: '', art: 'A' as 'E' | 'A', sphaere: '' });
  const sichern = async (fn: () => Promise<unknown>, text: string) => { if (await ausfuehren(fn, text)) await neuLaden(); };
  return (
    <div className="grid zwei">
      <section className="karte">
        <div className="kopf"><h3>Kategorien</h3></div>
        <form className="formular" onSubmit={async e => {
          e.preventDefault();
          await sichern(() => q(sb.from('kategorien').insert({ nummer: kat.nummer || null, name: kat.name.trim(), art: kat.art, sphaere: kat.sphaere || null })), 'Kategorie angelegt');
          setKat({ nummer: '', name: '', art: kat.art, sphaere: '' });
        }}>
          <Feld label="Nr."><input value={kat.nummer} onChange={e => setKat({ ...kat, nummer: e.target.value })} placeholder="A55" /></Feld>
          <Feld label="Name"><input value={kat.name} onChange={e => setKat({ ...kat, name: e.target.value })} required /></Feld>
          <Feld label="Art"><select value={kat.art} onChange={e => setKat({ ...kat, art: e.target.value as 'E' | 'A' })}><option value="E">Einnahme</option><option value="A">Ausgabe</option></select></Feld>
          <button disabled={laeuft}>Hinzufügen</button>
        </form>
        <table className="stack" style={{ marginTop: 12 }}>
          <thead><tr><th>Nr.</th><th>Name</th><th>Art</th><th>Sphäre</th><th></th></tr></thead>
          <tbody>{stamm.kategorien.map(k => (
            <tr key={k.id} className={k.aktiv ? '' : 'aus'}>
              <td>{k.nummer}</td><td>{k.name}</td><td>{k.art === 'E' ? 'Einnahme' : 'Ausgabe'}</td>
              <td><select value={k.sphaere ?? ''} style={{ minHeight: 36, padding: '4px 8px' }} onChange={e => sichern(() => q(sb.from('kategorien').update({ sphaere: e.target.value || null }).eq('id', k.id)), 'Sphäre gesetzt')}>
                <option value="">–</option><option value="ideell">Ideell</option><option value="vermoegensverwaltung">Vermögensverw.</option>
                <option value="zweckbetrieb">Zweckbetrieb</option><option value="wirtschaftlich">Wirtsch. GB</option></select></td>
              <td><button className="sm" onClick={() => sichern(() => q(sb.from('kategorien').update({ aktiv: !k.aktiv }).eq('id', k.id)), k.aktiv ? 'Deaktiviert' : 'Aktiviert')}>{k.aktiv ? 'Deaktivieren' : 'Aktivieren'}</button></td>
            </tr>
          ))}</tbody>
        </table>
        <p className="note">Die Sphäre ist nur bei gemeinnützigen Vereinen nötig. Wenn sie gesetzt ist, zeigen die Auswertungen eine Aufteilung nach Sphären.</p>
      </section>
      <section className="karte" style={{ alignSelf: 'start' }}>
        <div className="kopf"><h3>Konten</h3><button className="sm" onClick={() => setKonto('neu')}>Konto anlegen</button></div>
        <table>
          <thead><tr><th>Konto</th><th className="n">Anfangsbestand 1.1.{stamm.startJahr}</th><th></th></tr></thead>
          <tbody>{stamm.konten.map(k => (
            <tr key={k.id} className={k.aktiv ? '' : 'aus'}><td><b>{k.name}</b><div className="note">{{ bank: 'Bank', kasse: 'Barkasse', paypal: 'PayPal', sonstiges: 'Sonstiges' }[k.typ]}</div></td>
              <td className="n">{eur(k.anfangsbestand)}</td><td><button className="sm" onClick={() => setKonto(k)}>Bearbeiten</button></td></tr>
          ))}</tbody>
        </table>
        <p className="note">Anfangsbestand = Kontostand am 1.1.{stamm.startJahr} laut Kontoauszug bzw. Kassenzählung.</p>
      </section>
      <KontoDialog konto={konto} schliessen={() => setKonto(null)} />
    </div>
  );
}

function KontoDialog({ konto, schliessen }: { konto: Konto | 'neu' | null; schliessen: () => void }) {
  const { neuLaden } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const [f, setF] = useState({ name: '', typ: 'bank', anfangsbestand: '', aktiv: true });
  useEffect(() => {
    if (konto) setF(konto === 'neu' ? { name: '', typ: 'bank', anfangsbestand: '0,00', aktiv: true }
      : { name: konto.name, typ: konto.typ, anfangsbestand: centZuText(konto.anfangsbestand), aktiv: konto.aktiv });
  }, [konto]);
  return (
    <Dialog titel={konto === 'neu' ? 'Konto anlegen' : 'Konto bearbeiten'} offen={!!konto} schliessen={schliessen}>
      <form onSubmit={async e => {
        e.preventDefault();
        const werte = { name: f.name.trim(), typ: f.typ, anfangsbestand: centAus(f.anfangsbestand.replace('-', '')) ?? 0, aktiv: f.aktiv };
        const ok = await ausfuehren(() => konto === 'neu' ? q(sb.from('konten').insert(werte)) : q(sb.from('konten').update(werte).eq('id', (konto as Konto).id)), 'Gespeichert');
        if (ok) { await neuLaden(); schliessen(); }
      }}>
        <div className="formular">
          <Feld label="Name" breit><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required /></Feld>
          <Feld label="Typ"><select value={f.typ} onChange={e => setF({ ...f, typ: e.target.value })}>
            <option value="bank">Bank</option><option value="kasse">Barkasse</option><option value="paypal">PayPal</option><option value="sonstiges">Sonstiges</option></select></Feld>
          <Feld label="Anfangsbestand in €"><input inputMode="decimal" value={f.anfangsbestand} onChange={e => setF({ ...f, anfangsbestand: e.target.value })} /></Feld>
          <label className="zeile" style={{ fontSize: 14 }}><input type="checkbox" checked={f.aktiv} onChange={e => setF({ ...f, aktiv: e.target.checked })} /> Konto aktiv</label>
        </div>
        <p className="note">Änderungen am Anfangsbestand werden im Änderungsprotokoll festgehalten.</p>
        <div className="zeile rechts" style={{ marginTop: 12 }}><button type="button" onClick={schliessen}>Abbrechen</button><button className="pri" disabled={laeuft}>Speichern</button></div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ Lagerorte */
function Lagerorte() {
  const { stamm, neuLaden } = useApp();
  const { ausfuehren, laeuft } = useAktion();
  const [name, setName] = useState('');
  return (
    <>
      <form className="zeile" style={{ alignItems: 'end', marginBottom: 14 }} onSubmit={async e => {
        e.preventDefault();
        if (await ausfuehren(() => q(sb.from('lagerorte').insert({ name: name.trim() })), 'Lagerort angelegt')) { setName(''); await neuLaden(); }
      }}>
        <Feld label="Neuer Lagerort"><input value={name} onChange={e => setName(e.target.value)} required placeholder="z. B. Scheune" /></Feld>
        <button className="pri" disabled={laeuft}>Anlegen</button>
      </form>
      <table><tbody>{stamm.lagerorte.map(l => (
        <tr key={l.id} className={l.aktiv ? '' : 'aus'}><td>{l.name}</td>
          <td className="n"><button className="sm" onClick={async () => { if (await ausfuehren(() => q(sb.from('lagerorte').update({ aktiv: !l.aktiv }).eq('id', l.id)))) await neuLaden(); }}>{l.aktiv ? 'Deaktivieren' : 'Aktivieren'}</button></td></tr>
      ))}</tbody></table>
    </>
  );
}

/* ------------------------------------------------------------------ Datensicherung */
const ART_NAME: Record<Sicherungslauf['art'], string> = {
  sicherung: 'Sicherung', wiederherstellungstest: 'Wiederherstellungstest', jahresarchiv: 'Jahresarchiv',
};

function Datensicherung() {
  const [art, setArt] = useState<'' | Sicherungslauf['art']>('');
  const { daten, laedt } = useLaden(async () => {
    let a = sb.from('sicherungslaeufe').select('*');
    if (art) a = a.eq('art', art);
    const [liste, status] = await Promise.all([
      q<Sicherungslauf[]>(a.order('zeitpunkt', { ascending: false }).limit(200)),
      q<Sicherungslauf[]>(sb.from('sicherungslaeufe').select('*').order('zeitpunkt', { ascending: false }).limit(1000)),
    ]);
    return { liste, status };
  }, [art]);
  if (laedt || !daten) return <Laden />;
  const warnungen = sicherungsWarnungen(daten.status);
  const zeit = (iso: string) => `${datum(iso)} ${new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
  return (
    <>
      <section className="karte" style={{ marginBottom: 14 }}>
        <h3>Status</h3>
        {warnungen.length
          ? <ul className="todo">{warnungen.map((w, i) => <li key={i}>{w}</li>)}</ul>
          : <p>Alles in Ordnung: aktuelle Sicherung, bestandener Wiederherstellungstest, Jahresarchiv vorhanden.</p>}
        <p className="note">Nächtliche Sicherung ca. 02:17 Uhr, Wiederherstellungstest am 2. Januar, April, Juli und Oktober, Jahresarchiv am 15. Januar.
          Die Einträge kommen aus dem privaten Repository <code>vereinsplattform-sicherung</code> und lassen sich nicht ändern oder löschen.</p>
      </section>
      <div className="segment" role="group" aria-label="Art">
        {(['', 'sicherung', 'wiederherstellungstest', 'jahresarchiv'] as const).map(a =>
          <button key={a} className="sm" aria-pressed={art === a} onClick={() => setArt(a)}>{a ? ART_NAME[a] : 'Alle'}</button>)}
      </div>
      {daten.liste.length ? (
        <table className="stack">
          <thead><tr><th>Zeitpunkt</th><th>Art</th><th>Ergebnis</th><th>Meldung</th><th></th></tr></thead>
          <tbody>{daten.liste.map(l => (
            <tr key={l.id}>
              <td data-l="Zeitpunkt">{zeit(l.zeitpunkt)}</td>
              <td data-l="Art">{ART_NAME[l.art]}{l.art === 'jahresarchiv' && l.details?.jahr ? ` ${l.details.jahr}` : ''}</td>
              <td data-l="Ergebnis">{l.erfolgreich ? <Pill ton="gruen">erfolgreich</Pill> : <Pill ton="rot">fehlgeschlagen</Pill>}</td>
              <td data-l="Meldung">{l.meldung}</td>
              <td className="n">{l.lauf_url && <a href={l.lauf_url} target="_blank" rel="noreferrer">Lauf öffnen</a>}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <Leer>Noch keine Einträge. Nach dem ersten Lauf im Sicherungs-Repository erscheinen sie hier.</Leer>}
    </>
  );
}
