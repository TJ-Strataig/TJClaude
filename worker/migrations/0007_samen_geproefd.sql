-- Samen geproefd: één notitie voor meerdere personen.
-- co_tasters: app-gebruikers (ids) die mee proefden; guests: namen van personen zonder account.
ALTER TABLE notes ADD COLUMN co_tasters TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN guests TEXT NOT NULL DEFAULT '[]';
