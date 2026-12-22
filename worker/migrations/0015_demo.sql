-- Openbare demo (zie src/demo.ts): alleen de stand van de demo. De verzonnen wijnen en notities staan in de code (src/demoData.ts).
-- Er is hooguit één rij; opnieuw openen vervangt hem.
CREATE TABLE demo_access (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  opening TEXT NOT NULL,           -- willekeurig per opening; hoort bij het bezoekerstoken
  pin_hash TEXT NOT NULL,          -- HMAC met SESSION_SECRET
  days INTEGER NOT NULL,
  opened_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  closed_at INTEGER,
  blocked_at INTEGER,
  failed INTEGER NOT NULL DEFAULT 0, -- foute pincodes op rij, over alle bezoekers samen
  logins INTEGER NOT NULL DEFAULT 0,
  last_login_at INTEGER
);
