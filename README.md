# Meridian · Portfolio Intelligence

AI-gestuurde portfolio-tracker voor aandelen, ETF's, grondstoffen, crypto, certificaten en spaarrekeningen. De app draait op **Cloudflare Workers** met D1, voor één eigenaar. Inloggen kan alleen met een **passkey én een code uit een authenticator-app**.

## Zo werkt het

| Onderdeel | Hoe |
|---|---|
| Hosting | Eén Worker serveert de statische app (`public/`) en de API (`worker/`) |
| Account | Precies één eigenaar. Het account wordt eenmalig aangemaakt met een geheim `SETUP_TOKEN` |
| Inloggen | Passkey (met gebruikersverificatie) + TOTP-code. Daarnaast 10 eenmalige herstelcodes |
| Sessies | Cookie `__Host-meridian_s` (HttpOnly, Secure, SameSite=Strict). Max. 7 dagen, uitgelogd na 12 uur inactiviteit |
| Data | Portfolio's, spaarrekeningen, historie en voorkeuren worden gesynchroniseerd naar D1, versleuteld met AES-256-GCM (`VAULT_KEY`) |
| Claude | De API-key staat alleen op de server. Opus 5.5 voor analyses, Haiku 5.5 voor snelle taken |
| Afscherming | Alles behalve de loginpagina vereist een volledige sessie. Verder: CSRF-check op Origin, rate limiting en strikte security-headers |

## Deployen naar Cloudflare

Vereist Node.js 20+ en een Cloudflare-account (`npx wrangler login`).

```bash
npm install

# 1. Database aanmaken; zet de getoonde database_id in wrangler.jsonc
npx wrangler d1 create meridian
npm run db:migrate

# 2. Secrets instellen (worden gevraagd, komen nooit in git)
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put SETUP_TOKEN     # bijv. uitvoer van: openssl rand -base64 32
npx wrangler secret put VAULT_KEY       # exact 32 bytes: openssl rand -base64 32

# 3. Deployen
npm run deploy
```

Gebruik je een eigen domein, voeg dat dan toe als custom domain van de Worker en zet `RP_ID` (bijv. `meridian.jouwdomein.nl`) en `ORIGIN` (`https://meridian.jouwdomein.nl`) onder `vars` in `wrangler.jsonc`. Passkeys zijn gebonden aan dit domein, dus kies het vóór de eerste setup.

### Eerste keer instellen

1. Open `https://<jouw-domein>/login`. Je ziet het setup-scherm.
2. Vul het `SETUP_TOKEN` in en maak een passkey aan.
3. Scan de QR-code met je authenticator-app (1Password, Google Authenticator, Aegis, …) en vul de code in.
4. **Bewaar de 10 herstelcodes** op een veilige plek, los van je telefoon.

Daarna is setup gesloten: een tweede account aanmaken is niet mogelijk. Je kunt `SETUP_TOKEN` desgewenst verwijderen met `npx wrangler secret delete SETUP_TOKEN`.

### Bestaande data overzetten

Heb je Meridian eerder lokaal gebruikt? Exporteer daar per profiel een backup via de kaart **Data Backup → Exporteer JSON**. Log daarna in op de gehoste versie en importeer elke backup op dezelfde plek. Vanaf dat moment synchroniseert alles vanzelf tussen je apparaten.

## Herstel

| Situatie | Oplossing |
|---|---|
| Passkey kwijt | Op de loginpagina: **Passkey kwijt?** → herstelcode + authenticator-code → nieuwe passkey registreren |
| Authenticator kwijt | Log in met passkey + herstelcode → **Beveiliging → Authenticator-app → Opnieuw instellen** |
| Herstelcodes bijna op | **Beveiliging → Nieuwe codes** |
| Alles kwijt | Noodreset via Cloudflare (zie hieronder) |

Noodreset: je data blijft bewaard, alleen de inloggegevens worden gewist.

```bash
npx wrangler d1 execute meridian --remote --command \
  "DELETE FROM credentials; DELETE FROM sessions; DELETE FROM recovery_codes; UPDATE owner SET setup_complete = 0"
```

Daarna kun je via `/login` opnieuw setup doen met het `SETUP_TOKEN`. Zet dat eerst opnieuw als je het had verwijderd.

**Let op:** bewaar `VAULT_KEY` ook ergens veilig, bijvoorbeeld in je wachtwoordmanager. Zonder die sleutel is de opgeslagen data niet meer te ontsleutelen.

Extra slot op de deur (optioneel): zet **Cloudflare Access** voor het domein, zodat alleen jouw e-mailadres de app überhaupt te zien krijgt.

## Lokaal ontwikkelen

Maak `.dev.vars` aan (staat in `.gitignore`):

```
SETUP_TOKEN=een-lang-lokaal-token-van-24-tekens-of-meer
VAULT_KEY=<openssl rand -base64 32>
ANTHROPIC_API_KEY=sk-ant-...
```

```bash
npm run db:migrate:local
npm run dev          # http://localhost:8787
```

Passkeys werken op `localhost` zonder https.

Zie [ROADMAP.md](ROADMAP.md) voor de volgende stappen.
