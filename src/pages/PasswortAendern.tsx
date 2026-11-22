import { useState, type FormEvent } from 'react';
import { meldung, sb } from '../lib/supabase';
import { useApp } from '../lib/kontext';
import { useToast } from '../components/ui';

export default function PasswortAendern({ pflicht, fertig }: { pflicht: boolean; fertig: () => void }) {
  const { profil, neuLaden, abmelden } = useApp();
  const toast = useToast();
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  const senden = async (e: FormEvent) => {
    e.preventDefault();
    setFehler('');
    if (pw1.length < 8) return setFehler('Bitte mindestens 8 Zeichen verwenden');
    if (pw1 !== pw2) return setFehler('Die beiden Passwörter stimmen nicht überein');
    setLaeuft(true);
    const { error } = await sb.auth.updateUser({ password: pw1 });
    if (error) {
      setLaeuft(false);
      return setFehler(meldung(error));
    }
    await sb.rpc('passwort_geaendert');
    await neuLaden();
    setLaeuft(false);
    toast('Passwort geändert');
    fertig();
  };

  return (
    <div className="anmeldung">
      <div className="karte">
        <h2>{pflicht ? 'Eigenes Passwort festlegen' : 'Passwort ändern'}</h2>
        <p className="note">
          {pflicht
            ? `Hallo ${profil?.anzeigename}, du meldest dich zum ersten Mal an oder dein Passwort wurde zurückgesetzt. Bitte wähle jetzt ein eigenes Passwort.`
            : 'Wähle ein neues Passwort mit mindestens 8 Zeichen.'}
        </p>
        <form onSubmit={senden}>
          <input type="text" autoComplete="username" value={profil?.benutzername ?? ''} readOnly hidden />
          <label className="feld"><span>Neues Passwort</span>
            <input type="password" autoComplete="new-password" value={pw1} onChange={e => setPw1(e.target.value)} required minLength={8} />
          </label>
          <label className="feld"><span>Neues Passwort wiederholen</span>
            <input type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} required minLength={8} />
          </label>
          {fehler && <p className="fehlertext" role="alert">{fehler}</p>}
          <button className="pri" disabled={laeuft}>{laeuft ? 'Speichern …' : 'Passwort speichern'}</button>
          {pflicht
            ? <button type="button" onClick={abmelden}>Abmelden</button>
            : <button type="button" onClick={fertig}>Abbrechen</button>}
        </form>
      </div>
    </div>
  );
}
