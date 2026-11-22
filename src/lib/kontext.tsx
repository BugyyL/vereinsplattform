import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb } from './supabase';
import { darf, type Recht } from './rechte';
import type { Kategorie, Konto, Lagerort, Profil, Veranstaltung } from './types';

interface Stammdaten {
  konten: Konto[];
  kategorien: Kategorie[];
  veranstaltungen: Veranstaltung[];
  lagerorte: Lagerort[];
  personen: Profil[];
  startJahr: number;
  vereinsname: string;
  festBis: string;
}

interface Kontext {
  session: Session | null;
  profil: Profil | null;
  laedt: boolean;
  stamm: Stammdaten;
  darf: (r: Recht) => boolean;
  neuLaden: () => Promise<void>;
  abmelden: () => Promise<void>;
  person: (id?: string | null) => string;
}

const leer: Stammdaten = {
  konten: [], kategorien: [], veranstaltungen: [], lagerorte: [], personen: [],
  startJahr: 2026, vereinsname: 'Vereinsplattform', festBis: '1900-01-01',
};

const Ctx = createContext<Kontext>(null as unknown as Kontext);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profil, setProfil] = useState<Profil | null>(null);
  const [stamm, setStamm] = useState<Stammdaten>(leer);
  const [laedt, setLaedt] = useState(true);

  const neuLaden = useCallback(async () => {
    const { data: s } = await sb.auth.getSession();
    setSession(s.session);
    if (!s.session) {
      setProfil(null);
      setLaedt(false);
      return;
    }
    const uid = s.session.user.id;
    const [p, k, kat, v, l, pers, e, f] = await Promise.all([
      sb.from('profile').select('*').eq('id', uid).single(),
      sb.from('konten').select('*').order('sortierung').order('name'),
      sb.from('kategorien').select('*').order('art', { ascending: false }).order('nummer'),
      sb.from('veranstaltungen').select('*').order('jahr', { ascending: false, nullsFirst: true }).order('typ'),
      sb.from('lagerorte').select('*').order('name'),
      sb.from('profile').select('*').order('anzeigename'),
      sb.from('einstellungen').select('*'),
      sb.rpc('festgeschrieben_bis'),
    ]);
    const einst = Object.fromEntries((e.data ?? []).map((x: { schluessel: string; wert: unknown }) => [x.schluessel, x.wert]));
    setProfil(p.data as Profil | null);
    setStamm({
      konten: (k.data as Konto[]) ?? [],
      kategorien: (kat.data as Kategorie[]) ?? [],
      veranstaltungen: (v.data as Veranstaltung[]) ?? [],
      lagerorte: (l.data as Lagerort[]) ?? [],
      personen: (pers.data as Profil[]) ?? [],
      startJahr: Number(einst.buchhaltung_ab_jahr ?? 2026),
      vereinsname: String(einst.vereinsname ?? 'Vereinsplattform'),
      festBis: (f.data as string) ?? '1900-01-01',
    });
    setLaedt(false);
  }, []);

  useEffect(() => {
    neuLaden();
    const { data } = sb.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') setTimeout(neuLaden, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [neuLaden]);

  const abmelden = async () => {
    await sb.auth.signOut();
    setSession(null);
    setProfil(null);
  };

  const wert: Kontext = {
    session, profil, laedt, stamm, neuLaden, abmelden,
    darf: (r) => darf(profil?.rolle, r),
    person: (id) => stamm.personen.find(p => p.id === id)?.anzeigename ?? '–',
  };
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}
