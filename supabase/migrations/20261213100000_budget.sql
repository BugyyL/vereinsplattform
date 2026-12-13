-- =====================================================================
-- Budgetierung für Veranstaltungen (Entscheidung 2026-12-13)
--
--  * Admin und Kassenwart legen je Veranstaltung und Kategorie ein Budget fest
--    (Ausgaben; geplante Einnahmen optional).
--  * Alle angemeldeten Personen sehen je Veranstaltung den Gesamtstand:
--    Budget, ausgegeben (gebucht), vorgemerkt (hochgeladene, noch nicht
--    gebuchte Belege) und noch verfügbar.
--  * Vorstand, Kasse (Admin, Kassenwart, Kassenprüfer) und die neue Rolle
--    „Jugendorga“ sehen die Aufteilung nach Kategorien und den Einnahmen-Plan.
--  * Neue Rolle „jugendorga“: Rechte wie Helfer (Belege hochladen, eigene
--    Belege sehen, Inventar ansehen, allgemeine Dokumente), dazu das
--    Detail-Budget. Keine Kontostände, Buchungen oder Auswertungen.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Rolle Jugendorga
-- ---------------------------------------------------------------------
alter table public.profile drop constraint profile_rolle_check;
alter table public.profile add constraint profile_rolle_check
  check (rolle in ('admin','kassenwart','vorstand','kassenpruefer','jugendorga','helfer'));

-- Belege hochladen: Jugendorga wie Helfer
drop policy hochladen on public.belege;
create policy hochladen on public.belege for insert to authenticated
  with check (public.hat_rolle('admin','kassenwart','vorstand','jugendorga','helfer')
              and status = 'hochgeladen' and hochgeladen_von = auth.uid());
drop policy "belege hochladen" on storage.objects;
create policy "belege hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'belege' and public.hat_rolle('admin','kassenwart','vorstand','jugendorga','helfer'));

-- Dokumente: Jugendorga wie Helfer nur allgemeine (bisher: alle außer Helfer)
drop policy lesen on public.dokumente;
create policy lesen on public.dokumente for select to authenticated
  using (public.meine_rolle() is not null
         and (sichtbarkeit = 'alle' or not public.hat_rolle('helfer','jugendorga')));
drop policy "dokumente lesen" on storage.objects;
create policy "dokumente lesen" on storage.objects for select to authenticated
  using (bucket_id = 'dokumente' and public.meine_rolle() is not null
         and ((storage.foldername(name))[1] = 'alle' or not public.hat_rolle('helfer','jugendorga')));

-- Wer sieht das Budget im Detail
create function public.sieht_budget_details() returns boolean
language sql stable as $$
  select public.sieht_finanzen() or public.hat_rolle('jugendorga')
$$;

-- ---------------------------------------------------------------------
-- Budgets
-- ---------------------------------------------------------------------
create table public.budgets (
  id               serial primary key,
  veranstaltung_id int not null references public.veranstaltungen(id),
  kategorie_id     int not null references public.kategorien(id),
  betrag           bigint not null check (betrag > 0),   -- Cent
  notiz            text,
  geaendert_von    uuid references public.profile(id) default auth.uid(),
  geaendert_am     timestamptz not null default now(),
  unique (veranstaltung_id, kategorie_id)
);

create function public.budget_geaendert() returns trigger
language plpgsql as $$
begin
  new.geaendert_von := coalesce(auth.uid(), new.geaendert_von);
  new.geaendert_am  := now();
  return new;
end $$;
create trigger budget_geaendert before insert or update on public.budgets
  for each row execute function public.budget_geaendert();

create trigger protokoll after insert or update or delete on public.budgets
  for each row execute function public.protokollieren();

alter table public.budgets enable row level security;
create policy lesen on public.budgets for select to authenticated using (public.sieht_budget_details());
create policy pflege on public.budgets for insert to authenticated with check (public.hat_rolle('admin','kassenwart'));
create policy pflege_u on public.budgets for update to authenticated using (public.hat_rolle('admin','kassenwart'));
create policy pflege_d on public.budgets for delete to authenticated using (public.hat_rolle('admin','kassenwart'));

-- ---------------------------------------------------------------------
-- Stand je Veranstaltung – für ALLE angemeldeten Personen (nur Summen)
-- Ausgegeben = gebuchte Ausgaben der Veranstaltung (Stornos abgezogen)
-- Vorgemerkt = hochgeladene/geprüfte, noch nicht gebuchte Belege der Veranstaltung
-- Einnahmen-Felder nur für Personen mit Detail-Recht, sonst leer
-- ---------------------------------------------------------------------
create function public.budget_stand()
returns table (veranstaltung_id int, name text, von date, bis date, aktiv boolean,
               budget bigint, ausgegeben bigint, vorgemerkt bigint, verfuegbar bigint,
               einnahmen_plan bigint, einnahmen_ist bigint)
language sql stable security definer set search_path = public as $$
  with b as (
    select bu.veranstaltung_id,
           sum(bu.betrag) filter (where k.art = 'A') as ausgaben,
           sum(bu.betrag) filter (where k.art = 'E') as einnahmen
      from budgets bu join kategorien k on k.id = bu.kategorie_id
     group by bu.veranstaltung_id),
  ist as (
    select bk.veranstaltung_id,
           sum(case when bk.storno_von is null then bk.betrag else -bk.betrag end) filter (where bk.art = 'A') as ausgaben,
           sum(case when bk.storno_von is null then bk.betrag else -bk.betrag end) filter (where bk.art = 'E') as einnahmen
      from buchungen bk where bk.veranstaltung_id is not null
     group by bk.veranstaltung_id),
  vor as (
    select be.veranstaltung_id, sum(be.betrag) as betrag
      from belege be
     where be.veranstaltung_id is not null and be.status in ('hochgeladen','geprueft')
     group by be.veranstaltung_id)
  select v.id, v.name, v.von, v.bis, v.aktiv,
         coalesce(b.ausgaben, 0), coalesce(ist.ausgaben, 0), coalesce(vor.betrag, 0),
         coalesce(b.ausgaben, 0) - coalesce(ist.ausgaben, 0) - coalesce(vor.betrag, 0),
         case when sieht_budget_details() then coalesce(b.einnahmen, 0) end,
         case when sieht_budget_details() then coalesce(ist.einnahmen, 0) end
    from veranstaltungen v
    join b on b.veranstaltung_id = v.id
    left join ist on ist.veranstaltung_id = v.id
    left join vor on vor.veranstaltung_id = v.id
   where meine_rolle() is not null
   order by coalesce(v.von, make_date(coalesce(v.jahr, 2100), 12, 31)), v.name
$$;
revoke execute on function public.budget_stand() from public, anon;
grant execute on function public.budget_stand() to authenticated;

-- ---------------------------------------------------------------------
-- Aufteilung nach Kategorien – nur Vorstand, Kasse, Jugendorga
-- Enthält auch Kategorien ohne Budget, in denen schon gebucht wurde
-- ---------------------------------------------------------------------
create function public.budget_details(p_veranstaltung int)
returns table (kategorie_id int, nummer text, kategorie text, art text, budget bigint, ist bigint, notiz text)
language sql stable security definer set search_path = public as $$
  with ist as (
    select bk.kategorie_id, sum(case when bk.storno_von is null then bk.betrag else -bk.betrag end) as betrag
      from buchungen bk
     where bk.veranstaltung_id = p_veranstaltung and bk.art in ('E','A')
     group by bk.kategorie_id)
  select k.id, k.nummer, k.name, k.art, coalesce(bu.betrag, 0), coalesce(ist.betrag, 0), bu.notiz
    from kategorien k
    left join budgets bu on bu.kategorie_id = k.id and bu.veranstaltung_id = p_veranstaltung
    left join ist on ist.kategorie_id = k.id
   where sieht_budget_details() and (bu.id is not null or coalesce(ist.betrag, 0) <> 0)
   order by k.art desc, k.nummer nulls last, k.name
$$;
revoke execute on function public.budget_details(int) from public, anon;
grant execute on function public.budget_details(int) to authenticated;

-- Sicherungsrolle darf die neue Tabelle lesen (default privileges greifen, hier ausdrücklich)
grant select on public.budgets to sicherung;
grant select on sequence public.budgets_id_seq to sicherung;
