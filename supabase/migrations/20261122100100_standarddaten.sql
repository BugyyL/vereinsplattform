-- Standard-Stammdaten. Alles lässt sich später im Admin-Bereich anpassen.

insert into public.konten (name, typ, sortierung) values
  ('Girokonto', 'bank', 1),
  ('Barkasse', 'kasse', 2),
  ('PayPal', 'paypal', 3);

insert into public.kategorien (nummer, name, art) values
  ('E10', 'Mitgliedsbeiträge',   'E'),
  ('E20', 'Getränkeverkauf',     'E'),
  ('E21', 'Speisenverkauf',      'E'),
  ('E30', 'Eintritt',            'E'),
  ('E40', 'Spenden',             'E'),
  ('E50', 'Sponsoring',          'E'),
  ('E60', 'Zuschüsse',           'E'),
  ('E90', 'Sonstige Einnahmen',  'E'),
  ('A10', 'Getränkeeinkauf',     'A'),
  ('A11', 'Speiseneinkauf',      'A'),
  ('A20', 'Musik & Band',        'A'),
  ('A30', 'Zelt & Miete',        'A'),
  ('A40', 'GEMA',                'A'),
  ('A50', 'Versicherungen',      'A'),
  ('A60', 'Deko & Material',     'A'),
  ('A70', 'Technik & Strom',     'A'),
  ('A80', 'Werbung & Druck',     'A'),
  ('A85', 'Bankgebühren',        'A'),
  ('A90', 'Anschaffungen',       'A'),
  ('A99', 'Sonstige Ausgaben',   'A');

insert into public.veranstaltungen (typ, jahr) values
  ('Allgemein', null),
  ('Kirmes', 2026),
  ('Osterfeuer', 2026);

insert into public.lagerorte (name) values
  ('Container 1'), ('Container 2'), ('Gemeindehaus Keller');
