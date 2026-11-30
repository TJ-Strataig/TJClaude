-- Inlogpogingen per gebruiker + IP-adres (IPv6 per /64), met oplopende blokkade.
CREATE TABLE login_attempts (
  user_id TEXT NOT NULL,
  ip TEXT NOT NULL,
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, ip)
);

-- Dagtellers per gebruiker: 'login' (mislukte inlogpogingen) en 'ai' (AI-herkenningen).
CREATE TABLE daily_counters (
  kind TEXT NOT NULL,
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, user_id, day)
);

-- 1 = gebruiker heeft nog de startpincode en moet die wijzigen.
-- Wie zijn pincode al eens wijzigde, heeft een session_version > 1.
ALTER TABLE users ADD COLUMN pin_is_initial INTEGER NOT NULL DEFAULT 1;
UPDATE users SET pin_is_initial = CASE WHEN session_version > 1 THEN 0 ELSE 1 END;
