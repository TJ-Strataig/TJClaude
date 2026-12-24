-- Inloggen met een passkey (WebAuthn) als derde 2FA-methode: users.mfa_method = 'passkey' (zie src/passkeys.ts).
-- Alleen de publieke sleutel staat hier; de geheime sleutel blijft op het apparaat van de gebruiker.
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,                                                    -- credential-id (base64url)
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,                                               -- COSE, base64url
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT NOT NULL DEFAULT '[]',
  backed_up INTEGER NOT NULL DEFAULT 0,                                   -- 1 = gesynchroniseerd (iCloud, Google, ...)
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX idx_passkeys_user ON passkeys (user_id);

-- Eenmalige opdrachten (challenges) voor het aanmaken van en inloggen met een passkey; 5 minuten geldig.
CREATE TABLE passkey_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,                    -- NULL = inloggen (nog onbekend wie)
  challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Wanneer de gebruiker de eenmalige vraag "voortaan inloggen met een passkey?" heeft beantwoord. NULL = nog niet gevraagd.
ALTER TABLE users ADD COLUMN passkey_asked_at INTEGER;
