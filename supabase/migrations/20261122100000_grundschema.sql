-- =====================================================================
-- Vereinsplattform Kirmesgesellschaft Klettbach/Schellroda
-- Grundschema: Nutzer & Rollen, Finanzen, Belege, Inventar, Dokumente,
-- Festschreibung, Änderungsprotokoll, Speicher-Rechte.
--
-- Leitlinien (siehe Obsidian: Technik – GoBD & Aufbewahrung)
--  * Beträge immer in Cent (bigint), nie als Kommazahl
--  * Buchungen werden nie geändert oder gelöscht, nur storniert
--  * Gebuchte Belege sind unveränderbar
--  * Rechte werden in der Datenbank geprüft (Row Level Security),
--    nicht nur in der Oberfläche
-- =====================================================================

-- ---------------------------------------------------------------------
-- Einstellungen
-- ---------------------------------------------------------------------
create table public.einstellungen (
  schluessel text primary key,
  wert       jsonb not null
);
insert into public.einstellungen values
  ('vereinsname',          '"Kirmesgesellschaft Klettbach/Schellroda"'),
  ('buchhaltung_ab_jahr',  '2026');

-- ---------------------------------------------------------------------
-- Nutzer & Rollen
-- ---------------------------------------------------------------------
create table public.profile (
  id                    uuid primary key references auth.users(id) on delete cascade,
  benutzername          text not null unique check (benutzername ~ '^[a-z0-9._-]{3,30}$'),
  anzeigename           text not null,
  rolle                 text not null default 'helfer'
                        check (rolle in ('admin','kassenwart','vorstand','kassenpruefer','helfer')),
  passwort_aendern      boolean not null default true,
  aktiv                 boolean not null default true,
  erstellt_am           timestamptz not null default now()
);

-- Rolle des angemeldeten Nutzers (nur aktive Nutzer haben eine Rolle)
create function public.meine_rolle() returns text
language sql stable security definer set search_path = public as $$
  select rolle from public.profile where id = auth.uid() and aktiv
$$;

create function public.hat_rolle(variadic rollen text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meine_rolle() = any(rollen), false)
$$;

-- Darf Finanzdaten sehen
create function public.sieht_finanzen() returns boolean
language sql stable as $$
  select public.hat_rolle('admin','kassenwart','vorstand','kassenpruefer')
$$;

-- Profil automatisch anlegen, wenn ein Login-Konto erstellt wird.
-- Benutzername = Teil der Login-Adresse vor dem @
create function public.neues_konto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profile (id, benutzername, anzeigename, rolle)
  values (
    new.id,
    lower(split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'anzeigename', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'rolle', 'helfer')
  );
  return new;
end $$;

create trigger auth_neues_konto
  after insert on auth.users
  for each row execute function public.neues_konto();

-- Nach dem ersten Login: Passwort wurde geändert
create function public.passwort_geaendert() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('vp.intern', '1', true);
  update public.profile set passwort_aendern = false where id = auth.uid();
  perform set_config('vp.intern', '0', true);
end $$;

-- Nutzer dürfen ihr eigenes Profil nicht selbst hochstufen:
-- Änderungen an Rolle/Aktiv nur durch Admin (oder Server-Funktion)
create function public.profil_schutz() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not public.hat_rolle('admin')
     and coalesce(current_setting('vp.intern', true), '') <> '1' then
    if new.rolle is distinct from old.rolle
       or new.aktiv is distinct from old.aktiv
       or new.benutzername is distinct from old.benutzername
       or new.passwort_aendern is distinct from old.passwort_aendern then
      raise exception 'Nur Admins dürfen Rolle, Status und Benutzername ändern';
    end if;
  end if;
  return new;
end $$;
create trigger profil_schutz before update on public.profile
  for each row execute function public.profil_schutz();

-- ---------------------------------------------------------------------
-- Stammdaten Finanzen
-- ---------------------------------------------------------------------
create table public.konten (
  id                serial primary key,
  name              text not null unique,
  typ               text not null check (typ in ('bank','kasse','paypal','sonstiges')),
  anfangsbestand    bigint not null default 0,   -- Cent, Stand 1.1. des Startjahres
  aktiv             boolean not null default true,
  sortierung        int not null default 0
);

create table public.kategorien (
  id          serial primary key,
  nummer      text,
  name        text not null,
  art         text not null check (art in ('E','A')),   -- Einnahme / Ausgabe
  sphaere     text check (sphaere in ('ideell','vermoegensverwaltung','zweckbetrieb','wirtschaftlich')),
  aktiv       boolean not null default true,
  unique (name, art)
);

-- Veranstaltungen (Projekte): "Kirmes 2026", "Osterfeuer 2026", "Allgemein"
create table public.veranstaltungen (
  id      serial primary key,
  typ     text not null,                 -- z. B. Kirmes, Osterfeuer, Allgemein
  jahr    int,                           -- null = jahresübergreifend (Allgemein)
  name    text generated always as (case when jahr is null then typ else typ || ' ' || jahr end) stored,
  von     date,
  bis     date,
  aktiv   boolean not null default true,
  unique (typ, jahr)
);

-- ---------------------------------------------------------------------
-- Festschreibung
-- ---------------------------------------------------------------------
create table public.festschreibungen (
  id     serial primary key,
  bis    date not null,
  am     timestamptz not null default now(),
  von    uuid references public.profile(id) default auth.uid()
);

create function public.festgeschrieben_bis() returns date
language sql stable security definer set search_path = public as $$
  select coalesce(max(bis), date '1900-01-01') from public.festschreibungen
$$;

create function public.festschreibung_pruefen() returns trigger
language plpgsql as $$
begin
  if new.bis <= public.festgeschrieben_bis() then
    raise exception 'Bis % ist bereits festgeschrieben', to_char(public.festgeschrieben_bis(), 'DD.MM.YYYY');
  end if;
  if new.bis >= date_trunc('month', current_date)::date then
    raise exception 'Nur abgeschlossene Monate können festgeschrieben werden';
  end if;
  return new;
end $$;
create trigger festschreibung_pruefen before insert on public.festschreibungen
  for each row execute function public.festschreibung_pruefen();

-- ---------------------------------------------------------------------
-- Belege
-- ---------------------------------------------------------------------
create table public.belege (
  id                uuid primary key default gen_random_uuid(),
  belegnr           text unique,                       -- wird beim Buchen vergeben: 2026-001
  datum             date not null,
  betrag            bigint not null check (betrag > 0), -- Cent
  partner           text not null,                     -- Lieferant / Zahler
  zweck             text,
  datei_pfad        text,                              -- Pfad im Speicher-Bucket "belege"
  datei_name        text,
  datei_hash        text,                              -- SHA-256 der Originaldatei
  eigenbeleg        boolean not null default false,
  status            text not null default 'hochgeladen'
                    check (status in ('hochgeladen','geprueft','gebucht','abgelehnt')),
  ablehnungsgrund   text,
  veranstaltung_id  int references public.veranstaltungen(id),
  hochgeladen_von   uuid references public.profile(id) default auth.uid(),
  hochgeladen_am    timestamptz not null default now(),
  geprueft_von      uuid references public.profile(id),
  geprueft_am       timestamptz
);

create function public.beleg_regeln() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'gebucht' then
      raise exception 'Gebuchte Belege können nicht gelöscht werden';
    end if;
    return old;
  end if;

  if old.status = 'gebucht' then
    raise exception 'Gebuchte Belege sind unveränderbar';
  end if;

  if new.status = 'gebucht' and coalesce(current_setting('vp.intern', true), '') <> '1' then
    raise exception 'Belege werden durch eine Buchung auf "gebucht" gesetzt';
  end if;

  if new.status = 'abgelehnt' and coalesce(trim(new.ablehnungsgrund), '') = '' then
    raise exception 'Bitte einen Ablehnungsgrund angeben';
  end if;

  if new.status = 'geprueft' and old.status <> 'geprueft' then
    new.geprueft_von := auth.uid();
    new.geprueft_am  := now();
  end if;

  -- Datei und Hash nach dem Hochladen nicht mehr austauschbar
  if old.datei_pfad is not null and new.datei_pfad is distinct from old.datei_pfad then
    raise exception 'Die Belegdatei kann nicht ersetzt werden';
  end if;
  return new;
end $$;
create trigger beleg_regeln before update or delete on public.belege
  for each row execute function public.beleg_regeln();

-- ---------------------------------------------------------------------
-- Buchungen
-- ---------------------------------------------------------------------
create table public.buchungen (
  id                bigserial primary key,
  datum             date not null,
  betrag            bigint not null check (betrag > 0),          -- Cent
  art               text not null check (art in ('E','A','U')),  -- Einnahme, Ausgabe, Umbuchung
  konto_id          int not null references public.konten(id),
  gegenkonto_id     int references public.konten(id),            -- nur bei Umbuchung
  kategorie_id      int references public.kategorien(id),        -- nur bei E/A
  veranstaltung_id  int references public.veranstaltungen(id),
  beleg_id          uuid references public.belege(id),
  text              text not null,
  storno_von        bigint unique references public.buchungen(id),
  storniert         boolean not null default false,
  erstellt_von      uuid references public.profile(id) default auth.uid(),
  erstellt_am       timestamptz not null default now(),
  check ((art = 'U') = (gegenkonto_id is not null)),
  check ((art = 'U') = (kategorie_id is null)),
  check (gegenkonto_id is null or gegenkonto_id <> konto_id)
);
create index on public.buchungen (datum);
create index on public.buchungen (veranstaltung_id);
create index on public.buchungen (beleg_id);

-- Vor dem Anlegen: Festschreibung, Stornologik, Kategorie passend zur Art
create function public.buchung_vor_anlage() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o public.buchungen;
  k public.kategorien;
begin
  if new.storno_von is not null then
    select * into o from public.buchungen where id = new.storno_von for update;
    if not found then raise exception 'Zu stornierende Buchung nicht gefunden'; end if;
    if o.storno_von is not null then raise exception 'Eine Stornobuchung kann nicht storniert werden'; end if;
    if o.storniert then raise exception 'Buchung ist bereits storniert'; end if;
    -- Storno übernimmt alle Werte der Originalbuchung, Datum = heute
    new.datum            := current_date;
    new.betrag           := o.betrag;
    new.art              := o.art;
    new.konto_id         := o.konto_id;
    new.gegenkonto_id    := o.gegenkonto_id;
    new.kategorie_id     := o.kategorie_id;
    new.veranstaltung_id := o.veranstaltung_id;
    new.beleg_id         := o.beleg_id;
    new.text             := 'Storno: ' || o.text;
  end if;

  if new.datum <= public.festgeschrieben_bis() then
    raise exception 'Der Zeitraum bis % ist festgeschrieben', to_char(public.festgeschrieben_bis(), 'DD.MM.YYYY');
  end if;

  if new.datum < make_date((select (wert)::int from public.einstellungen where schluessel = 'buchhaltung_ab_jahr'), 1, 1) then
    raise exception 'Buchungen sind erst ab dem Startjahr möglich. Vorjahre bitte als Jahresübersicht erfassen';
  end if;

  if new.kategorie_id is not null then
    select * into k from public.kategorien where id = new.kategorie_id;
    if k.art <> new.art then raise exception 'Kategorie "%" passt nicht zur Buchungsart', k.name; end if;
  end if;

  new.storniert := false;
  new.erstellt_von := coalesce(auth.uid(), new.erstellt_von);
  new.erstellt_am := now();
  return new;
end $$;
create trigger buchung_vor_anlage before insert on public.buchungen
  for each row execute function public.buchung_vor_anlage();

-- Nach dem Anlegen: Original als storniert markieren, Beleg auf gebucht setzen,
-- Barkasse darf nicht negativ werden
create function public.buchung_nach_anlage() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  jahr int := extract(year from new.datum);
  nr   text;
begin
  perform set_config('vp.intern', '1', true);

  if new.storno_von is not null then
    update public.buchungen set storniert = true where id = new.storno_von;
  elsif new.beleg_id is not null then
    if exists (select 1 from public.belege where id = new.beleg_id and status = 'abgelehnt') then
      raise exception 'Abgelehnte Belege können nicht gebucht werden';
    end if;
    select jahr || '-' || lpad((coalesce(max(split_part(belegnr, '-', 2)::int), 0) + 1)::text, 3, '0')
      into nr from public.belege where belegnr like jahr || '-%';
    update public.belege
       set status = 'gebucht', belegnr = coalesce(belegnr, nr)
     where id = new.beleg_id and status <> 'gebucht';
  end if;

  perform set_config('vp.intern', '0', true);

  if exists (
    select 1 from public.v_kontostaende s
      join public.konten k on k.id = s.konto_id
     where k.typ = 'kasse' and s.stand < 0
       and s.konto_id in (new.konto_id, new.gegenkonto_id)
  ) then
    raise exception 'Die Barkasse darf nicht ins Minus gehen';
  end if;
  return new;
end $$;

-- Buchungen sind unveränderbar (außer dem Storno-Kennzeichen) und nie löschbar
create function public.buchung_schutz() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Buchungen können nicht gelöscht werden. Bitte stornieren';
  end if;
  if (to_jsonb(new) - 'storniert') <> (to_jsonb(old) - 'storniert')
     or (old.storniert and not new.storniert) then
    raise exception 'Buchungen können nicht geändert werden. Bitte stornieren und neu buchen';
  end if;
  if new.storniert and not old.storniert and coalesce(current_setting('vp.intern', true), '') <> '1' then
    raise exception 'Stornieren nur über eine Stornobuchung';
  end if;
  return new;
end $$;
create trigger buchung_schutz before update or delete on public.buchungen
  for each row execute function public.buchung_schutz();

-- ---------------------------------------------------------------------
-- Vorjahre: Finanzübersicht als Jahressummen je Veranstaltung und Kategorie
-- ---------------------------------------------------------------------
create table public.jahressummen (
  id                serial primary key,
  jahr              int not null,
  veranstaltung_id  int references public.veranstaltungen(id),
  kategorie_id      int not null references public.kategorien(id),
  betrag            bigint not null check (betrag >= 0),   -- Cent
  notiz             text,
  unique nulls not distinct (jahr, veranstaltung_id, kategorie_id)
);

create function public.jahressumme_pruefen() returns trigger
language plpgsql as $$
begin
  if new.jahr >= (select (wert)::int from public.einstellungen where schluessel = 'buchhaltung_ab_jahr') then
    raise exception 'Ab dem Startjahr werden Einzelbuchungen erfasst, keine Jahressummen';
  end if;
  if new.jahr < 2019 then
    raise exception 'Der Verein wurde 2019 gegründet';
  end if;
  return new;
end $$;
create trigger jahressumme_pruefen before insert or update on public.jahressummen
  for each row execute function public.jahressumme_pruefen();

-- ---------------------------------------------------------------------
-- Inventar
-- ---------------------------------------------------------------------
create table public.lagerorte (
  id    serial primary key,
  name  text not null unique,
  beschreibung text,
  aktiv boolean not null default true
);

create table public.inventar (
  id                 serial primary key,
  name               text not null,
  kategorie          text not null,
  menge              numeric not null default 1 check (menge >= 0),
  einheit            text not null default 'Stk',
  lagerort_id        int references public.lagerorte(id),
  zustand            text not null default 'gut',
  mindestbestand     numeric,
  anschaffung_datum  date,
  anschaffung_wert   bigint,                    -- Cent
  beleg_id           uuid references public.belege(id),
  foto_pfad          text,
  notiz              text,
  aktiv              boolean not null default true,
  erstellt_am        timestamptz not null default now()
);

create table public.ausleihen (
  id           serial primary key,
  inventar_id  int not null references public.inventar(id),
  menge        numeric not null default 1 check (menge > 0),
  an_person    text not null,
  von          date not null default current_date,
  zurueck_am   date,
  notiz        text,
  erfasst_von  uuid references public.profile(id) default auth.uid()
);

-- ---------------------------------------------------------------------
-- Dokumente
-- ---------------------------------------------------------------------
create table public.dokumente (
  id              uuid primary key default gen_random_uuid(),
  titel           text not null,
  kategorie       text not null,
  datum           date,
  gueltig_bis     date,
  sichtbarkeit    text not null default 'alle' check (sichtbarkeit in ('alle','vorstand')),
  datei_pfad      text,
  datei_name      text,
  hochgeladen_von uuid references public.profile(id) default auth.uid(),
  hochgeladen_am  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Änderungsprotokoll
-- ---------------------------------------------------------------------
create table public.protokoll (
  id          bigserial primary key,
  zeitpunkt   timestamptz not null default now(),
  nutzer_id   uuid,
  tabelle     text not null,
  datensatz   text,
  aktion      text not null,
  alt         jsonb,
  neu         jsonb
);
create index on public.protokoll (zeitpunkt desc);

create function public.protokollieren() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.protokoll (nutzer_id, tabelle, datensatz, aktion, alt, neu)
  values (
    auth.uid(), tg_table_name, r->>'id', tg_op,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profile','konten','kategorien','veranstaltungen','festschreibungen','belege',
                           'buchungen','jahressummen','lagerorte','inventar','ausleihen','dokumente','einstellungen']
  loop
    execute format('create trigger protokoll after insert or update or delete on public.%I
                    for each row execute function public.protokollieren()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Auswertungs-Sichten (security_invoker: es gelten die Rechte des Nutzers)
-- ---------------------------------------------------------------------

-- Wirkung jeder Buchung auf die Konten (Umbuchung = zwei Bewegungen,
-- Storno = umgekehrtes Vorzeichen)
create view public.v_kontobewegungen with (security_invoker = true) as
  select b.id as buchung_id, b.datum, b.konto_id,
         (case b.art when 'E' then b.betrag else -b.betrag end)
         * (case when b.storno_von is null then 1 else -1 end) as betrag
    from public.buchungen b
  union all
  select b.id, b.datum, b.gegenkonto_id,
         b.betrag * (case when b.storno_von is null then 1 else -1 end)
    from public.buchungen b where b.art = 'U';

create view public.v_kontostaende with (security_invoker = true) as
  select k.id as konto_id, k.name, k.typ, k.anfangsbestand,
         k.anfangsbestand + coalesce(sum(m.betrag), 0) as stand
    from public.konten k
    left join public.v_kontobewegungen m on m.konto_id = k.id
   group by k.id;

-- Erfolgswirksame Beträge je Jahr / Veranstaltung / Kategorie,
-- aus Vorjahres-Summen und Einzelbuchungen zusammengeführt
create view public.v_finanzen with (security_invoker = true) as
  select j.jahr, j.veranstaltung_id, j.kategorie_id, k.art, j.betrag, 'vorjahr'::text as quelle
    from public.jahressummen j join public.kategorien k on k.id = j.kategorie_id
  union all
  select extract(year from b.datum)::int, b.veranstaltung_id, b.kategorie_id, b.art,
         b.betrag * (case when b.storno_von is null then 1 else -1 end), 'buchung'
    from public.buchungen b where b.art in ('E','A');

create trigger buchung_nach_anlage after insert on public.buchungen
  for each row execute function public.buchung_nach_anlage();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.einstellungen    enable row level security;
alter table public.profile          enable row level security;
alter table public.konten           enable row level security;
alter table public.kategorien       enable row level security;
alter table public.veranstaltungen  enable row level security;
alter table public.festschreibungen enable row level security;
alter table public.belege           enable row level security;
alter table public.buchungen        enable row level security;
alter table public.jahressummen     enable row level security;
alter table public.lagerorte        enable row level security;
alter table public.inventar         enable row level security;
alter table public.ausleihen        enable row level security;
alter table public.dokumente        enable row level security;
alter table public.protokoll        enable row level security;

-- Einstellungen: alle lesen, Admin ändert
create policy lesen on public.einstellungen for select to authenticated using (public.meine_rolle() is not null);
create policy admin on public.einstellungen for update to authenticated using (public.hat_rolle('admin'));

-- Profile: alle aktiven Nutzer sehen Namen; Admin ändert; jeder seinen Anzeigenamen
create policy lesen on public.profile for select to authenticated using (public.meine_rolle() is not null);
create policy admin on public.profile for update to authenticated using (public.hat_rolle('admin'));
create policy selbst on public.profile for update to authenticated using (id = auth.uid());

-- Stammdaten: alle lesen, Kassenwart/Admin pflegen (Veranstaltungen auch Vorstand)
create policy lesen on public.konten for select to authenticated using (public.meine_rolle() is not null);
create policy pflege on public.konten for insert to authenticated with check (public.hat_rolle('admin','kassenwart'));
create policy pflege_u on public.konten for update to authenticated using (public.hat_rolle('admin','kassenwart'));

create policy lesen on public.kategorien for select to authenticated using (public.meine_rolle() is not null);
create policy pflege on public.kategorien for insert to authenticated with check (public.hat_rolle('admin','kassenwart'));
create policy pflege_u on public.kategorien for update to authenticated using (public.hat_rolle('admin','kassenwart'));

create policy lesen on public.veranstaltungen for select to authenticated using (public.meine_rolle() is not null);
create policy pflege on public.veranstaltungen for insert to authenticated with check (public.hat_rolle('admin','kassenwart','vorstand'));
create policy pflege_u on public.veranstaltungen for update to authenticated using (public.hat_rolle('admin','kassenwart','vorstand'));

-- Festschreibung
create policy lesen on public.festschreibungen for select to authenticated using (public.meine_rolle() is not null);
create policy anlegen on public.festschreibungen for insert to authenticated with check (public.hat_rolle('admin','kassenwart'));

-- Belege: Finanzrollen sehen alle, Helfer nur eigene
create policy lesen on public.belege for select to authenticated
  using (public.sieht_finanzen() or hochgeladen_von = auth.uid());
create policy hochladen on public.belege for insert to authenticated
  with check (public.hat_rolle('admin','kassenwart','vorstand','helfer')
              and status = 'hochgeladen' and hochgeladen_von = auth.uid());
create policy pruefen on public.belege for update to authenticated
  using (public.hat_rolle('admin','kassenwart'));
create policy loeschen on public.belege for delete to authenticated
  using (public.hat_rolle('admin') or (hochgeladen_von = auth.uid() and status = 'hochgeladen'));

-- Buchungen: Finanzrollen lesen, Kassenwart/Admin buchen; kein Update/Delete
create policy lesen on public.buchungen for select to authenticated using (public.sieht_finanzen());
create policy buchen on public.buchungen for insert to authenticated with check (public.hat_rolle('admin','kassenwart'));

-- Vorjahre
create policy lesen on public.jahressummen for select to authenticated using (public.sieht_finanzen());
create policy pflege on public.jahressummen for insert to authenticated with check (public.hat_rolle('admin','kassenwart'));
create policy pflege_u on public.jahressummen for update to authenticated using (public.hat_rolle('admin','kassenwart'));
create policy pflege_d on public.jahressummen for delete to authenticated using (public.hat_rolle('admin','kassenwart'));

-- Inventar: alle lesen, Admin/Kassenwart/Vorstand pflegen
create policy lesen on public.lagerorte for select to authenticated using (public.meine_rolle() is not null);
create policy pflege on public.lagerorte for insert to authenticated with check (public.hat_rolle('admin','kassenwart','vorstand'));
create policy pflege_u on public.lagerorte for update to authenticated using (public.hat_rolle('admin','kassenwart','vorstand'));

create policy lesen on public.inventar for select to authenticated using (public.meine_rolle() is not null);
create policy pflege on public.inventar for insert to authenticated with check (public.hat_rolle('admin','kassenwart','vorstand'));
create policy pflege_u on public.inventar for update to authenticated using (public.hat_rolle('admin','kassenwart','vorstand'));

create policy lesen on public.ausleihen for select to authenticated using (public.meine_rolle() is not null);
create policy pflege on public.ausleihen for insert to authenticated with check (public.hat_rolle('admin','kassenwart','vorstand'));
create policy pflege_u on public.ausleihen for update to authenticated using (public.hat_rolle('admin','kassenwart','vorstand'));

-- Dokumente: "alle" für jeden, "vorstand" nicht für Helfer
create policy lesen on public.dokumente for select to authenticated
  using (public.meine_rolle() is not null and (sichtbarkeit = 'alle' or public.meine_rolle() <> 'helfer'));
create policy pflege on public.dokumente for insert to authenticated with check (public.hat_rolle('admin','vorstand'));
create policy pflege_u on public.dokumente for update to authenticated using (public.hat_rolle('admin','vorstand'));

-- Protokoll: Admin, Kassenwart, Kassenprüfer lesen; niemand schreibt direkt
create policy lesen on public.protokoll for select to authenticated using (public.hat_rolle('admin','kassenwart','kassenpruefer'));

-- Zugriffsrechte: anonyme Besucher sehen nichts
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.meine_rolle, public.hat_rolle, public.sieht_finanzen,
                          public.festgeschrieben_bis, public.passwort_geaendert to authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
revoke insert, update, delete on public.protokoll from authenticated;
revoke update, delete on public.buchungen from authenticated;

-- ---------------------------------------------------------------------
-- Datei-Speicher (privat, Zugriff nur angemeldet und nach Rolle)
-- Pfade: belege/<jahr>/<uuid>.<ext>, dokumente/<alle|vorstand>/..., inventar/...
-- Dateien werden nie gelöscht oder überschrieben (GoBD)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('belege', 'belege', false, 20971520),
       ('dokumente', 'dokumente', false, 52428800),
       ('inventar', 'inventar', false, 10485760)
on conflict (id) do nothing;

create policy "belege lesen" on storage.objects for select to authenticated
  using (bucket_id = 'belege' and (public.sieht_finanzen() or owner = auth.uid()));
create policy "belege hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'belege' and public.hat_rolle('admin','kassenwart','vorstand','helfer'));

create policy "dokumente lesen" on storage.objects for select to authenticated
  using (bucket_id = 'dokumente' and public.meine_rolle() is not null
         and ((storage.foldername(name))[1] = 'alle' or public.meine_rolle() <> 'helfer'));
create policy "dokumente hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'dokumente' and public.hat_rolle('admin','vorstand'));

create policy "inventar lesen" on storage.objects for select to authenticated
  using (bucket_id = 'inventar' and public.meine_rolle() is not null);
create policy "inventar hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'inventar' and public.hat_rolle('admin','kassenwart','vorstand'));
