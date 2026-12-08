-- 2FA via e-mail als alternatief voor de authenticator-app, en limieten per gebruiker.

-- Welke tweede stap: 'totp' (authenticator-app) of 'email' (code per mail). NULL = nog niet ingesteld.
ALTER TABLE users ADD COLUMN mfa_method TEXT;
UPDATE users SET mfa_method = 'totp' WHERE totp_enabled = 1;

-- Inlogcodes per e-mail: één openstaande code per gebruiker, alleen als hash, met vervaltijd en max. aantal pogingen.
CREATE TABLE email_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Proefnotities per dag / per 7 dagen, in te stellen door de beheerder.
-- NULL = standaard (15 / 30), -1 = onbeperkt. Voor Angela, Dorien en Tije geldt altijd onbeperkt.
ALTER TABLE users ADD COLUMN entry_day_limit INTEGER;
ALTER TABLE users ADD COLUMN entry_week_limit INTEGER;
