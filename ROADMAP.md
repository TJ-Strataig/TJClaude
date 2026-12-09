# Meridian 2.0 — Roadmap

Gekozen richting (december 2026):
- **Beschikbaarheid:** online gehost, met versleutelde sync tussen apparaten.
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
| Toegang online | — | Optioneel `APP_PASSWORD` (Basic Auth) als tussenoplossing tot fase 2 |

Ook gerepareerd: de vermogensgrafiek verscheen nooit na inloggen (het canvas werd vóór het inloggen weggegooid), en de navigatieknoppen toonden standaard-browserranden.

## Fase 2 — Accounts & versleutelde sync

Doel: dezelfde portfolio op telefoon en laptop, zonder dat de server je data kan lezen.

- **Accounts:** e-mail + passkey (WebAuthn) als hoofdmethode, met een wachtwoordzin als fallback. De 6-cijferige pincode is offline in minuten te kraken.
- **End-to-end versleuteling:** de kluissleutel wordt in de browser afgeleid (Argon2id/PBKDF2-600k) en alle data wordt client-side versleuteld met AES-GCM. De server bewaart alleen versleutelde blobs met een versienummer.
- **Sync:** `GET/PUT /api/vault` met optimistic locking (versie). Bij een conflict wint de laatste schrijver, met merge per item (posities, spaarrekeningen, snapshots).
- **Sessies:** httpOnly + Secure + SameSite=Strict cookies en CSRF-bescherming; rate limiting op login.
- **API-key:** op de server (env), zodat gebruikers geen eigen key meer hoeven in te voeren. Budget per account.
- **PWA:** manifest, service worker en offline-modus, installeerbaar op iOS/Android/desktop.
- **Hosting:** container met persistente opslag (SQLite) op Fly.io of Render, of Cloudflare Workers + D1. Daarbij een Dockerfile en een deploy-handleiding.
- **Migratie:** bestaande lokale profielen worden bij de eerste login geüpload (versleuteld).

## Fase 3 — Nieuwe functionaliteit

1. **AI-chat over je portfolio.** Een chatpaneel waarin Claude je posities kent via tools (`get_positions`, `get_savings`, `get_history`, `quote`). Bijvoorbeeld: "hoeveel zit ik in tech?" of "wat als de AEX 10% daalt?". Antwoorden worden gestreamd.
2. **Dividend & rendement.** Dividendkalender en verwachte inkomsten, rendement per positie en totaal (TWR en XIRR), en een box 3-indicatie op basis van werkelijk rendement versus forfait.
3. **Alerts & doelen.** Prijs- en allocatie-alerts, herbalanceervoorstellen en spaardoelen met voortgang. Meldingen via web push.
4. **Betere import.** CSV-export van DEGIRO, Rabobank en ING inlezen (deterministisch, zonder AI). PDF-afschriften via Claude met structured outputs. Automatische koersupdates per positie.

## Fase 4 — Afronding

- Inline scripts en `onclick` naar modules, zodat de CSP zonder `'unsafe-inline'` kan.
- Tests (unit + Playwright) en CI.
- Kosten-dashboard: tokens en kosten per taak.
