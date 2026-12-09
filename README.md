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

## Online zetten (alles in het Cloudflare-dashboard)

Je hoeft lokaal niets te installeren. Cloudflare bouwt en deployt de app rechtstreeks vanuit GitHub, maakt de D1-database bij de eerste deploy zelf aan, en de Worker maakt daarna zijn eigen tabellen.

1. **Koppel de repo.** Ga naar **Workers & Pages → Create → Import a repository**, kies deze GitHub-repo en de branch die je wilt deployen. Laat het build command leeg en houd `npx wrangler deploy` als deploy command. Daarna deployt elke push naar die branch automatisch.
2. **Zet drie secrets.** Ga in de Worker naar **Settings → Variables and Secrets → Add**, kies type *Secret* en maak deze aan:
   | Naam | Waarde |
   |---|---|
   | `ANTHROPIC_API_KEY` | Je Claude API-key |
   | `SETUP_TOKEN` | Een willekeurige string van minimaal 24 tekens, bijvoorbeeld uit je wachtwoordmanager |
   | `VAULT_KEY` | Een willekeurige string van minimaal 32 tekens. **Bewaar deze ook in je wachtwoordmanager** |
3. **Optioneel: een eigen domein.** Voeg het toe via **Settings → Domains & Routes** en zet daar de `workers.dev`-route uit. Doe dit vóór de setup: passkeys zijn gekoppeld aan het domein waarop je ze aanmaakt.
4. **Setup.** Open `https://<jouw-domein>/login`. Ontbreekt er nog een secret, dan zegt de pagina welke.

Liever vanaf de command line? Dan doe je `npx wrangler login`, daarna `npx wrangler secret put <NAAM>` per secret, en tot slot `npm run deploy`.

### Bestaande data overzetten

Heb je Meridian eerder lokaal gebruikt? Exporteer daar per profiel een backup via de kaart **Data Backup → Exporteer JSON**. Log daarna in op de gehoste versie en importeer elke backup op dezelfde plek. Vanaf dat moment synchroniseert alles vanzelf tussen je apparaten.

## Herstel

| Situatie | Oplossing |
|---|---|
| Passkey kwijt | Op de loginpagina: **Passkey kwijt?** → herstelcode + authenticator-code → nieuwe passkey registreren |
| Authenticator kwijt | Log in met passkey + herstelcode → **Beveiliging → Authenticator-app → Opnieuw instellen** |
| Herstelcodes bijna op | **Beveiliging → Nieuwe codes** |
| Alles kwijt | Noodreset via Cloudflare (zie hieronder) |

Noodreset: je data blijft bewaard, alleen de inloggegevens worden gewist. Open in het dashboard **Storage & Databases → D1 → meridian-portfolio → Console** en voer dit uit:

```sql
DELETE FROM credentials; DELETE FROM sessions; DELETE FROM recovery_codes; UPDATE owner SET setup_complete = 0;
```

Daarna kun je via `/login` opnieuw setup doen met het `SETUP_TOKEN`. Zet dat eerst opnieuw als je het had verwijderd.

**Let op:** bewaar `VAULT_KEY` ook ergens veilig, bijvoorbeeld in je wachtwoordmanager. Zonder die sleutel is de opgeslagen data niet meer te ontsleutelen.

Extra slot op de deur (optioneel): zet **Cloudflare Access** voor het domein, zodat alleen jouw e-mailadres de app überhaupt te zien krijgt.

## Lokaal ontwikkelen

Maak `.dev.vars` aan (staat in `.gitignore`):

```
SETUP_TOKEN=een-lang-lokaal-token-van-24-tekens-of-meer
VAULT_KEY=een-willekeurige-string-van-32-tekens-of-meer
ANTHROPIC_API_KEY=sk-ant-...
```

```bash
npm install
npm run dev          # http://localhost:8787, tabellen worden automatisch aangemaakt
```

Passkeys werken op `localhost` zonder https. Let op: in `.dev.vars` begint `#` een commentaar, dus gebruik dat teken daar niet in waarden.

Zie [ROADMAP.md](ROADMAP.md) voor de volgende stappen.
