-- Proefnotities volgens SDEN (het bestaande proefformulier) of WSET (niveau 3), zie src/tasting.ts.
-- Bestaande notities zijn SDEN. Velden die beide methoden hebben, delen een kolom; de toegestane waarden verschillen per methode.
ALTER TABLE notes ADD COLUMN method TEXT NOT NULL DEFAULT 'sden';   -- sden / wset

-- Alleen WSET. nose_aromas en palate_aromas bevatten bij WSET alle aroma's samen (voor zoeken, delen en de wijnkelder).
ALTER TABLE notes ADD COLUMN nose_primary TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN nose_secondary TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN nose_tertiary TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN palate_primary TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN palate_secondary TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN palate_tertiary TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN mousse TEXT;                           -- verfijnd / romig / hard
ALTER TABLE notes ADD COLUMN readiness TEXT;                        -- drinkrijpheid
