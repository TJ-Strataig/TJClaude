-- Achternaam bij registratie. In de app wordt alleen de voornaam (users.name) getoond;
-- de achternaam ziet alleen de beheerder (goedkeuren). Leeg voor Angela, Dorien en Tije.
ALTER TABLE users ADD COLUMN last_name TEXT;
