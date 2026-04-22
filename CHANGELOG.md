# Changelog — Meridian Premium Redesign

## Overzicht

Volledige visuele/UX-redesign naar een premium fintech-esthetiek geïnspireerd op Linear, Stripe Dashboard, Mercury en Ramp. **Geen enkele functionele wijziging** — alle berekeningen, API-integraties, encryptie en datamodellen zijn onveranderd.

---

## Fundament (Fase 1-2)

**Documentatie toegevoegd**
- `DESIGN_AUDIT.md` — volledige codebase-audit met UX-pijnpunten, component-inventaris, risicoanalyse
- `DESIGN_SYSTEM.md` — complete token-documentatie, principes, accessibility-vereisten, trend-verantwoording (Figma 2026)

**Design tokens volledig vernieuwd**
- Semantische naming: `--accent`, `--surface`, `--value-positive`, `--value-negative`, `--text`, `--border` — niet meer waarde-gebaseerd (`--green-500`)
- Legacy tokens als aliases behouden voor backwards-compatibility
- **Ink-blauw accent** `#3056D3` (light) / `#6891FF` (dark) vervangt het Windows-blauw `#0067C0` — premium, niet fintech-paars
- **Muted semantic kleuren**: positive `#1C9B5E`/`#4FCB89`, negative `#D84343`/`#FF7070` — leesbaar maar niet schreeuwerig
- Dark-mode palet: `#0A0B0D` bg, `#12141A` surface — near-black met lichte koele tilt (geen pure `#000`)

**Typografie**
- Font-stack: Inter / SF Pro / Segoe UI Variable (system-first, **geen externe font-loads** voor privacy + performance)
- Display font apart voor grote bedragen
- JetBrains Mono / SF Mono voor tabulaire getallen in chart-tooltips
- `font-variant-numeric: tabular-nums` globaal afgedwongen voor alle numerieke klassen
- Type-scale 10/12/13/14/16/20/24/32/48px met consistent tracking

**Globaal**
- `:focus-visible` met accent ring via `box-shadow: var(--shadow-focus)` — keyboard-navigatie is nu zichtbaar
- `prefers-reduced-motion: reduce` honored (alle animation/transition → 0.01ms)
- `prefers-reduced-transparency: reduce` honored (modal backdrops + suite-bar)
- Selectie-kleur gebruikt accent-soft

---

## Per view — wat er visueel veranderde

### Suite bar (top)
**Was:** 44px grijze balk, emoji `◆` logo, `LIVE` pill in primary kleur, platte knoppen.
**Nu:** 48px met Mica glass-achtergrond (`backdrop-filter blur`), SVG diamond-logo met 3-layer-opacity, display-font app-naam met primaire/separator/secundaire hiërarchie, live-indicator als subtielere pill met puls-dot.

### Sidebar navigatie
**Was:** 260px breed, emoji-iconen (📊➕📸⚠️🌱💱🤖🏦💎🔑⚙️), blauwe-blok actieve state, permanente "MARKTDATA" sectie.
**Nu:** 248px/56px breed, **inline SVG Lucide-style iconen** (stroke 1.75, currentColor), accent-soft actieve achtergrond met pill-indicator links, uppercase group-headers met 0.06em tracking, semantic `<nav>` element, `aria-current="page"` op actieve item.

### Ticker
**Was:** 32px blauwe gradient-balk met witte tekst en felgroene/rode koppen.
**Nu:** 30px subtiele surface-achtergrond met border, "VANDAAG" label als segment-tab, koppen in semantic kleuren tegen neutrale achtergrond, refresh-knop met SVG icoon.

### Portfolio overview
**Was:** 4 KPI-cards zonder hiërarchie, emoji-iconen in corner, directe textContent-updates.
**Nu:**
- KPI-cards met 28px display-font bedragen, `tabular-nums`, pill-shape delta badges met value-positive-soft background
- SVG-iconen in positie top-right met opacity 0.5
- **Number count-up animaties** op alle bedragen (600ms ease-out cubic)
- **Empty state** met icon-in-circle, tekst en CTA-knoppen wanneer geen posities
- Tabel: sticky thead, uppercase micro-headers met 0.06em tracking, hover-rij in accent-soft, tabular alignment rechts

### Positie toevoegen
Card-title uppercase emoji's verwijderd. Search-dropdown met accent-soft hover. Formulier-inputs met 40px hoogte, accent focus-ring.

### Screenshot import
Upload-area met icoon-in-circle-treatment, accent-soft hover bij drag-over. Import-tabel met uppercase headers. Warning-messages in status-warning kleur zonder emoji-prefix.

### Risico / ESG / Valuta / DEGIRO / AI Advies
Alle AI-loading states vervangen door **skeleton shimmer loaders** in plaats van naakte spinners. Progress/risk bars met pill-shape, 6px slim, semantic fill-colors. ESG-badges met herziene tonale schaal.

### AI Beleggingsstijlen (Advice)
**Was:** Investor cards met grote emoji-avatars.
**Nu:** Gradient-initials avatar (accent → accent-pressed linear gradient), flat borders met accent-soft selected state.

### Spaarrekeningen
Tabel met `aria-label`, delete-knop met SVG trash-icon. Totaalregel met tabular-nums.

### Totaaloverzicht (Wealth)
**Was:** 3 even grote KPI-cards (Totaal/Beleggingen/Spaargeld) op gelijke voet.
**Nu:**
- **Hero-card** met expressief 48px bedrag voor "Totaal vermogen" (clamp 36-56px, -0.03em tracking) met soft gradient-achtergrond — hét narratieve moment van het dashboard
- Beleggingen + Spaargeld KPI's eronder met sub-percentages
- **Chart.js wealth-graph** leest live de CSS-tokens — dark/light switch werkt automatisch, tooltip met surface/text tokens en mono-font voor bedragen, tension 0.35 zonder point-markers
- Number count-up op álle wealth-breakdown bedragen

### API Config / Settings
Formulieren geharmoniseerd met nieuwe tokens. Lock-icon SVG voor "Browser key actief" badge.

### Login wall
**Was:** Vlakke grijze achtergrond, basic card.
**Nu:** Radial gradient vanaf top, premium card met larger radius, display-font header met SVG diamond-logo, "Nieuw profiel aanmaken" CTA met SVG plus-icoon.

### Profiel dropdown
Gradient-initials avatars, border-strong rand, accent-soft voor actieve state, SVG logout-icoon.

### Modals (6x)
**Was:** Pure witte modal met zware shadow, ×-knop die niet standaard uitlijnt.
**Nu:**
- Backdrop met `backdrop-filter: blur(8px) saturate(120%)` + overlay token, fallback naar solide bij `prefers-reduced-transparency`
- `role="dialog"`, `aria-modal="true"`, `aria-labelledby` pointing naar unieke title-id
- `modal-header` / `modal-body` / `modal-footer` structuur consistent
- **ESC-toets** sluit de topmost modal (en profile-dropdown)
- **Backdrop-click** sluit de modal
- **Focus-trap** op Tab: wraps binnen modal's focusable elementen
- Display-font titel, tertiary close-button, footer met surface-2 background

---

## Accessibility

- **WCAG 2.2 AA** is de ondergrens — contrast getest
- Semantische HTML: `<header>`, `<nav aria-label="Hoofdnavigatie">`, `<main role="main">`
- Alle icon-only knoppen: `aria-label`
- Alle SVG-iconen: `aria-hidden="true"` met begeleidende tekst of label
- `aria-current="page"` op actieve nav-item
- `role="dialog"` + `aria-modal` + `aria-labelledby` op alle modals
- `aria-live="polite"` op AI-generation status containers
- `:focus-visible` met accent ring overal
- `prefers-reduced-motion` + `prefers-reduced-transparency` gerespecteerd
- ESC-handler + focus-trap + backdrop-close

---

## Motion

- Transition-durations: `--dur-fast: 120ms`, `--dur-base: 180ms`, `--dur-slow: 280ms`
- Easing: `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` voor entries
- Number count-up op KPI's (600ms ease-out cubic) met reduced-motion fallback
- Geen `transition: all` meer — alles specifiek
- Skeleton shimmer-animatie (1.6s ease-in-out) voor AI loading
- Pulse-dot voor live-indicator
- Geen flikkering bij page-switch (fade-in van 180ms)

---

## Responsive

Drie-tier breakpoints (was: twee):
- **`≤1024px`** (tablet): sidebar auto-collapse naar 56px, labels weg, toggle+refresh stacken verticaal
- **`≤768px`**: KPI-grid naar 2 kolommen, suite-app-name secundair deel verdwijnt, live-indicator verdwijnt, three-col-grid naar twee kolommen
- **`≤600px`**: alles 1 kolom, page-padding 16px, hero-amount 36px, form-controls 10×12px (44×44 touch-target), suite-clock verdwijnt

---

## Security (Fase 4)

Geverifieerd na redesign — géén regressies:
- ✅ **WebCrypto intact**: PBKDF2 100k iteraties + AES-256-GCM functies onaangepast (29 refs)
- ✅ **Login wall** geforceerd in `switchTab` bij `!isLoggedIn()`
- ✅ **Per-profiel storage isolation** via `STORAGE_KEY_ACTIVE` / `SAVINGS_KEY_ACTIVE`
- ✅ **Geen nieuwe externe bronnen**: alleen pre-existerende Chart.js CDN + pre-existerende CORS-proxies (Yahoo Finance) — geen nieuwe CDN's, géén externe fonts geladen, géén nieuwe scripts
- ✅ **Geen `eval` / `document.write` / `dangerouslySetInnerHTML`**
- ✅ **Geen secrets of productie-data** in commits
- ✅ **Geen DOM-exposure van gevoelige waardes** die er eerst niet waren — gebruik `innerHTML` beperkt tot vertrouwde strings (SVG-iconen, lokale data)
- ✅ `target="_blank"` links naar `console.anthropic.com` en Google search zijn pre-existerend

---

## Bestanden aangeraakt

| Bestand | Status |
|---|---|
| `portfolio-advisor.html` | Gewijzigd (CSS volledig herschreven, HTML-structuur aangepast, JS minimaal — alleen chart-kleuren, emoji-vervanging, a11y-handlers, number-animaties) |
| `DESIGN_AUDIT.md` | Nieuw |
| `DESIGN_SYSTEM.md` | Nieuw |
| `CHANGELOG.md` | Nieuw (dit bestand) |

**Niet aangeraakt**: berekeningen, API-endpoints, auth-flows, crypto, localStorage-schemas, dependencies (`package.json` is er niet — single-file app).

---

## Welke 2026-trends zijn toegepast (Figma bron)

| Trend | Status | Toepassing |
|---|---|---|
| Expressieve typografie | ✅ | Hero-bedrag in `hero-amount` (48px display, -0.03em tracking) op page-wealth |
| Kinetische typografie | ✅ | Number count-up op alle KPI's, respecteert `prefers-reduced-motion` |
| Anti-grid / organisch | ✅ getemperd | Alleen de hero-sectie breekt uit de strakke grid |
| AI-inspired UX | ✅ | Geen chatbot-popup; inline AI-skeletons, contextuele insights |
| Sustainability & perf | ✅ | Geen externe fonts/dependencies toegevoegd; inline SVG's |
| Accessibility-first | ✅ | WCAG 2.2 AA, focus-visible, ARIA, focus-trap, reduced-motion |
| Neumorphism | ❌ | Niet toegepast — te risicovol op financial dashboard |
| Dopamine / bold color | ⚠️ getemperd | Accent spaarzaam ingezet; semantische kleuren goed verzadigd maar niet neon |
| Glassmorphism | ⚠️ getemperd | Alleen op modal-backdrops en suite-bar, met reduced-transparency fallback |
| Semantic tokens + modes | ✅ | Volledig geïmplementeerd |
| 3D / AR | ❌ | Portfoliodata is abstract-numeriek; 3D = kitsch |
| Gamification | ❌ | Expliciet niet — schadelijk bij beleggen |
| Y2K / retro | ❌ | Conflict met vertrouwen |

---

## Hoe te verifiëren

1. Open `portfolio-advisor.html` in een moderne browser
2. Login wall: selecteer/maak profiel aan → PIN invoer
3. Doorloop elke pagina via sidebar (of collapse/uitklappen met ☰)
4. Toggle dark/light mode via suite-bar → chart en alle surfaces passen mee
5. Test ESC + backdrop-click op elke modal
6. Test keyboard-only: Tab door nav, focus-ring moet zichtbaar zijn
7. Test responsive: resize naar 768px en 600px

Geen golden-path-functionaliteit zou moeten breken: positie toevoegen, screenshot-import, AI-analyses, portfolio-persist over refresh, profile-switch, dark mode persist.
