import { useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { useApp } from './lib/kontext';
import { konfiguriert } from './lib/supabase';
import { ROLLEN_NAME, type Recht } from './lib/rechte';
import { Laden } from './components/ui';
import Anmeldung from './pages/Anmeldung';
import PasswortAendern from './pages/PasswortAendern';
import Uebersicht from './pages/Uebersicht';
import Belege from './pages/Belege';
import Budget from './pages/Budget';
import Buchungen from './pages/Buchungen';
import Auswertungen from './pages/Auswertungen';
import Inventar from './pages/Inventar';
import Dokumente from './pages/Dokumente';
import Verwaltung from './pages/Verwaltung';

const BEREICHE: { pfad: string; name: string; recht?: Recht; seite: JSX.Element }[] = [
  { pfad: '/', name: 'Übersicht', seite: <Uebersicht /> },
  { pfad: '/belege', name: 'Belege', seite: <Belege /> },
  { pfad: '/budget', name: 'Budget', seite: <Budget /> },
  { pfad: '/buchungen', name: 'Buchungen', recht: 'finanzenSehen', seite: <Buchungen /> },
  { pfad: '/auswertungen', name: 'Auswertungen', recht: 'finanzenSehen', seite: <Auswertungen /> },
  { pfad: '/inventar', name: 'Inventar', seite: <Inventar /> },
  { pfad: '/dokumente', name: 'Dokumente', seite: <Dokumente /> },
  { pfad: '/verwaltung', name: 'Verwaltung', recht: 'veranstaltungen', seite: <Verwaltung /> },
];

export default function App() {
  const { session, profil, laedt, stamm, darf, abmelden } = useApp();
  const [pwDialog, setPwDialog] = useState(false);

  if (!konfiguriert) {
    return (
      <div className="anmeldung"><div className="karte">
        <h2>Noch nicht eingerichtet</h2>
        <p>Die Verbindung zu Supabase fehlt. Bitte <code>VITE_SUPABASE_URL</code> und <code>VITE_SUPABASE_ANON_KEY</code> setzen (siehe README).</p>
      </div></div>
    );
  }
  if (laedt) return <Laden />;
  if (!session) return <Anmeldung />;
  if (!profil) return (
    <div className="anmeldung"><div className="karte">
      <h2>Kein Zugang</h2><p>Für dieses Login gibt es kein aktives Profil. Bitte an den Admin wenden.</p>
      <button onClick={abmelden}>Abmelden</button>
    </div></div>
  );
  if (profil.passwort_aendern || pwDialog) return <PasswortAendern pflicht={profil.passwort_aendern} fertig={() => setPwDialog(false)} />;

  const sichtbar = BEREICHE.filter(b => !b.recht || darf(b.recht));
  return (
    <>
      <header className="band">
        <div className="wrap top">
          <div><h1>{stamm.vereinsname}</h1><small>Vereinsplattform</small></div>
          <div className="wer">
            <span>{profil.anzeigename} · {ROLLEN_NAME[profil.rolle]}</span>
            <button className="sm" onClick={() => setPwDialog(true)}>Passwort ändern</button>
            <button className="sm" onClick={abmelden}>Abmelden</button>
          </div>
        </div>
        <div className="wrap">
          <nav className="tabs" aria-label="Bereiche">
            {sichtbar.map(b => <NavLink key={b.pfad} to={b.pfad} end={b.pfad === '/'}>{b.name}</NavLink>)}
          </nav>
        </div>
      </header>
      <main className="wrap">
        <Routes>
          {sichtbar.map(b => <Route key={b.pfad} path={b.pfad} element={b.seite} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
