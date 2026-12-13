// Prüft Login per Benutzername, Rollenrechte, Festschreibung, Storno, Belegnummern, Datensicherung.
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
const DB = process.env.SB_DB ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
// SQL als Datenbank-Besitzer (für die Rolle "sicherung", die nur direkt per Postgres arbeitet)
const psql = (url, befehl) => execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-Atqc', befehl], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sql = (befehl) => psql(DB, befehl);
// Rolle "sicherung" wie in der Anleitung aktivieren und direkt als sie anmelden
sql(`alter role sicherung with login password 'sicherung-test'`);
const DB_SICHERUNG = DB.replace(/\/\/[^@]+@/, '//sicherung:sicherung-test@');
const alsSicherung = (befehl) => psql(DB_SICHERUNG, befehl);
const sqlFehler = (befehl, teil, f = sql) => { try { f(befehl); } catch (e) { if (teil && !String(e.stderr).includes(teil)) throw new Error('falscher Fehler: ' + e.stderr); return; } throw new Error('kein Fehler'); };
const URL = process.env.SB_URL ?? 'http://127.0.0.1:54321';
const ANON = process.env.SB_ANON, SERVICE = process.env.SB_SERVICE;
const DOMAIN = 'nutzer.vereinsplattform.invalid';
const svc = createClient(URL, SERVICE, { auth: { persistSession: false } });
let ok = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); ok++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '→', e.message); } };
const expectErr = async (p, part) => { const { error } = await p; if (!error) throw new Error('kein Fehler'); if (part && !error.message.includes(part)) throw new Error('falscher Fehler: ' + error.message); };
const expectOk = async (p) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const login = async (u, pw) => { const c = createClient(URL, ANON, { auth: { persistSession: false } }); const { error } = await c.auth.signInWithPassword({ email: `${u}@${DOMAIN}`, password: pw }); if (error) throw new Error(`Login ${u}: ${error.message}`); return c; };

// Ersten Admin direkt anlegen (wie in der Anleitung über das Dashboard)
await svc.auth.admin.createUser({ email: `fabrice@${DOMAIN}`, password: 'Start1234', email_confirm: true, user_metadata: { anzeigename: 'Fabrice', rolle: 'admin' } });
const admin = await login('fabrice', 'Start1234');
const fn = async (c, body) => { const { data, error } = await c.functions.invoke('admin-nutzer', { body }); if (error) { const txt = await error.context?.json?.().catch(() => null); throw new Error(txt?.fehler ?? error.message); } return data; };

console.log('Benutzerverwaltung');
await t('Admin legt Nutzer aller Rollen an', async () => {
  for (const [u, r] of [['kasse', 'kassenwart'], ['vorstand1', 'vorstand'], ['pruefer', 'kassenpruefer'], ['helfer1', 'helfer']])
    await fn(admin, { aktion: 'anlegen', benutzername: u, anzeigename: u, rolle: r, passwort: 'Start1234' });
});
await t('Doppelter Benutzername wird abgelehnt', async () => { try { await fn(admin, { aktion: 'anlegen', benutzername: 'kasse', anzeigename: 'x', rolle: 'helfer', passwort: 'Start1234' }); throw new Error('angelegt'); } catch (e) { if (!e.message.includes('gibt es schon')) throw e; } });
const kasse = await login('kasse', 'Start1234'), vorstand = await login('vorstand1', 'Start1234'), pruefer = await login('pruefer', 'Start1234'), helfer = await login('helfer1', 'Start1234');
await t('Nicht-Admin darf keine Nutzer anlegen', async () => { try { await fn(kasse, { aktion: 'anlegen', benutzername: 'xx1', anzeigename: 'x', rolle: 'admin', passwort: 'Start1234' }); throw new Error('angelegt'); } catch (e) { if (!e.message.includes('Nur Admins')) throw e; } });
await t('Neuer Nutzer muss Passwort ändern', async () => { const p = await expectOk(helfer.from('profile').select('passwort_aendern').eq('benutzername', 'helfer1').single()); if (!p.passwort_aendern) throw new Error('Flag fehlt'); });
await t('Passwort ändern setzt Flag zurück', async () => {
  await expectOk(helfer.auth.updateUser({ password: 'Neu12345' })); await expectOk(helfer.rpc('passwort_geaendert'));
  const p = await expectOk(helfer.from('profile').select('passwort_aendern').eq('benutzername', 'helfer1').single()); if (p.passwort_aendern) throw new Error('Flag noch gesetzt');
  await login('helfer1', 'Neu12345');
});
await t('Helfer kann sich nicht selbst zum Admin machen', async () => {
  const me = (await helfer.auth.getUser()).data.user.id;
  await expectErr(helfer.from('profile').update({ rolle: 'admin' }).eq('id', me), 'Nur Admins');
});
await t('Letzter Admin kann sich nicht herabstufen', async () => { const me = (await admin.auth.getUser()).data.user.id; try { await fn(admin, { aktion: 'rolle', id: me, rolle: 'helfer' }); throw new Error('ging'); } catch (e) { if (!e.message.includes('mindestens ein')) throw e; } });
await t('Gesperrter Nutzer kann sich nicht anmelden', async () => {
  const id = (await expectOk(admin.from('profile').select('id').eq('benutzername', 'pruefer').single())).id;
  await fn(admin, { aktion: 'aktiv', id, aktiv: false });
  try { await login('pruefer', 'Start1234'); throw new Error('Login ging'); } catch (e) { if (e.message === 'Login ging') throw e; }
  await fn(admin, { aktion: 'aktiv', id, aktiv: true });
});
const pruefer2 = await login('pruefer', 'Start1234');

console.log('Belege & Buchungen');
const konten = await expectOk(kasse.from('konten').select('*'));
const giro = konten.find(k => k.typ === 'bank').id, bar = konten.find(k => k.typ === 'kasse').id;
const kat = await expectOk(kasse.from('kategorien').select('*'));
const kA = kat.find(k => k.name === 'Getränkeeinkauf').id, kE = kat.find(k => k.name === 'Getränkeverkauf').id;
await expectOk(svc.from('konten').update({ anfangsbestand: 100000 }).eq('id', giro));
let belegId;
await t('Helfer lädt Beleg hoch', async () => { belegId = (await expectOk(helfer.from('belege').insert({ datum: '2026-11-10', betrag: 2490, partner: 'Baumarkt' }).select().single())).id; });
await t('Helfer kann Beleg nicht prüfen', async () => { const r = await helfer.from('belege').update({ status: 'geprueft' }).eq('id', belegId).select(); if (r.data?.length) throw new Error('geprüft'); });
await t('Helfer sieht keine Buchungen', async () => { const r = await expectOk(helfer.from('buchungen').select('*')); if (r.length) throw new Error('sieht Buchungen'); });
await t('Kassenwart prüft Beleg', async () => { await expectOk(kasse.from('belege').update({ status: 'geprueft' }).eq('id', belegId)); });
await t('Beleg kann nicht direkt auf gebucht gesetzt werden', async () => expectErr(kasse.from('belege').update({ status: 'gebucht' }).eq('id', belegId), 'durch eine Buchung'));
let b1;
await t('Kassenwart bucht Beleg → Belegnummer 2026-001', async () => {
  b1 = await expectOk(kasse.from('buchungen').insert({ datum: '2026-11-10', betrag: 2490, art: 'A', konto_id: giro, kategorie_id: kA, beleg_id: belegId, text: 'Kabelbinder' }).select().single());
  const b = await expectOk(kasse.from('belege').select('status,belegnr').eq('id', belegId).single());
  if (b.status !== 'gebucht' || b.belegnr !== '2026-001') throw new Error(JSON.stringify(b));
});
await t('Gebuchter Beleg ist unveränderbar', async () => expectErr(kasse.from('belege').update({ partner: 'X' }).eq('id', belegId), 'unveränderbar'));
await t('Vorstand darf nicht buchen', async () => expectErr(vorstand.from('buchungen').insert({ datum: '2026-11-11', betrag: 100, art: 'E', konto_id: giro, kategorie_id: kE, text: 'x' })));
await t('Kategorie muss zur Art passen', async () => expectErr(kasse.from('buchungen').insert({ datum: '2026-11-11', betrag: 100, art: 'E', konto_id: giro, kategorie_id: kA, text: 'x' }), 'passt nicht'));
await t('Buchung vor Startjahr verboten', async () => expectErr(kasse.from('buchungen').insert({ datum: '2025-12-31', betrag: 100, art: 'E', konto_id: giro, kategorie_id: kE, text: 'x' }), 'Startjahr'));
await t('Buchung kann nicht geändert werden', async () => { const r = await kasse.from('buchungen').update({ betrag: 1 }).eq('id', b1.id).select(); if (!r.error && r.data?.length) throw new Error('geändert'); });
await t('Buchung kann nicht gelöscht werden', async () => { await kasse.from('buchungen').delete().eq('id', b1.id); const r = await expectOk(kasse.from('buchungen').select('id').eq('id', b1.id)); if (!r.length) throw new Error('gelöscht'); });
await t('Barkasse darf nicht ins Minus', async () => expectErr(kasse.from('buchungen').insert({ datum: '2026-11-11', betrag: 500, art: 'A', konto_id: bar, kategorie_id: kA, text: 'x' }), 'Minus'));
await t('Umbuchung Giro → Barkasse', async () => { await expectOk(kasse.from('buchungen').insert({ datum: '2026-11-11', betrag: 20000, art: 'U', konto_id: giro, gegenkonto_id: bar, text: 'Wechselgeld' })); });
await t('Kontostände stimmen', async () => {
  const s = await expectOk(kasse.from('v_kontostaende').select('*'));
  const g = s.find(x => x.konto_id === giro).stand, k = s.find(x => x.konto_id === bar).stand;
  if (g !== 100000 - 2490 - 20000 || k !== 20000) throw new Error(`giro ${g} bar ${k}`);
});
await t('Storno legt Gegenbuchung an und neutralisiert', async () => {
  await expectOk(kasse.from('buchungen').insert({ storno_von: b1.id, datum: '2026-11-12', betrag: 1, art: 'E', konto_id: giro, kategorie_id: kE, text: 'egal' }));
  const o = await expectOk(kasse.from('buchungen').select('storniert').eq('id', b1.id).single()); if (!o.storniert) throw new Error('nicht storniert');
  const s = await expectOk(kasse.from('v_kontostaende').select('*').eq('konto_id', giro).single()); if (s.stand !== 80000) throw new Error('Stand ' + s.stand);
  const f = await expectOk(kasse.from('v_finanzen').select('betrag').eq('jahr', 2026)); if (f.reduce((a, x) => a + x.betrag, 0) !== 0) throw new Error('EÜR nicht neutral');
});
await t('Doppeltes Storno verboten', async () => expectErr(kasse.from('buchungen').insert({ storno_von: b1.id, datum: '2026-11-12', betrag: 1, art: 'A', konto_id: giro, kategorie_id: kA, text: 'x' }), 'bereits storniert'));
await t('Festschreibung nur für abgeschlossene Monate', async () => expectErr(kasse.from('festschreibungen').insert({ bis: new Date().toISOString().slice(0, 10) }), 'abgeschlossene'));
await t('Festschreiben bis Oktober, danach Buchung im Oktober verboten', async () => {
  await expectOk(kasse.from('festschreibungen').insert({ bis: '2026-10-31' }));
  await expectErr(kasse.from('buchungen').insert({ datum: '2026-10-15', betrag: 100, art: 'E', konto_id: giro, kategorie_id: kE, text: 'x' }), 'festgeschrieben');
});
await t('Kassenprüfer sieht Buchungen und Protokoll, bucht nicht', async () => {
  const b = await expectOk(pruefer2.from('buchungen').select('id')); if (!b.length) throw new Error('keine Buchungen');
  const p = await expectOk(pruefer2.from('protokoll').select('id').limit(1)); if (!p.length) throw new Error('kein Protokoll');
  await expectErr(pruefer2.from('buchungen').insert({ datum: '2026-11-20', betrag: 100, art: 'E', konto_id: giro, kategorie_id: kE, text: 'x' }));
});
await t('Vorstand sieht kein Protokoll', async () => { const p = await expectOk(vorstand.from('protokoll').select('id').limit(1)); if (p.length) throw new Error('sieht Protokoll'); });

console.log('Vorjahre');
const kirmes = (await expectOk(kasse.from('veranstaltungen').insert({ typ: 'Kirmes', jahr: 2023 }).select().single())).id;
await t('Jahressumme 2023 erfassen', async () => { await expectOk(kasse.from('jahressummen').insert({ jahr: 2023, veranstaltung_id: kirmes, kategorie_id: kE, betrag: 778100 })); });
await t('Jahressumme für 2026 verboten', async () => expectErr(kasse.from('jahressummen').insert({ jahr: 2026, kategorie_id: kE, betrag: 1 }), 'Startjahr'));
await t('Doppelte Jahressumme verboten', async () => expectErr(kasse.from('jahressummen').insert({ jahr: 2023, veranstaltung_id: kirmes, kategorie_id: kE, betrag: 1 })));
await t('v_finanzen enthält Vorjahr', async () => { const f = await expectOk(kasse.from('v_finanzen').select('*').eq('jahr', 2023)); if (f[0]?.betrag !== 778100) throw new Error(JSON.stringify(f)); });

console.log('Inventar & Dokumente & Speicher');
await t('Vorstand legt Inventar an, Helfer nicht', async () => {
  await expectOk(vorstand.from('inventar').insert({ name: 'Pavillon', kategorie: 'Zelt', menge: 2 }));
  await expectErr(helfer.from('inventar').insert({ name: 'X', kategorie: 'Y' }));
});
await t('Helfer sieht Vorstandsdokument nicht', async () => {
  await expectOk(vorstand.from('dokumente').insert({ titel: 'Vertrag', kategorie: 'Vertrag', sichtbarkeit: 'vorstand' }));
  await expectOk(vorstand.from('dokumente').insert({ titel: 'Satzung', kategorie: 'Satzung', sichtbarkeit: 'alle' }));
  const d = await expectOk(helfer.from('dokumente').select('titel')); if (d.length !== 1 || d[0].titel !== 'Satzung') throw new Error(JSON.stringify(d));
});
await t('Beleg-Datei hochladen und lesen', async () => {
  const pfad = `2026/${crypto.randomUUID()}.txt`;
  await expectOk(helfer.storage.from('belege').upload(pfad, new Blob(['test']), { contentType: 'text/plain' }));
  await expectOk(kasse.storage.from('belege').download(pfad));
  const r = await kasse.storage.from('belege').upload(pfad, new Blob(['neu']), { upsert: true }); if (!r.error) throw new Error('überschrieben');
});
console.log('Helfer-Rechte');
await t('Helfer sieht keine Konten und Anfangsbestände', async () => { const r = await expectOk(helfer.from('konten').select('*')); if (r.length) throw new Error('sieht ' + r.length + ' Konten'); });
await t('Helfer sieht keine Kontostände und Finanzzahlen', async () => {
  for (const v of ['v_kontostaende', 'v_finanzen', 'jahressummen']) { const r = await expectOk(helfer.from(v).select('*')); if (r.length) throw new Error('sieht ' + v); }
});
await t('Helfer sieht die Inventarliste', async () => { const r = await expectOk(helfer.from('inventar').select('name')); if (!r.some(x => x.name === 'Pavillon')) throw new Error('sieht Inventar nicht'); });
await t('Helfer sieht nur die eigenen Belege', async () => {
  await expectOk(vorstand.from('belege').insert({ datum: '2026-11-13', betrag: 990, partner: 'Getränkemarkt' }));
  const r = await expectOk(helfer.from('belege').select('partner')); if (r.some(b => b.partner === 'Getränkemarkt') || !r.some(b => b.partner === 'Baumarkt')) throw new Error(JSON.stringify(r));
});

console.log('Datensicherung');
await t('Rolle "sicherung" schreibt ins Sicherungsprotokoll und liest alles', async () => {
  alsSicherung(`insert into public.sicherungslaeufe (art, erfolgreich, meldung) values ('sicherung', true, 'Test')`);
  const n = Number(alsSicherung('select count(*) from public.buchungen')); if (n < 3) throw new Error('liest nur ' + n + ' Buchungen');
  const k = JSON.parse(alsSicherung('select public.sicherung_login_konten()')); if (k.users.length < 5 || !k.users[0].encrypted_password) throw new Error('Login-Export unvollständig');
});
await t('Rolle "sicherung" kann nichts ändern oder löschen', async () => {
  sqlFehler(`update public.buchungen set text = 'x'`, 'permission denied', alsSicherung);
  sqlFehler(`delete from public.belege`, 'permission denied', alsSicherung);
  sqlFehler(`insert into public.konten (name, typ) values ('x', 'bank')`, 'permission denied', alsSicherung);
  sqlFehler(`update public.sicherungslaeufe set erfolgreich = false`, 'permission denied', alsSicherung);
});
await t('Sicherungsprotokoll ist unveränderbar', async () => {
  sqlFehler(`update public.sicherungslaeufe set erfolgreich = false`, 'nicht geändert');
  sqlFehler(`delete from public.sicherungslaeufe`, 'nicht geändert');
});
await t('Finanzrollen lesen das Sicherungsprotokoll, Helfer nicht, niemand schreibt', async () => {
  for (const c of [kasse, vorstand, pruefer2]) { const r = await expectOk(c.from('sicherungslaeufe').select('*')); if (!r.length) throw new Error('sieht nichts'); }
  const h = await expectOk(helfer.from('sicherungslaeufe').select('*')); if (h.length) throw new Error('Helfer sieht Protokoll');
  await expectErr(admin.from('sicherungslaeufe').insert({ art: 'sicherung', erfolgreich: true }));
});
await t('Login-Export ist für angemeldete Nutzer gesperrt', async () => expectErr(admin.rpc('sicherung_login_konten')));

console.log('Budget & Jugendorga');
const kirmes26 = (await expectOk(kasse.from('veranstaltungen').select('id,typ,jahr'))).find(v => v.typ === 'Kirmes' && v.jahr === 2026).id;
let jugend;
await t('Admin legt Nutzer mit Rolle Jugendorga an', async () => {
  await fn(admin, { aktion: 'anlegen', benutzername: 'jugend1', anzeigename: 'Jugend', rolle: 'jugendorga', passwort: 'Start1234' });
  jugend = await login('jugend1', 'Start1234');
});
await t('Kassenwart legt Budget an (Ausgaben und geplante Einnahmen)', async () => {
  await expectOk(kasse.from('budgets').insert([{ veranstaltung_id: kirmes26, kategorie_id: kA, betrag: 500000 }, { veranstaltung_id: kirmes26, kategorie_id: kE, betrag: 800000 }]));
});
await t('Vorstand, Jugendorga und Helfer dürfen kein Budget anlegen', async () => {
  for (const c of [vorstand, jugend, helfer]) await expectErr(c.from('budgets').insert({ veranstaltung_id: kirmes26, kategorie_id: kA, betrag: 1 }));
});
await t('Ausgegeben zählt gebuchte Ausgaben, vorgemerkt offene Belege', async () => {
  await expectOk(kasse.from('buchungen').insert({ datum: '2026-11-20', betrag: 120000, art: 'A', konto_id: giro, kategorie_id: kA, veranstaltung_id: kirmes26, text: 'Getränke Vorbestellung' }));
  await expectOk(helfer.from('belege').insert({ datum: '2026-11-21', betrag: 30000, partner: 'Brauerei', veranstaltung_id: kirmes26 }));
  const [s] = (await expectOk(kasse.rpc('budget_stand'))).filter(x => x.veranstaltung_id === kirmes26);
  if (s.budget != 500000 || s.ausgegeben != 120000 || s.vorgemerkt != 30000 || s.verfuegbar != 350000 || s.einnahmen_plan != 800000)
    throw new Error(JSON.stringify(s));
});
await t('Helfer sieht nur Summen, keine Aufteilung und keine Einnahmen', async () => {
  const [s] = (await expectOk(helfer.rpc('budget_stand'))).filter(x => x.veranstaltung_id === kirmes26);
  if (!s || s.verfuegbar != 350000 || s.einnahmen_plan !== null) throw new Error(JSON.stringify(s));
  if ((await expectOk(helfer.from('budgets').select('*'))).length) throw new Error('sieht Budget-Zeilen');
  if ((await expectOk(helfer.rpc('budget_details', { p_veranstaltung: kirmes26 }))).length) throw new Error('sieht Details');
});
await t('Jugendorga sieht die Aufteilung, aber keine Buchungen und Konten', async () => {
  const d = await expectOk(jugend.rpc('budget_details', { p_veranstaltung: kirmes26 }));
  const a = d.find(x => x.kategorie_id === kA);
  if (!a || a.budget != 500000 || a.ist != 120000) throw new Error(JSON.stringify(d));
  if ((await expectOk(jugend.from('buchungen').select('*'))).length) throw new Error('sieht Buchungen');
  if ((await expectOk(jugend.from('konten').select('*'))).length) throw new Error('sieht Konten');
});
await t('Jugendorga lädt Belege hoch und sieht nur allgemeine Dokumente', async () => {
  await expectOk(jugend.from('belege').insert({ datum: '2026-11-22', betrag: 4500, partner: 'Deko', veranstaltung_id: kirmes26 }));
  await expectOk(vorstand.from('dokumente').insert([{ titel: 'Vertrag Band', kategorie: 'Vertrag', sichtbarkeit: 'vorstand' }, { titel: 'Hallenordnung', kategorie: 'Ordnung', sichtbarkeit: 'alle' }]));
  const titel = (await expectOk(jugend.from('dokumente').select('titel'))).map(x => x.titel);
  if (titel.includes('Vertrag Band') || !titel.includes('Hallenordnung')) throw new Error(JSON.stringify(titel));
});
await t('Budgetänderungen stehen im Änderungsprotokoll', async () => {
  await expectOk(kasse.from('budgets').update({ betrag: 550000 }).eq('veranstaltung_id', kirmes26).eq('kategorie_id', kA));
  const p = await expectOk(kasse.from('protokoll').select('aktion').eq('tabelle', 'budgets'));
  if (!p.some(x => x.aktion === 'UPDATE')) throw new Error(JSON.stringify(p));
});

await t('Anonym sieht nichts', async () => { const anon = createClient(URL, ANON); const r = await anon.from('konten').select('*'); if (r.data?.length) throw new Error('anon sieht Konten'); });

console.log(`\n${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
