export type Rolle = 'admin' | 'kassenwart' | 'vorstand' | 'kassenpruefer' | 'jugendorga' | 'helfer';

export interface Profil {
  id: string;
  benutzername: string;
  anzeigename: string;
  rolle: Rolle;
  passwort_aendern: boolean;
  aktiv: boolean;
}
export interface Konto { id: number; name: string; typ: 'bank' | 'kasse' | 'paypal' | 'sonstiges'; anfangsbestand: number; aktiv: boolean; sortierung: number }
export interface Kategorie { id: number; nummer: string | null; name: string; art: 'E' | 'A'; sphaere: string | null; aktiv: boolean }
export interface Veranstaltung { id: number; typ: string; jahr: number | null; name: string; von: string | null; bis: string | null; aktiv: boolean }
export interface Lagerort { id: number; name: string; beschreibung: string | null; aktiv: boolean }

export type BelegStatus = 'hochgeladen' | 'geprueft' | 'gebucht' | 'abgelehnt';
export interface Beleg {
  id: string; belegnr: string | null; datum: string; betrag: number; partner: string; zweck: string | null;
  datei_pfad: string | null; datei_name: string | null; datei_hash: string | null; eigenbeleg: boolean;
  status: BelegStatus; ablehnungsgrund: string | null; veranstaltung_id: number | null;
  hochgeladen_von: string; hochgeladen_am: string; geprueft_von: string | null;
}
export interface Buchung {
  id: number; datum: string; betrag: number; art: 'E' | 'A' | 'U'; konto_id: number; gegenkonto_id: number | null;
  kategorie_id: number | null; veranstaltung_id: number | null; beleg_id: string | null; text: string;
  storno_von: number | null; storniert: boolean; erstellt_von: string; erstellt_am: string;
}
export interface FinanzZeile { jahr: number; veranstaltung_id: number | null; kategorie_id: number; art: 'E' | 'A'; betrag: number; quelle: 'vorjahr' | 'buchung' }
export interface Kontostand { konto_id: number; name: string; typ: string; anfangsbestand: number; stand: number }
export interface Inventar {
  id: number; name: string; kategorie: string; menge: number; einheit: string; lagerort_id: number | null; zustand: string;
  mindestbestand: number | null; anschaffung_datum: string | null; anschaffung_wert: number | null; beleg_id: string | null;
  foto_pfad: string | null; notiz: string | null; aktiv: boolean;
}
export interface Ausleihe { id: number; inventar_id: number; menge: number; an_person: string; von: string; zurueck_am: string | null; notiz: string | null }
export interface Dokument {
  id: string; titel: string; kategorie: string; datum: string | null; gueltig_bis: string | null;
  sichtbarkeit: 'alle' | 'vorstand'; datei_pfad: string | null; datei_name: string | null; hochgeladen_am: string;
}
export interface Protokolleintrag { id: number; zeitpunkt: string; nutzer_id: string | null; tabelle: string; datensatz: string | null; aktion: string; alt: Record<string, unknown> | null; neu: Record<string, unknown> | null }
export interface Sicherungslauf {
  id: number; art: 'sicherung' | 'wiederherstellungstest' | 'jahresarchiv'; zeitpunkt: string; erfolgreich: boolean;
  meldung: string | null; details: Record<string, unknown> | null; lauf_url: string | null;
}
export interface BudgetStand {
  veranstaltung_id: number; name: string; von: string | null; bis: string | null; aktiv: boolean;
  budget: number; ausgegeben: number; vorgemerkt: number; verfuegbar: number;
  einnahmen_plan: number | null; einnahmen_ist: number | null;
}
export interface BudgetZeile { kategorie_id: number; nummer: string | null; kategorie: string; art: 'E' | 'A'; budget: number; ist: number; notiz: string | null }
