-- Inloggen met een pincode bestaat niet meer: iedereen logt in met e-mail, wachtwoord en 2FA.
-- Oude pincodes wissen, en de tabel met IP-adressen van foute pincodes (alleen voor de pincode gebruikt) opruimen.
UPDATE users SET pin_hash = NULL, pin_salt = NULL;
DROP TABLE IF EXISTS login_attempts;
DELETE FROM daily_counters WHERE kind = 'login';
