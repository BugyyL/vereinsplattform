// Erzeugt die zwei Verschlüsselungsschlüssel für die Datensicherung (age, X25519).
//
//   node scripts/schluessel-erzeugen.mjs <ordner>
//
// Ergebnis im Ordner:
//   hauptschluessel.txt   → in Bitwarden (Vereinsorganisation) ablegen und als
//                           GitHub-Secret AGE_IDENTITY (Umgebung "wiederherstellung")
//   notfallblatt.html     → im Browser öffnen, drucken, versiegelt an die zweite Person
//   empfaenger.txt        → Inhalt als GitHub-Variable AGE_EMPFAENGER
// Danach den Ordner vollständig löschen (Papierkorb leeren).
import { generateX25519Identity, identityToRecipient } from 'age-encryption';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ordner = process.argv[2];
if (!ordner) {
  console.error('Aufruf: node scripts/schluessel-erzeugen.mjs <ordner>   (z. B. C:\\temp\\schluessel)');
  process.exit(1);
}
const ziel = resolve(ordner);
if (existsSync(ziel) && readdirSync(ziel).length) {
  console.error(`Der Ordner ${ziel} ist nicht leer. Bitte einen leeren oder neuen Ordner angeben.`);
  process.exit(1);
}
mkdirSync(ziel, { recursive: true });

const heute = new Date().toISOString().slice(0, 10);
const haupt = await generateX25519Identity(), notfall = await generateX25519Identity();
const hauptPub = await identityToRecipient(haupt), notfallPub = await identityToRecipient(notfall);

writeFileSync(join(ziel, 'hauptschluessel.txt'),
`# Vereinsplattform – Hauptschlüssel der Datensicherung (erzeugt ${heute})
# Öffentlicher Schlüssel: ${hauptPub}
${haupt}
`);

writeFileSync(join(ziel, 'empfaenger.txt'), `${hauptPub} ${notfallPub}\n`);

// Schlüssel in Vierergruppen für das Abtippen vom Papier
const gruppen = (s) => s.replace(/^AGE-SECRET-KEY-/, '').match(/.{1,4}/g).join(' ');
writeFileSync(join(ziel, 'notfallblatt.html'), `<!doctype html><html lang="de"><meta charset="utf-8">
<title>Notfallblatt Datensicherung</title>
<style>
 body{font:12pt/1.45 system-ui,sans-serif;max-width:17cm;margin:1.5cm auto;color:#000}
 h1{font-size:18pt;margin:0 0 .3em} .k{font:15pt/1.8 ui-monospace,Consolas,monospace;letter-spacing:.06em;border:2px solid #000;padding:.6em .8em;word-break:break-all}
 .klein{font-size:10pt} td{padding:.25em .6em .25em 0;vertical-align:top} @media print{.noprint{display:none}}
</style>
<h1>Notfallblatt – Datensicherung Vereinsplattform</h1>
<p><b>Kirmesgesellschaft Klettbach/Schellroda</b> · erzeugt am ${heute}</p>
<p>Dieses Blatt öffnet <b>alle</b> Sicherungen und Jahresarchive der Vereinsplattform. Es ist der Ersatz, falls der Hauptschlüssel (Bitwarden) verloren geht.
Versiegelt aufbewahren, nicht fotografieren, nicht abtippen außer im Notfall.</p>
<p>Geheimer Schlüssel (Notfallschlüssel). Vor der Verwendung Leerzeichen entfernen und <code>AGE-SECRET-KEY-</code> davorsetzen:</p>
<div class="k">AGE-SECRET-KEY-<br>${gruppen(notfall)}</div>
<p class="klein">Kontrolle – ohne Leerzeichen, eine Zeile:<br><code>${notfall}</code></p>
<p class="klein">Zugehöriger öffentlicher Schlüssel: <code>${notfallPub}</code></p>
<h3>Im Notfall</h3>
<ol class="klein">
 <li>Schlüssel als Textdatei <code>notfall.txt</code> speichern (eine Zeile, beginnt mit <code>AGE-SECRET-KEY-</code>).</li>
 <li>Programm <b>age</b> installieren (age-encryption.org).</li>
 <li>Jahresarchiv öffnen: <code>age -d -i notfall.txt jahresarchiv-2026.zip.age &gt; jahresarchiv-2026.zip</code></li>
 <li>Komplette Wiederherstellung: siehe Datensicherungskonzept, Abschnitt 11, und <code>scripts/notfall-wiederherstellung.sh</code> im Repository <code>vereinsplattform-sicherung</code>.</li>
</ol>
<table class="klein" style="margin-top:1.5em">
 <tr><td>Übergeben an:</td><td>_______________________________</td><td>Datum:</td><td>____________</td></tr>
 <tr><td>Unterschrift Empfänger:</td><td>_______________________________</td><td>Unterschrift Admin:</td><td>____________</td></tr>
</table>
<p class="noprint" style="margin-top:2em;color:#a00">Nach dem Drucken: Ordner mit allen Dateien löschen und den Papierkorb leeren.</p>
</html>
`);

console.log(`
Schlüssel erzeugt in ${ziel}

1. hauptschluessel.txt
   → Inhalt in Bitwarden (Vereinsorganisation) als sichere Notiz „Datensicherung Hauptschlüssel“
   → Zeile AGE-SECRET-KEY-… als GitHub-Secret AGE_IDENTITY in der Umgebung "wiederherstellung"
     des Repositorys vereinsplattform-sicherung

2. notfallblatt.html
   → im Browser öffnen, drucken, in einen Umschlag, versiegeln, gegen Unterschrift
     an die zweite Person übergeben (z. B. Vorsitz oder Kassenprüfer)

3. GitHub-Variable AGE_EMPFAENGER (beide öffentlichen Schlüssel):
   ${hauptPub} ${notfallPub}

4. Danach den Ordner ${ziel} löschen und den Papierkorb leeren.
`);
