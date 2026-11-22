import { useState, type FormEvent } from 'react';
import { LOGIN_DOMAIN, meldung, sb } from '../lib/supabase';

export default function Anmeldung() {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  const senden = async (e: FormEvent) => {
    e.preventDefault();
    setFehler('');
    setLaeuft(true);
    const benutzer = name.trim().toLowerCase();
    const { error } = await sb.auth.signInWithPassword({ email: `${benutzer}@${LOGIN_DOMAIN}`, password: pw });
    setLaeuft(false);
    if (error) setFehler(meldung(error));
  };

  return (
    <div className="anmeldung">
      <div className="karte">
        <h2>Anmelden</h2>
        <p className="note">Kirmesgesellschaft Klettbach/Schellroda · Vereinsplattform</p>
        <form onSubmit={senden}>
          <label className="feld"><span>Benutzername</span>
            <input autoComplete="username" autoCapitalize="none" spellCheck={false} value={name} onChange={e => setName(e.target.value)} required />
          </label>
          <label className="feld"><span>Passwort</span>
            <input type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} required />
          </label>
          {fehler && <p className="fehlertext" role="alert">{fehler}</p>}
          <button className="pri" disabled={laeuft}>{laeuft ? 'Anmelden …' : 'Anmelden'}</button>
          <p className="note">Passwort vergessen? Der Admin kann es zurücksetzen.</p>
        </form>
      </div>
    </div>
  );
}
