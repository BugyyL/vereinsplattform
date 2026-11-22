import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const LOGIN_DOMAIN = (import.meta.env.VITE_LOGIN_DOMAIN as string) || 'nutzer.vereinsplattform.invalid';
export const konfiguriert = Boolean(url && key);

export const sb = createClient(url || 'http://localhost', key || 'fehlt', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Fehlermeldungen der Datenbank verständlich machen */
export function meldung(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (m.includes('Invalid login credentials')) return 'Benutzername oder Passwort falsch';
  if (m.includes('User is banned')) return 'Dieser Zugang ist gesperrt';
  if (m.includes('row-level security')) return 'Dafür fehlen dir die Rechte';
  if (m.includes('duplicate key')) return 'Diesen Eintrag gibt es schon';
  if (m.includes('Password should be')) return 'Das Passwort ist zu schwach (mindestens 8 Zeichen)';
  if (m.includes('New password should be different')) return 'Das neue Passwort muss sich vom alten unterscheiden';
  return m;
}

/** Aufruf der Server-Funktion zur Benutzerverwaltung */
export async function adminNutzer(body: Record<string, unknown>) {
  const { data, error } = await sb.functions.invoke('admin-nutzer', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const txt = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(txt?.fehler ?? error.message);
  }
  return data;
}

/** Signierter Link zu einer privaten Datei (60 Sekunden gültig) */
export async function dateiOeffnen(bucket: string, pfad: string) {
  const fenster = window.open('', '_blank');
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(pfad, 60);
  if (error || !data) {
    fenster?.close();
    throw error ?? new Error('Datei nicht gefunden');
  }
  if (fenster) fenster.location.href = data.signedUrl;
  else window.location.href = data.signedUrl;
}

export async function sha256(file: File) {
  const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function dateiEndung(name: string) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name);
  return m ? m[1].toLowerCase() : 'bin';
}

/** Ergebnis einer Abfrage auspacken, Fehler werfen */
export async function q<T>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}
