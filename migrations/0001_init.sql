-- Meridian: single-owner schema

-- Exactly one owner row (id = 1)
CREATE TABLE IF NOT EXISTS owner (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  user_handle     TEXT    NOT NULL,          -- WebAuthn user.id (base64url)
  totp_secret_enc TEXT,                      -- AES-GCM encrypted base32 secret
  totp_last_step  INTEGER NOT NULL DEFAULT 0, -- replay protection
  setup_complete  INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);

-- Registered passkeys
CREATE TABLE IF NOT EXISTS credentials (
  id           TEXT PRIMARY KEY,             -- credential ID (base64url)
  public_key   TEXT    NOT NULL,             -- COSE public key (base64url)
  counter      INTEGER NOT NULL DEFAULT 0,
  transports   TEXT,                         -- JSON array
  name         TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  last_used_at INTEGER
);

-- Sessions; only the SHA-256 of the cookie value is stored.
-- stage: setup | login | mfa | recovery | full
CREATE TABLE IF NOT EXISTS sessions (
  id_hash    TEXT PRIMARY KEY,
  stage      TEXT    NOT NULL,
  challenge  TEXT,                           -- pending WebAuthn challenge
  pending    TEXT,                           -- encrypted pending TOTP secret
  created_at INTEGER NOT NULL,
  authed_at  INTEGER,                        -- when the full login completed
  expires_at INTEGER NOT NULL,
  last_seen  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires_at);

-- One-time recovery codes (SHA-256 hashes)
CREATE TABLE IF NOT EXISTS recovery_codes (
  code_hash TEXT PRIMARY KEY,
  used_at   INTEGER
);

-- Failed-attempt counters for rate limiting
CREATE TABLE IF NOT EXISTS attempts (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- Encrypted app data (one blob, optimistic versioning)
CREATE TABLE IF NOT EXISTS vault (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  version    INTEGER NOT NULL,
  data_enc   TEXT    NOT NULL,
  updated_at INTEGER NOT NULL
);
