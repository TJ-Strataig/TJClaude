-- Privé: 1 = alleen zichtbaar voor de maker. Standaard 0 = gedeeld met alle gebruikers.
ALTER TABLE wines ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notes ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;
