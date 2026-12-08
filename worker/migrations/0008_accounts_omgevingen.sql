-- Accounts met e-mail + wachtwoord + 2FA, en omgevingen (privé en groepen).

-- ---------- Accounts ----------
ALTER TABLE users ADD COLUMN email TEXT;                                  -- kleine letters; uniek
CREATE UNIQUE INDEX idx_users_email ON users (email) WHERE email IS NOT NULL;
ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN password_hash TEXT;                          -- "pbkdf2-sha256$<iteraties>$<salt>$<hash>", met pepper
ALTER TABLE users ADD COLUMN totp_secret_enc TEXT;                        -- 2FA-geheim, versleuteld (AES-GCM)
ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;   -- tegen hergebruik van dezelfde code
ALTER TABLE users ADD COLUMN recovery_codes TEXT NOT NULL DEFAULT '[]';   -- gehashte herstelcodes
-- pending_email → pending_2fa → pending_approval → active; of rejected / disabled
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';           -- admin | user
ALTER TABLE users ADD COLUMN legacy INTEGER NOT NULL DEFAULT 0;           -- 1 = Angela, Dorien, Tije (pincode tot de overstap, geen limieten)
ALTER TABLE users ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN approved_at INTEGER;

UPDATE users SET legacy = 1, status = 'active', created_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
  WHERE id IN ('angela', 'dorien', 'tije');
UPDATE users SET role = 'admin' WHERE id = 'tije';

-- Eenmalige links per e-mail (bevestigen, wachtwoord herstellen). Alleen de hash van de link staat opgeslagen.
CREATE TABLE auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                                                     -- verify_email | reset_password
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_auth_tokens_user ON auth_tokens (user_id, kind);

-- ---------- Omgevingen ----------
-- personal = alleen de eigenaar; group = alle actieve leden.
CREATE TABLE spaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,                                                     -- personal | group
  owner_id TEXT NOT NULL REFERENCES users(id),
  default_public INTEGER NOT NULL DEFAULT 0,                              -- nieuwe flessen direct met openbare deellink?
  created_at INTEGER NOT NULL
);

CREATE TABLE space_members (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',                                    -- owner | member
  status TEXT NOT NULL DEFAULT 'active',                                  -- invited | active
  invited_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX idx_space_members_user ON space_members (user_id, status);

-- De bestaande gedeelde omgeving van Angela, Dorien en Tije (deellinks werken daar zoals altijd).
INSERT INTO spaces (id, name, kind, owner_id, default_public, created_at)
  VALUES ('adt', 'Angela, Dorien & Tije', 'group', 'tije', 1, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
INSERT INTO space_members (space_id, user_id, role, status, created_at)
  SELECT 'adt', id, CASE WHEN id = 'tije' THEN 'owner' ELSE 'member' END, 'active', CAST(strftime('%s', 'now') AS INTEGER) * 1000
  FROM users WHERE id IN ('angela', 'dorien', 'tije');

-- Een privé-omgeving voor ieder bestaand account.
INSERT INTO spaces (id, name, kind, owner_id, default_public, created_at)
  SELECT 'p_' || id, 'Privé', 'personal', id, 0, CAST(strftime('%s', 'now') AS INTEGER) * 1000 FROM users;
INSERT INTO space_members (space_id, user_id, role, status, created_at)
  SELECT 'p_' || id, id, 'owner', 'active', CAST(strftime('%s', 'now') AS INTEGER) * 1000 FROM users;

-- Elke fles hoort bij één omgeving; alles wat er al is, hoort bij de gedeelde omgeving.
ALTER TABLE wines ADD COLUMN space_id TEXT NOT NULL DEFAULT 'adt';
-- Openbare deellink aan (1) of uit (0). Bestaande flessen: aan, zodat verstuurde links blijven werken.
ALTER TABLE wines ADD COLUMN public_share INTEGER NOT NULL DEFAULT 0;
UPDATE wines SET public_share = 1;
CREATE INDEX idx_wines_space ON wines (space_id);
