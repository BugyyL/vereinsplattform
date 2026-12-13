import type { Rolle } from './types';

// Spiegelt die Rechte der Datenbank (Row Level Security) für die Oberfläche.
// Maßgeblich bleibt immer die Datenbank.
const RECHTE = {
  finanzenSehen:   ['admin', 'kassenwart', 'vorstand', 'kassenpruefer'],
  belegHochladen:  ['admin', 'kassenwart', 'vorstand', 'jugendorga', 'helfer'],
  belegPruefen:    ['admin', 'kassenwart'],
  buchen:          ['admin', 'kassenwart'],
  festschreiben:   ['admin', 'kassenwart'],
  protokoll:       ['admin', 'kassenwart', 'kassenpruefer'],
  stammdaten:      ['admin', 'kassenwart'],
  veranstaltungen: ['admin', 'kassenwart', 'vorstand'],
  vorjahre:        ['admin', 'kassenwart'],
  inventar:        ['admin', 'kassenwart', 'vorstand'],
  dokumente:       ['admin', 'vorstand'],
  datensicherung:  ['admin', 'kassenwart', 'vorstand'],
  budgetDetails:   ['admin', 'kassenwart', 'vorstand', 'kassenpruefer', 'jugendorga'],
  budgetPflegen:   ['admin', 'kassenwart'],
  nutzer:          ['admin'],
} satisfies Record<string, Rolle[]>;

export type Recht = keyof typeof RECHTE;
export const darf = (rolle: Rolle | undefined, recht: Recht) => !!rolle && (RECHTE[recht] as Rolle[]).includes(rolle);

export const ROLLEN_NAME: Record<Rolle, string> = {
  admin: 'Admin',
  kassenwart: 'Kassenwart',
  vorstand: 'Vorstand',
  kassenpruefer: 'Kassenprüfer',
  jugendorga: 'Jugendorga',
  helfer: 'Helfer',
};
