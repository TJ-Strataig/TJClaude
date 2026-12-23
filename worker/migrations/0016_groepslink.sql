-- Uitnodigingslink voor een groep (zie src/groupLinks.ts): één link per groep, voor meer mensen te gebruiken tot hij verloopt
-- of wordt ingetrokken. De hash is om op te zoeken; de versleutelde code is er zodat de maker de link opnieuw kan delen.
CREATE TABLE group_links (
  space_id TEXT PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_enc TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Nieuwe aanmeldingen via zo'n link: van welke groep wordt dit account lid zodra de beheerder het goedkeurt?
CREATE TABLE group_link_requests (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_group_link_requests_space ON group_link_requests (space_id);
