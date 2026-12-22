-- Aanmeldingen die vanuit een eigen wijnkelder zijn aangevraagd (zie src/cellar.ts, claimCellarRequest): bij welke
-- wijnkelder hoort dit nieuwe account? De rij verdwijnt zodra de beheerder de aanmelding goedkeurt of afwijst.
CREATE TABLE cellar_requests (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  cellar_user_id TEXT NOT NULL UNIQUE,
  cellar_user_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
