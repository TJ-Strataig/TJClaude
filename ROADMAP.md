# Meridian 2.0 — Roadmap

Gekozen richting (december 2026):
- **Beschikbaarheid:** online op Cloudflare, voor één eigenaar, met sync tussen apparaten.
- **Modellen:** automatisch per taak. Opus 5.5 voor analyses en advies, Haiku 5.5 voor ticker, zoeken, screenshot-import en avatars. Elk model blijft vast te kiezen in Voorkeuren.
- **Nieuwe features:** AI-chat over je portfolio, dividend & rendement, alerts & doelen, betere import.

---

## Fase 1 — Beveiliging & nieuwe modellen ✅

| Onderdeel | Was | Nu |
|---|---|---|
| Statische bestanden | `express.static('.')`: hele repo publiek, inclusief `.git/` | Alleen de app en Chart.js, via een expliciete allowlist |
| `/api/claude` | Open proxy: elk model, elke body, geen limiet | Allowlist van modellen, berichtvalidatie, `max_tokens` max. 16k, 20 req/min per IP |
| API-aanroep | Ruwe `fetch` | Officiële `@anthropic-ai/sdk` met typed errors, `pause_turn`-hervatting en refusal-fallbacks (Opus/Sonnet) |
| Modellen | Haiku 4.5, Sonnet 4, Opus 4 | Opus 5.5 / Sonnet 5.5 / Haiku 5.5. Oude voorkeuren worden gemigreerd naar "automatisch" |
| Web search | `web_search_20250305` | `web_search_20260318` (dynamische filtering), max. 5 zoekopdrachten |
| Koersdata | Gratis CORS-proxy's van derden | Eigen `/api/quote` met symboolvalidatie en 60 s cache |
| Chart.js | CDN zonder integriteitscontrole | Lokaal geserveerd uit `node_modules` |
| Headers | Geen | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS (bij https) |
| XSS | Ticker, zoekresultaten, portfoliorijen, profielen en spaarrekeningen ongeëscaped | `escapeHtml` op alle sinks; avatars alleen als `data:image`; ID's gefilterd |
| API-key zonder pincode | Onversleuteld in `localStorage` | Alleen in `sessionStorage` (tabblad); oude keys worden gemigreerd |
| Toegang online | — | Optioneel `APP_PASSWORD` (Basic Auth); vervangen door passkey + 2FA in fase 2 |

Ook gerepareerd: de vermogensgrafiek verscheen nooit na inloggen (het canvas werd vóór het inloggen weggegooid), en de navigatieknoppen toonden standaard-browserranden.

## Fase 2 — Cloudflare, één eigenaar, passkey + 2FA ✅

Bijgestelde keuze: hosting op **Cloudflare** (Workers + D1), **maximaal één account** (alleen de eigenaar) en inloggen met **passkey én authenticator-code**.

| Onderdeel | Invulling |
|---|---|
| Hosting | Eén Worker met static assets (`public/`) en API (`worker/`); D1 voor account, sessies en kluis. `server.js` (Express) is vervangen |
| Account | Eenmalige setup met een geheim `SETUP_TOKEN`; daarna is setup dicht |
| Inloggen | Passkey met verplichte gebruikersverificatie (`@simplewebauthn`) + TOTP (RFC 6238, replay-bescherming) |
| Herstel | 10 eenmalige herstelcodes; elke code vervangt precies één factor. Noodreset via `wrangler d1 execute` |
| Sessies | `__Host-`-cookie, HttpOnly/Secure/SameSite=Strict. Alleen de hash wordt opgeslagen. Nieuw sessie-ID na elke stap, max. 7 dagen / 12 uur inactief. Gevoelige wijzigingen vereisen een login van < 10 min |
| Misbruik | Origin-check (CSRF), max. 10 mislukte pogingen per IP per 15 min en een globale limiet op 2FA-pogingen |
| Kluis | Alle profielen in D1, AES-256-GCM met server-side `VAULT_KEY`; optimistic locking, last writer wins |
| App | Login-wall en pincodes verwijderd (de passkey beschermt alles). Nieuwe pagina **Beveiliging**: passkeys, authenticator, herstelcodes, sessies. Demo-profiel in het profielmenu |
| Headers | Strikte CSP op de loginpagina (geen inline code), HSTS, COOP/CORP, `frame-ancestors 'none'` |

Getest met Playwright en een virtuele authenticator: setup, login, replay-weigering, herstelcode-login, passkey-herstel, sync tussen "apparaten", gating, CSRF en rate limiting.

Bewuste afweging: de versleuteling is server-side, niet end-to-end. Met één eigenaar en een passkey-login weegt het gemak (geen extra wachtwoordzin, AI-functies kunnen bij de data) op tegen het risico. End-to-end blijft mogelijk als latere stap.

Nog open: PWA (manifest, service worker, offline) en een merge per item bij sync-conflicten.

## Fase 3 — Nieuwe functionaliteit

1. **AI-chat over je portfolio.** Een chatpaneel waarin Claude je posities kent via tools (`get_positions`, `get_savings`, `get_history`, `quote`). Bijvoorbeeld: "hoeveel zit ik in tech?" of "wat als de AEX 10% daalt?". Antwoorden worden gestreamd.
2. **Dividend & rendement.** Dividendkalender en verwachte inkomsten, rendement per positie en totaal (TWR en XIRR), en een box 3-indicatie op basis van werkelijk rendement versus forfait.
3. **Alerts & doelen.** Prijs- en allocatie-alerts, herbalanceervoorstellen en spaardoelen met voortgang. Meldingen via web push.
4. **Betere import.** CSV-export van DEGIRO, Rabobank en ING inlezen (deterministisch, zonder AI). PDF-afschriften via Claude met structured outputs. Automatische koersupdates per positie.

## Fase 4 — Afronding

- Inline scripts en `onclick` naar modules, zodat de CSP zonder `'unsafe-inline'` kan.
- Tests (unit + Playwright) en CI.
- Kosten-dashboard: tokens en kosten per taak.
