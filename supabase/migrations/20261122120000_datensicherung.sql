-- =====================================================================
-- Datensicherung (siehe docs/Datensicherungskonzept.md)
--
--  * Rolle "sicherung": liest alles, schreibt nur ins Sicherungsprotokoll.
--    Sie ist zunächst ohne Login angelegt und wird im SQL Editor mit
--      alter role sicherung with login password '<langes Zufallspasswort>';
--    aktiviert (Zugang nur als GitHub-Secret DB_URL im privaten Sicherungs-Repo).
--  * Sicherungsprotokoll: jeder Lauf (Sicherung, Wiederherstellungstest,
--    Jahresarchiv) hinterlässt einen unveränderbaren Eintrag.
--  * Login-Konten werden über eine eng begrenzte Funktion exportiert,
--    die nur die Rolle "sicherung" aufrufen darf.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rolle "sicherung"
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'sicherung') then
    create role sicherung nologin bypassrls;
  end if;
end $$;

grant usage on schema public to sicherung;
grant select on all tables in schema public to sicherung;
grant select on all sequences in schema public to sicherung;
alter default privileges in schema public grant select on tables to sicherung;
alter default privileges in schema public grant select on sequences to sicherung;

-- Dateiliste des Speichers (Name, Besitzer, Typ, Größe) – nur lesen
grant usage on schema storage to sicherung;
grant select on storage.buckets, storage.objects to sicherung;

-- ---------------------------------------------------------------------
-- Sicherungsprotokoll
-- ---------------------------------------------------------------------
create table public.sicherungslaeufe (
  id           bigserial primary key,
  art          text not null check (art in ('sicherung','wiederherstellungstest','jahresarchiv')),
  zeitpunkt    timestamptz not null default now(),
  erfolgreich  boolean not null,
  meldung      text,             -- Kurzfassung für die Oberfläche
  details      jsonb,            -- z. B. Zeilenzahlen, Geldbestand, Ablageort, Jahr
  lauf_url     text              -- Link zum GitHub-Actions-Lauf
);
create index on public.sicherungslaeufe (art, zeitpunkt desc);

-- Einträge sind unveränderbar
create function public.sicherungslauf_schutz() returns trigger
language plpgsql as $$
begin
  raise exception 'Einträge im Sicherungsprotokoll können nicht geändert oder gelöscht werden';
end $$;
create trigger sicherungslauf_schutz before update or delete on public.sicherungslaeufe
  for each row execute function public.sicherungslauf_schutz();

alter table public.sicherungslaeufe enable row level security;
create policy lesen on public.sicherungslaeufe for select to authenticated using (public.sieht_finanzen());

revoke insert, update, delete on public.sicherungslaeufe from authenticated;
grant insert on public.sicherungslaeufe to sicherung;
grant usage on sequence public.sicherungslaeufe_id_seq to sicherung;

-- ---------------------------------------------------------------------
-- Login-Konten exportieren (Passwort-Hashes, damit nach einer
-- Wiederherstellung jeder mit seinem bisherigen Passwort anmelden kann)
-- ---------------------------------------------------------------------
create function public.sicherung_login_konten() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'users', coalesce((select jsonb_agg(to_jsonb(u) order by u.created_at) from (
      select id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
             banned_until, raw_app_meta_data, raw_user_meta_data, is_sso_user, is_anonymous,
             created_at, updated_at, last_sign_in_at
        from auth.users) u), '[]'::jsonb),
    'identities', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from (
      select id, provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at
        from auth.identities) i), '[]'::jsonb)
  )
$$;
revoke execute on function public.sicherung_login_konten() from public, anon, authenticated;
grant execute on function public.sicherung_login_konten() to sicherung;
