// Legt den ersten Admin an (einmalig nach dem Einrichten von Supabase).
// Aufruf:  node scripts/erster-admin.mjs <supabase-url> <service-role-key> <benutzername> "<Anzeigename>"
// Das Startpasswort wird ausgegeben und muss beim ersten Login geändert werden.
const [url, key, benutzer, name] = process.argv.slice(2);
if (!url || !key || !benutzer || !name) {
  console.log('Aufruf: node scripts/erster-admin.mjs <supabase-url> <service-role-key> <benutzername> "<Anzeigename>"');
  process.exit(1);
}
const domain = process.env.LOGIN_DOMAIN ?? 'nutzer.vereinsplattform.invalid';
const zeichen = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const passwort = Array.from(crypto.getRandomValues(new Uint32Array(12)), n => zeichen[n % zeichen.length]).join('');
const r = await fetch(`${url}/auth/v1/admin/users`, {
  method: 'POST',
  headers: key.startsWith('sb_')
    ? { apikey: key, 'Content-Type': 'application/json' }
    : { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: `${benutzer.toLowerCase()}@${domain}`, password: passwort, email_confirm: true,
    user_metadata: { anzeigename: name, rolle: 'admin' },
  }),
});
const data = await r.json();
if (!r.ok) { console.error('Fehler:', data.msg ?? data.message ?? JSON.stringify(data)); process.exit(1); }
console.log(`Admin angelegt.\n  Benutzername: ${benutzer.toLowerCase()}\n  Startpasswort: ${passwort}\nBeim ersten Login wirst du aufgefordert, ein eigenes Passwort zu wählen.`);
