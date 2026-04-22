# Meridian Design System

Een sober, volwassen design system voor financiële data. Geïnspireerd op Linear, Stripe, Mercury, Ramp en Wealthfront. Dark-first — financial power users zitten hier uren in.

---

## 1. Principes

1. **Vertrouwen door rust.** Whitespace is geen verspilling; drukke schermen voelen amateuristisch.
2. **Data eerst, chrome laatst.** De UI moet stap terugdoen zodat cijfers spreken.
3. **Tabulair is niet-onderhandelbaar.** Getallen lijnen verticaal uit, altijd.
4. **Motion met bedoeling.** Elke animatie heeft een functie; decoratieve motion is schadelijk.
5. **Toegankelijk is niet optioneel.** WCAG 2.2 AA is de ondergrens.
6. **Dark-default.** Dark mode is de primaire state; light is secundair.

---

## 2. Kleur

### Ontwerpbasis
- **Dark-first** — alle tokens zijn eerst voor dark gedefinieerd, dan hergemapt voor light.
- **Perceptueel consistent** — hsl()-waarden gekozen voor gelijkmatige tonale afstand.
- **Één primaire accent** — ink-blauw. Geen fintech-paars, geen Windows-blauw.
- **Muted semantics** — winst/verlies zijn leesbaar maar niet schreeuwerig.

### Brand & accent

| Token | Dark | Light | Gebruik |
|---|---|---|---|
| `--accent` | `#6891FF` | `#3056D3` | Primaire knoppen, actieve states, links |
| `--accent-hover` | `#80A3FF` | `#2544B8` | Hover |
| `--accent-pressed` | `#557FEA` | `#1E3AA0` | Active/pressed |
| `--accent-soft` | `rgba(104,145,255,0.14)` | `rgba(48,86,211,0.10)` | Subtiele tint (actieve nav, tabel-row hover) |
| `--accent-fg` | `#FFFFFF` | `#FFFFFF` | Tekstkleur op accent-achtergrond |

### Surfaces

| Token | Dark | Light | Gebruik |
|---|---|---|---|
| `--bg` | `#0A0B0D` | `#FAFAFA` | App-achtergrond |
| `--surface` | `#12141A` | `#FFFFFF` | Cards, panels |
| `--surface-2` | `#181B24` | `#F5F5F5` | Hover, nested panels |
| `--surface-3` | `#1F2331` | `#EEEEEE` | Elevated overlays |
| `--overlay` | `rgba(6,8,12,0.7)` | `rgba(20,22,28,0.45)` | Modal backdrops |

### Borders

| Token | Dark | Light |
|---|---|---|
| `--border` | `rgba(255,255,255,0.06)` | `rgba(0,0,0,0.06)` |
| `--border-strong` | `rgba(255,255,255,0.12)` | `rgba(0,0,0,0.10)` |
| `--border-focus` | `var(--accent)` | `var(--accent)` |

### Tekst

| Token | Dark | Light |
|---|---|---|
| `--text` | `#F0F1F3` | `#0A0B0D` |
| `--text-secondary` | `#A8AEBB` | `#525861` |
| `--text-tertiary` | `#6E7480` | `#8A909B` |
| `--text-on-accent` | `#FFFFFF` | `#FFFFFF` |

### Semantic (winst/verlies, status)

| Token | Dark | Light | Gebruik |
|---|---|---|---|
| `--value-positive` | `#4FCB89` | `#1C9B5E` | Winst, positieve delta |
| `--value-negative` | `#FF7070` | `#D84343` | Verlies, negatieve delta |
| `--value-neutral` | `var(--text-tertiary)` | `var(--text-tertiary)` | Neutrale delta |
| `--status-info` | `#6891FF` | `#3056D3` | Info alerts |
| `--status-success` | `var(--value-positive)` | `var(--value-positive)` | Success alerts |
| `--status-warning` | `#F2B744` | `#C48412` | Warnings |
| `--status-danger` | `var(--value-negative)` | `var(--value-negative)` | Errors |

**Contrast**: alle tekstcombinaties getest tegen WCAG AA (4.5:1 voor body, 3:1 voor large text).
**Colorblind-safety**: positive/negative zijn onderscheidbaar aan helderheid én hue; iconen (▲/▼) begeleiden kleur.

---

## 3. Typografie

### Font stacks (system-first, geen externe font-loads)

```css
--font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Text',
             'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif;
--font-display: 'Inter Display', 'Inter', -apple-system, BlinkMacSystemFont,
                'SF Pro Display', 'Segoe UI Variable Display', system-ui, sans-serif;
--font-mono: 'JetBrains Mono', 'SF Mono', ui-monospace, 'Cascadia Code',
             'Menlo', Consolas, monospace;
```

Geen externe CDN-fonts geladen — performance en privacy. Moderne systemen bieden vergelijkbare kwaliteit (SF Pro op macOS, Segoe UI Variable op Windows 11).

### Type scale

| Token | Size | Line | Gebruik |
|---|---|---|---|
| `--fs-10` | 10px | 14 | Micro labels, badge |
| `--fs-12` | 12px | 16 | Nav-group-header, form-hint, sidebar-market |
| `--fs-13` | 13px | 18 | Body default, table cells |
| `--fs-14` | 14px | 20 | Secondary body, buttons |
| `--fs-16` | 16px | 22 | Card titles, form labels |
| `--fs-20` | 20px | 26 | Section headings |
| `--fs-24` | 24px | 30 | Page titles |
| `--fs-32` | 32px | 38 | KPI values |
| `--fs-48` | 48px | 52 | Hero bedragen (totaalvermogen) |

### Weight

`--fw-regular: 400 · --fw-medium: 500 · --fw-semibold: 600 · --fw-bold: 700`

### Tabular-nums

**Alle bedragen** gebruiken `font-variant-numeric: tabular-nums`. Geldt globaal voor:
- `.kpi-value`, `.hero-amount`
- `.data-table td.numeric`, `.data-table td.amount`
- `.market-item-value`
- `.ticker-price`
- Elke element met class `.num`

### Tracking (letter-spacing)

| Context | Tracking |
|---|---|
| Display (24px+) | -0.02em |
| KPI values (32px+) | -0.025em |
| Body | 0 |
| Uppercase micro-label | 0.06em |

---

## 4. Spacing & layout

### 4px baseline grid

```css
--space-1: 4px;   --space-2: 8px;   --space-3: 12px;  --space-4: 16px;
--space-5: 20px;  --space-6: 24px;  --space-8: 32px;  --space-10: 40px;
--space-12: 48px; --space-16: 64px; --space-20: 80px;
```

### Radius

```css
--radius-sm: 6px;   /* inputs, badges, small buttons */
--radius-md: 10px;  /* cards, buttons */
--radius-lg: 14px;  /* modals, large surfaces */
--radius-xl: 20px;  /* hero panels */
--radius-full: 9999px;
```

### Breakpoints

```css
--bp-sm: 480px;    /* mobile */
--bp-md: 768px;    /* tablet — sidebar collapses to icons */
--bp-lg: 1024px;   /* desktop — sidebar full width */
--bp-xl: 1280px;
--bp-2xl: 1536px;  /* wide — extra padding, larger hero */
```

### Layout constants

- Suite bar hoogte: `48px`
- Sidebar breedte (expanded): `248px`
- Sidebar breedte (collapsed): `56px`
- Ticker bar hoogte: `30px`
- Max content width: `1440px` (gecentreerd op 2xl+)
- Page padding: `24px` desktop, `16px` mobile

---

## 5. Shadows & elevation

Shadows zijn subtiel en gelaagd. Geen zware dropshadows — een premium dashboard leunt op borders voor afbakening, shadows voor interactieve feedback.

```css
--shadow-xs:  0 1px 2px rgba(0,0,0,0.04);
--shadow-sm:  0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04);
--shadow-md:  0 4px 12px rgba(0,0,0,0.08), 0 2px 4px rgba(0,0,0,0.04);
--shadow-lg:  0 12px 32px rgba(0,0,0,0.12), 0 4px 8px rgba(0,0,0,0.06);
--shadow-focus: 0 0 0 3px var(--accent-soft);
```

Dark-mode shadows gebruiken hogere alpha omdat dark surfaces geen "schaduw op wit" effect hebben maar elevation suggereren via extra contrast.

---

## 6. Motion

### Duraties

```css
--dur-fast: 120ms;    /* hover, focus */
--dur-base: 180ms;    /* standaard */
--dur-slow: 280ms;    /* modals, page transitions */
--dur-chart: 600ms;   /* number count-up, chart reveal */
```

### Easings

```css
--ease-out: cubic-bezier(0.16, 1, 0.3, 1);           /* natuurlijke entry */
--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);       /* symmetrisch */
--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);    /* lichte overshoot */
```

### Regels

- Alle `transition: all` is verboden — specifiek zijn (background, border-color, transform, opacity).
- `prefers-reduced-motion: reduce` → zet animation/transition op `0ms`.
- Number-tickers: count-up op load (600ms ease-out), crossfade bij refresh.
- Page-switches: géén transitions (zou navigatie traag voelen).

---

## 7. Iconografie

Emoji-iconen zijn vervangen door inline SVG op basis van **Lucide** (MIT). Alle iconen:
- 16px of 20px, `stroke-width: 1.75` voor leesbaarheid op beide thema's
- `currentColor` — erven kleur van parent
- `stroke-linecap: round`, `stroke-linejoin: round`
- Altijd begeleid door semantische tekst OF `aria-label`

Icon-alias lijst (in HTML):
```
nav-overview    → chart-bar
nav-add         → plus
nav-import      → image
nav-risk        → shield-alert
nav-esg         → leaf
nav-currency    → arrow-left-right
nav-advice      → sparkles
nav-degiro      → landmark
nav-savings     → piggy-bank
nav-wealth      → trending-up
nav-api         → key
nav-settings    → settings
action-refresh  → rotate-cw
action-menu     → panel-left
action-darkmode → moon / sun
action-edit     → pencil
action-delete   → trash-2
action-close    → x
action-search   → search
action-upload   → upload-cloud
action-info     → info
```

---

## 8. Componenten (kernregels)

### Buttons
- `--radius-sm` (6px), padding `8px 14px` default
- `.btn-primary`: solid accent, `color: var(--accent-fg)`, subtiele inset highlight
- `.btn-secondary`: surface + `--border-strong`
- `.btn-ghost`: transparant, hover → `--surface-2`
- `.btn-danger`: alleen op expliciet destructieve acties, never neumorphic
- Focus: `box-shadow: var(--shadow-focus)` + `border-color: var(--accent)`

### Inputs
- `--surface` achtergrond, `--border` border
- Focus: border → `--accent`, `box-shadow: var(--shadow-focus)`
- Placeholder: `var(--text-tertiary)`
- 40px hoog voor desktop, 44px mobile (touch-target)

### Cards
- `--surface`, `--border`, `--radius-md`
- Hover (waar interactief): `--surface-2` achtergrond, geen lift
- Border 1px, geen box-shadow als default

### Data tables
- Sticky headers (`position: sticky; top: 0`)
- Getallen rechts, tabular-nums, mono font optioneel voor grote bedragen
- Zebra uit — alleen `:hover` rij-highlight
- Borders alleen onder rijen, niet eromheen

### Modals
- Overlay: `backdrop-filter: blur(8px) saturate(120%)` + `--overlay` background
- Respecteert `prefers-reduced-transparency` (valt terug op solide overlay)
- Focus trap actief zolang open
- ESC sluit; click-outside sluit
- `role="dialog"`, `aria-modal="true"`, `aria-labelledby`

### Badges
- `--radius-full`, klein (`--fs-10` tot `--fs-12`)
- Muted backgrounds (`--accent-soft`, `--value-positive-soft`) met volle tekstkleur

### KPI cards
- Label (12px uppercase `tracking-wide`), waarde (32px display), delta (13px semibold met ▲/▼ icoon)
- Optionele sparkline (ongebruikt voor nu, token gereserveerd)

### Hero amount (totaalvermogen)
- 48px display weight, tabular-nums, tracking -0.025em
- Delta-rij eronder met ▲/▼ icoon, percentage + absolute bedrag

---

## 9. Z-index schaal

```css
--z-base: 0;
--z-sticky: 10;         /* sticky table headers */
--z-sidebar: 20;
--z-suite-bar: 30;
--z-ticker: 30;
--z-dropdown: 40;       /* search dropdown, profile menu */
--z-modal-backdrop: 50;
--z-modal: 51;
--z-toast: 60;
```

---

## 10. Accessibility

### Minimum-eisen (WCAG 2.2 AA)
- Text contrast ≥ 4.5:1 (body), ≥ 3:1 (18px+ of 14px+bold)
- Interactive contrast ≥ 3:1 tegen naast-gelegen oppervlak
- Focus-visible op álle interactieve elementen (ring + border)
- Touch targets ≥ 44×44px op mobile

### Semantiek
- `<nav>` voor sidebar, `<main>` voor page-content
- `role="dialog"` + `aria-modal="true"` op alle modals
- `aria-live="polite"` op AI-result containers (loading announce)
- `aria-current="page"` op actieve nav-item
- Icon-only buttons: `aria-label`
- Tabellen: `<caption>` of `aria-label`, `scope="col"`/`scope="row"`

### Keyboard
- Tab-volgorde volgt visueel flow
- ESC sluit modals/dropdowns
- Enter submit forms
- Pijltjes voor lijst-navigatie (waar zinvol)

---

## 11. Welke 2026-trends zijn toegepast (en waarom/waarom niet)

### ✅ Toegepast

**Expressieve typografie** — De totaalvermogen-waarde op de overview/wealth-pagina is 48px met negatieve tracking, duidelijk het dominante element. KPI-values zijn 32px. Dit is een narratief moment; de rest van het dashboard blijft functioneel.

**Kinetische typografie (number count-up)** — Bedragen tellen op bij eerste load (600ms ease-out). Bij refresh crossfaden waarden. Alles respecteert `prefers-reduced-motion`.

**Anti-grid (zeer getemperd)** — De strakke grid blijft fundament. Alleen de hero "totaalvermogen"-sectie op page-wealth mag breder zijn dan de rest van de grid (full-bleed card met expressieve typografie).

**AI-inspired UX ("renaissance era")** — Bestaande AI-features (risk, ESG, advice) zijn al inline-contextuele interacties, geen chatbot-popup. Geen aparte AI-chrome. Skeleton loaders tijdens AI-generatie ipv grote spinner.

**Sustainability & performance** — Geen externe fonts geladen, geen nieuwe dependencies, inline SVG iconen. Streven naar <200KB totale HTML-size.

**Accessibility-first** — WCAG 2.2 AA is de ondergrens. Focus-visible, ARIA, focus-trap in modals, prefers-reduced-motion, prefers-reduced-transparency.

**Semantische design tokens met modes** — Alle tokens zijn semantisch (`--value-positive`, `--surface-2`), niet waarde-gebaseerd (`--green-500`). Light/dark via één media query resp. `body.dark` class.

### ⚠️ Getemperd toegepast

**Bold/saturated color ("dopamine")** — Geen neon gradients, geen volle dopamine-adoptie. Eén expressieve gradient: de ticker-bar gebruikt een subtiele accent-naar-accent-hover verloop. Winst/verlies-kleuren zijn goed verzadigd maar niet neon.

**Glassmorphism / layered depth** — Alleen op modals en de suite-bar (`backdrop-filter: blur()`). Niet als decoratie. Fallback naar solide bij `prefers-reduced-transparency`.

**Neumorphism** — Niet toegepast. Te risicovol op een financial dashboard; bij twijfel weglaten.

### ❌ Niet toegepast

**3D & AR** — Portfoliodata is abstract-numeriek; een 3D allocatie-pie-chart is kitsch. Blijft 2D dataviz.

**Gamification** — Expliciet niet: geen streaks, geen badges voor portfolio-checks, geen level-ups. Bewezen schadelijk gedrag bij beleggen.

**Y2K / retro nostalgie** — Conflict met vertrouwen.

---

## 12. Wat NIET is aangepast

Functioneel gedrag is volledig onveranderd:
- Alle berekeningen (rendement, allocatie, valuta-conversie)
- API-endpoints en auth-flows
- Encryptie (PBKDF2 + AES-256-GCM)
- LocalStorage-schema's en keys
- Profile isolation
- Chart.js data-configuratie (alleen kleuren naar tokens)
