# Datensicherungskonzept – Vereinsplattform

Kirmesgesellschaft Klettbach/Schellroda · Stand: 25.11.2026 · Verantwortlich: Admin (Fabrice)

Dieses Konzept ist Teil der Verfahrensdokumentation nach GoBD. Es orientiert sich am BSI IT-Grundschutz-Baustein **CON.3 Datensicherungskonzept** und an der **3-2-1-1-0-Regel**.

---

## 1. Rechtliche und fachliche Anforderungen

| Anforderung | Quelle | Umsetzung |
|---|---|---|
| Aufbewahrung Buchungsbelege 8 Jahre, Bücher/Aufzeichnungen 10 Jahre | § 147 AO | Belegdateien, Jahresstände und Jahresarchive 11 Jahre gesperrt |
| Unveränderbarkeit | GoBD, § 146 Abs. 4 AO | in der App: kein Ändern/Löschen von Buchungen; in der Sicherung: Object Lock (Compliance-Modus, WORM) |
| Datensicherheit, Schutz vor Verlust | GoBD Kap. 7 | tägliche Sicherung, 3 unabhängige Kopien, Wiederherstellungstests |
| Lesbarkeit über die gesamte Frist | GoBD Kap. 9 | Jahresarchiv in offenen Formaten (CSV, Originaldateien) – ohne App lesbar |
| Verfügbarkeit, Wiederherstellbarkeit, Verschlüsselung | DSGVO Art. 32 | Ende-zu-Ende-Verschlüsselung (age), Rechenzentren in Deutschland/EU, getestete Wiederherstellung |
| Regelmäßige Wiederherstellungstests | BSI CON.3 | automatisch vierteljährlich + manuell nach Änderungen, mit Prüfprotokoll |

## 2. Was wird gesichert?

| Daten | Ort | Gesichert durch |
|---|---|---|
| Buchungen, Belege (Daten), Konten, Kategorien, Veranstaltungen, Vorjahre, Inventar, Dokumente (Daten), Änderungsprotokoll, Nutzerprofile | Supabase-Datenbank | Datenbank-Dump + CSV jeder Tabelle |
| Login-Konten (inkl. Passwort-Hashes) | Supabase Auth | Export über eigene, eng begrenzte Funktion |
| Belegdateien, Dokumentdateien, Inventarfotos | Supabase Storage | einzeln verschlüsselt (Supabase-Backups enthalten diese **nicht**) |
| Programmcode, Datenbank-Struktur | GitHub (öffentliches Repo) | Git-Verlauf; zusätzlich lokale Kopie beim Admin |

## 3. Ziele

- **RPO (maximaler Datenverlust):** 24 Stunden – nächtliche Sicherung. Belege liegen bis zur Buchung zusätzlich im Original (Papier/Foto) beim Verein.
- **RTO (Wiederanlauf):** 1 Arbeitstag – neues Supabase-Projekt anlegen, Notfall-Skript ausführen (getestet: wenige Minuten Laufzeit).

## 4. Aufbau nach 3-2-1-1-0

| | Kopie | Ort / Medium | Schutz |
|---|---|---|---|
| **1** | Produktivdaten | Supabase, Frankfurt | Rechte in der Datenbank, Änderungsprotokoll |
| **2** | Tägliche Supabase-Sicherung (nur bei Supabase Pro, 7 Tage) | Supabase, getrennter Speicher | vom Anbieter verwaltet |
| **3** | **Eigene nächtliche Sicherung** | unabhängiger Anbieter mit Rechenzentrum in Deutschland (empfohlen: IONOS Object Storage, ISO 27001 auf Basis IT-Grundschutz) | **verschlüsselt** + **unveränderbar** (Object Lock Compliance) → die „1“ für unveränderliche Kopie |
| **4** | **Jahresarchiv offline** | verschlüsselte Datei auf 2 USB-Sticks/Festplatten an 2 Orten | physisch getrennt (Air Gap) → zweites Medium |
| **0** | **Null Fehler im Wiederherstellungstest** | automatischer Test vierteljährlich | Prüfprotokoll, unveränderbar abgelegt |

Damit: **3+** Kopien, **2** Medientypen (Cloud-Speicher, Offline-Datenträger), **1** externe Kopie (anderer Anbieter, andere Orte), **1** unveränderliche Kopie, **0** Fehler bei der Wiederherstellung.

## 5. Ablauf der eigenen Sicherung

Täglich ca. 02:17 Uhr (GitHub Actions im **privaten** Repository `vereinsplattform-sicherung`):

1. Prüfen, dass der Ziel-Speicher Object Lock aktiv hat – sonst Abbruch.
2. Datenbank-Dump (Struktur + Daten), Login-Konten, CSV-Kopie jeder Tabelle.
3. Neue Dateien aus Supabase Storage einzeln laden, SHA-256 bilden, verschlüsseln, mit Fingerabdruck und Dateityp ablegen (inkrementell: Dateien ändern sich nie).
4. Alles zu einem Paket bündeln, Manifest mit Zeilenzahlen, Buchungssaldo, Geldbestand und Prüfsummen erzeugen, verschlüsseln.
5. Unveränderbar hochladen (siehe Aufbewahrung).
6. Ergebnis ins Sicherungsprotokoll der App schreiben – inklusive Prüfsumme des Pakets. Damit lässt sich später jede Sicherung als „von uns erzeugt“ wiedererkennen.

Schlägt ein Schritt fehl, bricht der Lauf ab, GitHub schickt eine E-Mail und in der App erscheint ein Eintrag „fehlgeschlagen“ mit dem Schritt.

### Aufbewahrung (Object Lock, Compliance-Modus)

| Stufe | Ablage | gesperrt für |
|---|---|---|
| täglich | `db/taeglich/` | 35 Tage |
| monatlich (erster Lauf im Monat) | `db/monatlich/` | 400 Tage |
| jährlich (erster Lauf im Jahr = Stand Jahresende) | `db/jaehrlich/` | 11 Jahre |
| Belegdateien, Dokumente, Fotos | `dateien/` | 11 Jahre |
| Jahresarchive | `jahresarchiv/` | 11 Jahre |
| Prüfprotokolle der Wiederherstellungstests | `pruefprotokolle/` | 11 Jahre |

Im Compliance-Modus kann **niemand** – auch nicht der Admin oder der Anbieter-Support – die Dateien vor Ablauf löschen, überschreiben oder die Frist verkürzen. Das schützt auch gegen Ransomware und gestohlene Zugangsdaten. Nach Ablauf entfernt eine Lebenszyklus-Regel des Buckets alte Versionen.

## 6. Verschlüsselung und Schlüsselverwaltung

- Verfahren: **age** (X25519 + ChaCha20-Poly1305), Verschlüsselung **vor** dem Hochladen – der Speicheranbieter sieht nur verschlüsselte Daten.
- Jede Sicherung wird für **zwei** Schlüssel verschlüsselt; jeder öffnet sie allein:
  - **Hauptschlüssel:** Bitwarden (Vereinsorganisation) + GitHub-Secret für den automatischen Test
  - **Notfallschlüssel:** nur auf Papier (Notfallblatt), versiegelt bei einer zweiten Person (z. B. Vorsitz oder Kassenprüfer), Übergabe mit Unterschrift
- Schlüssel erzeugen: `node scripts/schluessel-erzeugen.mjs <ordner>` (im App-Repository).
- Verlust eines Schlüssels: neues Paar erzeugen, `AGE_EMPFAENGER` umstellen, alten Schlüssel weiter aufbewahren, solange alte Sicherungen gesperrt sind (bis 11 Jahre).
- Ohne Schlüssel sind die Sicherungen wertlos – deshalb zwei Schlüssel an zwei Orten.

## 7. Zugriffsrechte (geringste Rechte)

| Zugang | Darf | Liegt in |
|---|---|---|
| Datenbank-Rolle `sicherung` | alles lesen, nur ins Sicherungsprotokoll schreiben | GitHub-Secret `DB_URL` |
| Supabase-Storage-Schlüssel | Dateien lesen (S3-Zugang, jederzeit widerrufbar) | GitHub-Secret |
| Sicherungsspeicher-Schlüssel | hochladen und lesen; Löschen wirkungslos durch Object Lock | GitHub-Secret |
| privater age-Hauptschlüssel | entschlüsseln | Bitwarden, GitHub-Umgebung `wiederherstellung` |

- Das Sicherungs-Repository ist **privat**, nur der Admin hat Zugriff; **Zwei-Faktor-Anmeldung** bei GitHub, Supabase und dem Speicheranbieter ist Pflicht.
- Zugangsdaten für den Speicheranbieter (Konto-Login) liegen in Bitwarden, nicht bei GitHub.

## 8. Überwachung

- Bei jedem Fehlschlag schickt GitHub eine E-Mail an den Admin.
- Die App zeigt Finanzrollen in der Übersicht eine Warnung, wenn
  - die letzte Sicherung fehlgeschlagen oder älter als 36 Stunden ist,
  - der letzte erfolgreiche Wiederherstellungstest älter als 100 Tage ist,
  - das Jahresarchiv des Vorjahres bis Ende Februar fehlt.
- *Verwaltung → Datensicherung* zeigt den Verlauf aller Läufe (unveränderbares Protokoll).

## 9. Wiederherstellungstest

- **Automatisch** am 2. Januar, April, Juli und Oktober, zusätzlich **manuell** nach jeder Datenbank-Änderung.
- Ablauf: neueste Sicherung holen → Alter, Sperre und Prüfsumme kontrollieren → entschlüsseln → in eine leere Wegwerf-Datenbank mit aktueller Struktur einspielen → Zeilenzahlen, Buchungssaldo, Geldbestand, Login-Konten, Verknüpfungen prüfen → **jede** Datei entschlüsseln und per SHA-256 prüfen (Belege zusätzlich gegen den Fingerabdruck vom Hochladen).
- Schutz gegen untergeschobene Sicherungen: Verwendet wird immer die **ursprüngliche, gesperrte Version** einer Datei. Wurde unter demselben Namen nachträglich etwas hochgeladen, schlägt der Test fehl. Außerdem muss die Prüfsumme des Pakets im Sicherungsprotokoll der App stehen – eine fremd erzeugte Sicherung fällt so auf, auch wenn sie korrekt verschlüsselt ist.
- Die Wegwerf-Datenbank muss lokal und leer sein; eine echte Datenbank als Ziel wird verweigert.
- Ergebnis: Prüfprotokoll (Markdown) unveränderbar 11 Jahre abgelegt + Eintrag in der App.
- **Einmal jährlich manuell** (bei der Kassenprüfung): Jahresarchiv mit dem **Notfallschlüssel** öffnen und Stichproben gegen Papierbelege prüfen. Ergebnis im Kassenprüfbericht vermerken.

## 10. Jahresarchiv und Offline-Kopie

- Am 15. Januar automatisch für das Vorjahr (oder manuell für ein beliebiges Jahr).
- Inhalt: Buchungsjournal, Belegliste, Originalbelege (benannt nach Belegnummer), EÜR, Kontostände 01.01./31.12., Dokumente, Inventar, Änderungsprotokoll, `SHA256SUMS`, `LIESMICH.txt`.
- Verschlüsselte Datei aus GitHub (Actions → Jahresarchiv → Artefakt) herunterladen und auf **zwei** Datenträger kopieren:
  - Datenträger A beim Kassenwart, Datenträger B bei einer zweiten Person außerhalb des Vereinsheims
  - Datenträger alle 5 Jahre erneuern (Lesbarkeit)
- Nachträge (z. B. nach Korrekturen) werden zusätzlich als `JAHR-nachtrag-…` abgelegt; das Original bleibt unverändert.

## 11. Notfall: Wiederherstellung

| Fall | Vorgehen |
|---|---|
| Einzelne Buchung falsch | in der App stornieren und neu buchen – keine Rücksicherung nötig |
| Beleg-Datei fehlt/defekt | aus `dateien/` einzeln entschlüsseln (`age -d`) |
| Supabase-Projekt verloren / Konto gesperrt / Daten zerstört | **Notfall-Wiederherstellung** (unten) |
| GitHub-Konto verloren | Sicherungen sind beim Speicheranbieter; Skripte liegen zusätzlich lokal beim Admin und im Jahresarchiv-Ordner |
| Hauptschlüssel verloren | Notfallschlüssel vom Notfallblatt verwenden, danach neue Schlüssel erzeugen |

**Notfall-Wiederherstellung** (getestet am 25.11.2026 mit dem Notfallschlüssel in ein zweites Projekt ohne Superuser-Rechte: Anmeldung mit dem bisherigen Passwort, Kontostände, Buchungen, Originalbelege samt Fingerabdruck, Rechte der Helfer, Weiterbuchen – alles vollständig):

1. Neues Supabase-Projekt (Frankfurt) anlegen, Registrierung abschalten.
2. Migrationen aus dem App-Repository einspielen und Server-Funktion `admin-nutzer` deployen.
3. Im neuen Projekt S3-Zugang für Storage erzeugen (Storage → Settings → S3 Access Keys).
4. Auf einem Rechner mit `psql`/`pg_restore` 17, `age`, `aws`, `jq`:
   `scripts/notfall-wiederherstellung.sh` mit neuer Datenbank (`NEU_DB_URL`), neuem Storage-Zugang (`NEU_S3_*`), Sicherungsspeicher (`ZIEL_S3_*`) und privatem Schlüssel (`AGE_IDENTITY_DATEI`) – siehe Kopf des Skripts.
   Das Skript bricht ab, wenn die Ziel-Datenbank schon Buchungen oder Login-Konten enthält, prüft alle Prüfsummen, spielt die Datenbank in **einer** Transaktion ein (stimmen Zeilenzahlen, Saldo, Geldbestand oder Login-Konten nicht, wird alles zurückgerollt), überträgt die Dateien und stellt deren Besitzer wieder her.
   Vorher in der Ausgabe kontrollieren, ob der angezeigte „Stand der Sicherung“ plausibel ist.
5. App-Secrets `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` und Sicherungs-Secrets auf das neue Projekt umstellen, Sicherungsrolle neu aktivieren.
6. Wiederherstellungstest manuell starten, Ergebnis dokumentieren.

## 12. Verantwortlichkeiten und jährliche Überprüfung

| Aufgabe | Wer | Wann |
|---|---|---|
| Warnungen in der App/E-Mails bearbeiten | Admin | sofort |
| Jahresarchiv auf zwei Datenträger kopieren | Kassenwart | Januar |
| Manuelle Prüfung mit Notfallschlüssel | Kassenprüfer | bei der Kassenprüfung |
| Konzept überprüfen, Zugänge/Schlüssel kontrollieren | Admin + Vorstand | jährlich |
| Notfallblatt-Verwahrung bestätigen | zweite Person | jährlich |

**Jährliche Checkliste:** Läufe der letzten 12 Monate ohne ungeklärte Fehler · 4 bestandene Wiederherstellungstests · Jahresarchiv auf 2 Datenträgern · Notfallblatt vorhanden und versiegelt · 2FA überall aktiv · ausgeschiedene Personen aus allen Zugängen entfernt · Kosten geprüft.

## 13. Kosten (Stand 11/2026)

| Posten | Kosten |
|---|---|
| Supabase Pro (empfohlen: tägliche Anbieter-Sicherung, kein Pausieren) | ca. 25 $/Monat |
| Sicherungsspeicher IONOS Object Storage (nutzungsabhängig, wenige GB) | wenige Cent bis ca. 1 €/Monat |
| alternativ Hetzner Object Storage (Pauschale inkl. 1 TB) | ca. 6 €/Monat |
| GitHub Actions (privates Repo, ca. 100 Minuten/Monat von 2.000 frei) | 0 € |
| 2 USB-Sticks/Festplatten | einmalig ca. 30 € |

## 14. Bekannte Grenzen

- Wer das GitHub-Konto des Admins übernimmt, kommt an Hauptschlüssel und Speicherzugang. Gegenmaßnahmen: privates Repo, 2FA, Object Lock (Daten können trotzdem nicht gelöscht werden), Notfallschlüssel unabhängig auf Papier.
- Der Supabase-Storage-Zugang erlaubt technisch auch Schreiben; er wird nur lesend verwendet und kann jederzeit widerrufen werden.
- age verschlüsselt, signiert aber nicht: Wer die öffentlichen Schlüssel und den Speicherzugang hat, könnte eine gefälschte Sicherung ablegen. Die Originale bleiben durch Object Lock trotzdem erhalten; der Wiederherstellungstest erkennt Fälschungen über das Sicherungsprotokoll der App (siehe Abschnitt 9). Bei einer Notfall-Wiederherstellung ohne laufende App den angezeigten Stand der Sicherung prüfen.
- Getestet wurde lokal mit Supabase und MinIO (S3 mit echtem Object Lock im Compliance-Modus). Vor dem echten Betrieb einmal beim gewählten Anbieter `scripts/sperre-testen.sh` ausführen – Löschen, Verkürzen der Sperre und Umstellen auf den Governance-Modus müssen abgelehnt werden.
