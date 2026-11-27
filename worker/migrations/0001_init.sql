CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pin_hash TEXT,
  pin_salt TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  session_version INTEGER NOT NULL DEFAULT 1
);

INSERT INTO users (id, name) VALUES
  ('angela', 'Angela'),
  ('dorien', 'Dorien'),
  ('tije', 'Tije');

-- Eén rij per fles/wijn, met de herkomst (gekocht/gekregen) van degene die hem toevoegde.
CREATE TABLE wines (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  photo_key TEXT,
  thumb_key TEXT,
  producer TEXT,
  name TEXT,
  vintage INTEGER,
  wine_type TEXT,
  country TEXT,
  region TEXT,
  appellation TEXT,
  classification TEXT,
  grapes TEXT NOT NULL DEFAULT '[]',
  alcohol REAL,
  bottle_ml INTEGER,
  acquisition TEXT,
  source TEXT,
  price REAL,
  price_unit TEXT,
  acquired_on TEXT,
  stock INTEGER,
  drink_from INTEGER,
  drink_until INTEGER,
  description TEXT,
  ai_data TEXT
);

-- Proefnotities: elke gebruiker kan één notitie per wijn hebben.
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  wine_id TEXT NOT NULL REFERENCES wines(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  tasted_on TEXT,
  rating REAL,
  appearance TEXT,
  nose TEXT,
  palate TEXT,
  finish TEXT,
  sweetness INTEGER,
  acidity INTEGER,
  tannin INTEGER,
  body INTEGER,
  finish_length INTEGER,
  aromas TEXT NOT NULL DEFAULT '[]',
  food_pairing TEXT,
  occasion TEXT,
  text TEXT,
  buy_again INTEGER,
  UNIQUE (wine_id, user_id)
);

CREATE INDEX idx_wines_created ON wines (created_at DESC);
CREATE INDEX idx_notes_wine ON notes (wine_id);
