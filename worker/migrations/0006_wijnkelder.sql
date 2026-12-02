-- Koppeling met de wijnkelder-app (alleen voor gebruikers in CELLAR_USERS, zie src/cellar.ts).

-- Van welke kelderwijn komt deze fles? (NULL = gewoon in Wijnnotities toegevoegd)
ALTER TABLE wines ADD COLUMN cellar_wine_id TEXT;
CREATE INDEX idx_wines_cellar ON wines (cellar_wine_id);

-- Overgezette proefnotitie uit de wijnkelder; voorkomt dubbel overzetten.
ALTER TABLE notes ADD COLUMN cellar_tasting_id TEXT;
CREATE UNIQUE INDEX idx_notes_cellar_tasting ON notes (cellar_tasting_id) WHERE cellar_tasting_id IS NOT NULL;

-- Eén koppeling per gebruiker en per wijnkelderaccount. De toegangssleutel staat versleuteld (AES-GCM) opgeslagen.
CREATE TABLE cellar_links (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  cellar_user_id TEXT NOT NULL UNIQUE,
  cellar_user_name TEXT NOT NULL,
  token_enc TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  imported_at INTEGER
);

-- Openstaande koppelaanvragen (10 minuten geldig): state + PKCE-verifier blijven op de server.
CREATE TABLE cellar_link_requests (
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
