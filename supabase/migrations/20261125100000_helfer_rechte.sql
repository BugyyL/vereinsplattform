-- =====================================================================
-- Helfer-Rechte nachgeschärft (Entscheidung 2026-11-25)
--
-- Helfer dürfen: Belege hochladen (und ihre eigenen sehen),
-- die Inventarliste ansehen und allgemeine Dokumente lesen.
-- Keine Finanzzahlen – auch nicht die Anfangsbestände der Konten,
-- die bisher für jeden angemeldeten Nutzer abrufbar waren.
-- =====================================================================

drop policy lesen on public.konten;
create policy lesen on public.konten for select to authenticated using (public.sieht_finanzen());
