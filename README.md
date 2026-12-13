# Vereinsplattform – Kirmesgesellschaft Klettbach/Schellroda

Zentrales Vereinsprogramm: Belege digitalisieren, buchen, Finanzen über alle Jahre auswerten, Inventar und Dokumente verwalten. Für einen kleinen Kreis (5–6 Personen) mit Rollen.

- **Web-App** (React + Vite), läuft im Browser auf PC, Laptop, iPhone und iPad und lässt sich als App auf dem Home-Bildschirm ablegen
- **Backend:** Supabase (Postgres, Login, Dateispeicher) in der Region EU (Frankfurt)
- **Hosting:** GitHub Pages
- **Doku:** Obsidian-Vault „Vereinsplattform“

## Funktionen

| Bereich | Was geht |
|---|---|
| Budget | Budget je Veranstaltung: noch verfügbar, ausgegeben, vorgemerkt (offene Belege), Ampel; Aufteilung nach Kategorien und Einnahmen-Plan für Vorstand, Kasse und Jugendorga |
| Übersicht | Kontostände, Ergebnis lfd. Jahr vs. Vorjahr, letzte Kirmes, Verlauf seit Gründung, Aufgabenliste |
| Belege | Foto/PDF hochladen (auch vom Handy), prüfen, ablehnen mit Grund, buchen → fortlaufende Belegnummer (2026-001 …), Eigenbelege |
| Buchungen | Einnahmen, Ausgaben, Umbuchungen; Journal, Kassenbuch je Konto, Storno, Festschreiben, Änderungsprotokoll, CSV-Export |
| Auswertungen | EÜR je Jahr und je Veranstaltung, Veranstaltung über die Jahre (z. B. Kirmes 2019–2026), Sphären, Vermögensübersicht, Kassenbericht drucken/PDF, CSV |
| Inventar | Gegenstände mit Lagerort, Menge, Zustand, Wert, Foto, Mindestbestand; Ausgeben/Zurücknehmen; Bestandsliste als CSV |
| Dokumente | Verträge, Genehmigungen, Versicherungen … mit Ablaufdatum und Sichtbarkeit |
| Verwaltung | Nutzer & Rollen, Vorjahre erfassen, Veranstaltungen, Konten & Kategorien, Lagerorte |

## Rollen

| | Admin | Kassenwart | Vorstand | Kassenprüfer | Jugendorga | Helfer |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Finanzen sehen (inkl. Kontostände, Sicherungsstatus) | ✅ | ✅ | ✅ | ✅ | – | – |
| Belege hochladen | ✅ | ✅ | ✅ | – | ✅ (sieht nur eigene) | ✅ (sieht nur eigene) |
| Inventarliste ansehen | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Dokumente ansehen | ✅ | ✅ | ✅ | ✅ | nur allgemeine | nur allgemeine |
| Budget: Gesamtstand je Veranstaltung | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Budget: Aufteilung nach Kategorien, Einnahmen-Plan | ✅ | ✅ | ✅ | ✅ | ✅ | – |
| Budget festlegen | ✅ | ✅ | – | – | – | – |
| Belege prüfen, buchen, stornieren, festschreiben | ✅ | ✅ | – | – | – | – |
| Änderungsprotokoll | ✅ | ✅ | – | ✅ | – | – |
| Vorjahre, Konten, Kategorien | ✅ | ✅ | – | – | – | – |
| Veranstaltungen, Inventar pflegen | ✅ | ✅ | ✅ | – | – | – |
| Dokumente pflegen | ✅ | – | ✅ | – | – | – |
| Verwaltung → Datensicherung | ✅ | ✅ | ✅ | – | – | – |
| Nutzer verwalten | ✅ | – | – | – | – | – |

Die Rechte werden **in der Datenbank** durchgesetzt (Row Level Security), nicht nur in der Oberfläche.

## Regeln für saubere Buchhaltung (GoBD)

- Buchungen können nicht geändert oder gelöscht werden, nur **storniert** (Gegenbuchung mit heutigem Datum).
- Gebuchte Belege und ihre Dateien sind unveränderbar. Dateien werden nie überschrieben oder gelöscht; zu jeder Datei wird ein SHA-256-Fingerabdruck gespeichert.
- **Festschreiben** sperrt abgeschlossene Monate endgültig.
- Die Barkasse kann nicht ins Minus gebucht werden.
- Jede Änderung landet automatisch im **Änderungsprotokoll**.
- Aufbewahrung: Belege 8 Jahre, Bücher/Jahresabschlüsse 10 Jahre (§ 147 AO).

## Login

Anmeldung mit **Benutzername + Passwort**. Der Admin legt Nutzer an und vergibt ein Startpasswort; beim ersten Login muss jeder ein eigenes Passwort wählen. Passwort vergessen → Admin setzt es zurück (dann wieder Pflicht zum Ändern).

Technisch braucht Supabase eine E-Mail-Adresse; der Benutzername wird intern auf `benutzername@nutzer.vereinsplattform.invalid` abgebildet. An diese Adressen wird nie eine Mail geschickt.

---

## Einrichtung (einmalig)

### 1. Supabase-Projekt anlegen
1. Auf [supabase.com](https://supabase.com) mit einem **Vereinskonto** anmelden → *New project*.
2. Name `vereinsplattform`, Region **Central EU (Frankfurt)**, ein sicheres Datenbank-Passwort vergeben (in Bitwarden speichern).
3. *Authentication → Sign In / Providers*:
   - **Allow new users to sign up: aus**
   - Email-Provider an lassen; *Confirm email* ist egal (Nutzer werden bestätigt angelegt)
   - *Minimum password length*: 8
4. *Project Settings → API Keys*: `Project URL` und den **Publishable Key** (`sb_publishable_…`, bei älteren Projekten `anon public`) notieren. Den **Secret Key** (`sb_secret_…` bzw. `service_role`) brauchst du nur einmal für Schritt 4 und gibst ihn **nie** weiter.

### 2. Datenbank einspielen
**Variante A, im Browser:** *SQL Editor* → Inhalt von `supabase/migrations/20261122100000_grundschema.sql` einfügen → *Run*. Danach dasselbe der Reihe nach mit `20261122100100_standarddaten.sql`, `20261122120000_datensicherung.sql`, `20261125100000_helfer_rechte.sql` und `20261213100000_budget.sql`.

**Variante B, automatisch per GitHub Action:** siehe Schritt 5.

### 3. Server-Funktion für die Nutzerverwaltung
**Variante A, im Browser:** *Edge Functions → Deploy a new function → Via Editor*, Name **`admin-nutzer`**, Inhalt von `supabase/functions/admin-nutzer/index.ts` einfügen, *Deploy*.

**Variante B:** per GitHub Action (Schritt 5) oder lokal `npx supabase functions deploy admin-nutzer --project-ref <ref>`.

### 4. Ersten Admin anlegen
Auf dem eigenen PC im Projektordner:
```
node scripts/erster-admin.mjs https://<ref>.supabase.co <secret-key> fabrice "Fabrice"
```
Das Skript gibt ein Startpasswort aus. Alle weiteren Nutzer legst du danach in der App unter *Verwaltung → Nutzer* an.

### 5. GitHub
1. Repository `vereinsplattform` unter dem Vereinskonto anlegen und diesen Code hochladen.
   GitHub Pages ist bei kostenlosen Konten nur für **öffentliche** Repositories möglich. Das ist unkritisch: Im Code stehen keine Geheimnisse, der `anon` Key ist zur Veröffentlichung gedacht, alle Daten sind durch Login und Datenbank-Rechte geschützt.
2. *Settings → Secrets and variables → Actions* → folgende Secrets anlegen:
   - `VITE_SUPABASE_URL`: Project URL
   - `VITE_SUPABASE_ANON_KEY`: Publishable Key (bzw. anon public)
   - optional für die automatische Datenbank-Aktualisierung: `SUPABASE_ACCESS_TOKEN` (Account → Access Tokens), `SUPABASE_PROJECT_REF` (die Zeichenfolge in der Projekt-URL) und `SUPABASE_DB_PASSWORD`
3. *Settings → Pages → Source: GitHub Actions*.
4. Jeder Push auf `main` baut und veröffentlicht die App unter `https://<konto>.github.io/vereinsplattform/`.
5. In Supabase unter *Authentication → URL Configuration* die Site URL auf diese Adresse setzen.

### 6. Startdaten
1. *Verwaltung → Konten & Kategorien*: Anfangsbestände zum 1.1.2026 eintragen (Kontoauszug, Kassenzählung).
2. *Verwaltung → Vorjahre*: für 2019–2025 die Jahressummen je Veranstaltung und Kategorie eintragen. Der Abgleich unten zeigt, ob die Summe der Überschüsse zu den Anfangsbeständen passt.
3. *Verwaltung → Veranstaltungen*: kommende Veranstaltungen anlegen (z. B. Kirmes 2027).
4. Inventar und Dokumente ab 2026 erfassen.

### 7. Datensicherung
Verschlüsselt, unveränderbar (Object Lock) und regelmäßig getestet – Einzelheiten im **[Datensicherungskonzept](docs/Datensicherungskonzept.md)**.
Die Skripte und Zeitpläne liegen im separaten **privaten** Repository `vereinsplattform-sicherung` (Einrichtung dort im README).
Schlüssel erzeugen: `node scripts/schluessel-erzeugen.mjs <ordner>`. Status in der App: *Verwaltung → Datensicherung*.

---

## Entwicklung

```
npm install
cp .env.example .env.local     # Werte eintragen
npm run dev                    # http://localhost:5173
```

Lokales Supabase (Docker nötig):
```
npx supabase start             # startet Datenbank, Login, Speicher, Funktionen
npx supabase db reset          # spielt alle Migrationen neu ein
npx supabase status -o env     # zeigt URL und Keys für .env.local
```

Tests für Datenbank-Regeln, Rechte, Budget und Sicherungsrolle (54 Prüfungen, `psql` 17 nötig):
```
eval "$(npx supabase status -o env | grep -E '^(ANON_KEY|SERVICE_ROLE_KEY)=')"
SB_ANON=$ANON_KEY SB_SERVICE=$SERVICE_ROLE_KEY npm run test:db
```

### Aufbau
```
supabase/migrations/        Datenbank: Tabellen, Rechte, Regeln, Protokoll
supabase/functions/         Server-Funktion admin-nutzer (Nutzer anlegen, Passwort zurücksetzen …)
src/lib/                    Verbindung, Formatierung, Rechte, Typen
src/pages/                  Bereiche der App
src/components/             Wiederverwendbare Bausteine (Dialoge, Buchungsdialog, Verlaufsgrafik)
tests/                      Rechte- und Regeltests gegen Supabase
scripts/erster-admin.mjs    Ersten Admin anlegen
scripts/schluessel-erzeugen.mjs   Die zwei Schlüssel für die Datensicherung erzeugen
docs/Datensicherungskonzept.md    Konzept (Teil der Verfahrensdokumentation nach GoBD)
```

Neue Datenbank-Änderungen immer als **neue** Datei in `supabase/migrations/` anlegen, nie bestehende ändern.
