// Server-Funktion für die Benutzerverwaltung (nur für Admins).
// Legt Logins mit Benutzername + Startpasswort an, setzt Passwörter zurück,
// ändert Rollen und sperrt/entsperrt Nutzer.
//
// Login-Konten brauchen intern eine E-Mail-Adresse. Wir bilden den
// Benutzernamen auf <benutzername>@<LOGIN_DOMAIN> ab. An diese Adressen
// wird nie eine Mail geschickt.
//
// Bewusst ohne externe Bibliotheken: nur Aufrufe der Supabase-Schnittstellen.

const LOGIN_DOMAIN = Deno.env.get("LOGIN_DOMAIN") ?? "nutzer.vereinsplattform.invalid";
const ROLLEN = ["admin", "kassenwart", "vorstand", "kassenpruefer", "jugendorga", "helfer"];
const URL = Deno.env.get("SUPABASE_URL")!;
// Alter Schlüssel (service_role, JWT) oder neuer Secret Key (sb_secret_…)
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
  (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? ""; } catch { return ""; } })();

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const antwort = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fehler = (meldung: string, status = 400) => antwort({ fehler: meldung }, status);

// Neue sb_-Schlüssel sind keine JWTs und gehören nur in den apikey-Header
const dienst: Record<string, string> = KEY.startsWith("sb_")
  ? { apikey: KEY, "Content-Type": "application/json" }
  : { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function api(pfad: string, init: RequestInit = {}) {
  const r = await fetch(`${URL}${pfad}`, { ...init, headers: { ...dienst, ...(init.headers ?? {}) } });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(data?.msg ?? data?.message ?? data?.error_description ?? `Fehler ${r.status}`);
  return data;
}
const profil = (filter: string, felder = "id,rolle,aktiv") => api(`/rest/v1/profile?select=${felder}&${filter}`);
const profilSetzen = (id: string, werte: Record<string, unknown>) =>
  api(`/rest/v1/profile?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(werte) });
const kontoSetzen = (id: string, werte: Record<string, unknown>) =>
  api(`/auth/v1/admin/users/${id}`, { method: "PUT", body: JSON.stringify(werte) });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fehler("Nur POST erlaubt", 405);

  try {
    // Aufrufer prüfen
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const wer = await fetch(`${URL}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${token}` } });
    if (!wer.ok) return fehler("Nicht angemeldet", 401);
    const { id: ichId } = await wer.json();
    const [ich] = await profil(`id=eq.${ichId}`);
    if (!ich || ich.rolle !== "admin" || !ich.aktiv) return fehler("Nur Admins dürfen Nutzer verwalten", 403);

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return fehler("Ungültige Anfrage"); }
    const aktion = String(body.aktion ?? "");
    const passwortOk = (p: unknown) => typeof p === "string" && p.length >= 8;
    const andereAdmins = async (ohne: string) =>
      (await profil(`rolle=eq.admin&aktiv=eq.true&id=neq.${ohne}`, "id")).length;

    if (aktion === "anlegen") {
      const benutzername = String(body.benutzername ?? "").trim().toLowerCase();
      const anzeigename = String(body.anzeigename ?? "").trim();
      const rolle = String(body.rolle ?? "helfer");
      if (!/^[a-z0-9._-]{3,30}$/.test(benutzername))
        return fehler("Benutzername: 3–30 Zeichen, nur Kleinbuchstaben, Ziffern, Punkt, Bindestrich, Unterstrich");
      if (!anzeigename) return fehler("Bitte einen Namen angeben");
      if (!ROLLEN.includes(rolle)) return fehler("Unbekannte Rolle");
      if (!passwortOk(body.passwort)) return fehler("Das Startpasswort braucht mindestens 8 Zeichen");
      if ((await profil(`benutzername=eq.${encodeURIComponent(benutzername)}`, "id")).length)
        return fehler("Diesen Benutzernamen gibt es schon");

      const neu = await api("/auth/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          email: `${benutzername}@${LOGIN_DOMAIN}`,
          password: body.passwort,
          email_confirm: true,
          user_metadata: { anzeigename, rolle },
        }),
      });
      return antwort({ ok: true, id: neu.id });
    }

    const id = String(body.id ?? "");
    if (!/^[0-9a-f-]{36}$/.test(id)) return fehler("Nutzer fehlt");
    const [ziel] = await profil(`id=eq.${id}`);
    if (!ziel) return fehler("Nutzer nicht gefunden", 404);

    if (aktion === "passwort_zuruecksetzen") {
      if (!passwortOk(body.passwort)) return fehler("Das neue Passwort braucht mindestens 8 Zeichen");
      await kontoSetzen(id, { password: body.passwort });
      await profilSetzen(id, { passwort_aendern: true });
      return antwort({ ok: true });
    }

    if (aktion === "rolle") {
      const rolle = String(body.rolle ?? "");
      if (!ROLLEN.includes(rolle)) return fehler("Unbekannte Rolle");
      if (ziel.rolle === "admin" && rolle !== "admin" && (await andereAdmins(id)) === 0)
        return fehler("Es muss mindestens ein aktiver Admin bleiben");
      await profilSetzen(id, { rolle });
      return antwort({ ok: true });
    }

    if (aktion === "aktiv") {
      const aktiv = Boolean(body.aktiv);
      if (!aktiv && ziel.rolle === "admin" && (await andereAdmins(id)) === 0)
        return fehler("Es muss mindestens ein aktiver Admin bleiben");
      await kontoSetzen(id, { ban_duration: aktiv ? "none" : "876000h" });
      await profilSetzen(id, { aktiv });
      return antwort({ ok: true });
    }

    if (aktion === "anzeigename") {
      const anzeigename = String(body.anzeigename ?? "").trim();
      if (!anzeigename) return fehler("Bitte einen Namen angeben");
      await profilSetzen(id, { anzeigename });
      return antwort({ ok: true });
    }

    return fehler("Unbekannte Aktion");
  } catch (e) {
    return fehler(e instanceof Error ? e.message : "Unbekannter Fehler", 500);
  }
});
