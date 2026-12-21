-- Wijnkelder-toegang voor gebruikers buiten CELLAR_USERS: de beheerder geeft iemand een eigen wijnkelder
-- (zie src/cellar.ts, grantCellar). Alleen wie hier staat (of in CELLAR_USERS) mag koppelen.
CREATE TABLE cellar_grants (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
