# Design Audit — Meridian Portfolio Intelligence

## 1. Technische architectuur

| Aspect | Huidige staat |
|---|---|
| **Framework** | Vanilla HTML/CSS/JS, single-file (~4.500 regels) |
| **Styling** | Embedded `<style>` tag, CSS custom properties, geen preprocessor |
| **Component library** | Geen — alles handgebouwd |
| **Charting** | Chart.js 4.4.7 (CDN) |
| **Fonts** | Segoe UI Variable (system stack, geen extern geladen font) |
| **Externe deps** | Alleen Chart.js. Twee CORS-proxies (corsproxy.io, allorigins.win) |
| **State** | localStorage (per profiel), in-memory AI cache (30 min) |
| **Security** | WebCrypto: PBKDF2 100k iter + AES-256-GCM. PIN-gated login wall. |
| **Taal** | Nederlands (nl-NL), inclusief alle UI-strings |
| **Responsive** | 2 breakpoints: ≤900px (sidebar collapse), ≤600px (single column) |

**Te wijzigen**: Het `<style>`-blok (~1.670 regels CSS) en HTML-structuur/klassen.
**Niet aanraken**: Alle JavaScript-functies, API-calls, berekeningslogica, crypto, state management, localStorage-schema's.

---

## 2. Inventaris: pagina's & views

| View | ID | Doel |
|---|---|---|
| Portfolio Overzicht | `page-portfolio` | KPI-cards, positietabel, sorteerbaar |
| Positie Toevoegen | `page-add` | Zoek-autocomplete, formulier, Rabobank-certificaat-card |
| Screenshot Import | `page-import` | Drag-drop upload, Claude Vision OCR, import-preview tabel |
| Risico Analyse | `page-risk` | AI-gegenereerde risicoanalyse, progress bars |
| Duurzaamheid (ESG) | `page-esg` | AI ESG-rapport per positie |
| Valutarisico | `page-currency` | AI valuta-exposure rapport |
| AI Beleggingsstijlen | `page-advice` | 5 investor-persona's, selectiekaarten, AI-output |
| DEGIRO Kernselectie | `page-degiro` | ETF-suggesties via AI |
| Spaarrekeningen | `page-savings` | CRUD tabel met rente-info |
| Totaaloverzicht | `page-wealth` | Vermogensgrafiek (Chart.js), breakdown |
| API Configuratie | `page-apiconfig` | API-key invoer, encryptie-uitleg |
| Voorkeuren | `page-settings` | Model, valuta, cache, export/import, profiel |
| Nieuw Profiel | `page-newprofile` | Profielaanmaak met PIN |

**Modals** (6): delete-modal, edit-modal, savings-edit-modal, investor-modal, error-modal, pin-modal
**Overlays**: login-wall, profile-dropdown

---

## 3. UX-pijnpunten (designer-perspectief)

### Visuele identiteit
- **Windows 11 / Fluent 2 esthetiek** voelt meer als een systeemapp dan een premium financieel product. Het mist de "vertrouwen & rust" van Mercury/Stripe.
- **Accent #0067C0** (Windows-blauw) voelt corporate, niet fintech-premium. Mist eigenheid.
- Geen expressief typografisch moment — grote bedragen zien er hetzelfde uit als body text maar groter.
- **Emoji's als iconen** (📊 ➕ 📸 ⚠️ 🌱 💱 🤖 🏦 💎 🔑 ⚙️) — inconsistent rendering cross-platform, niet professioneel op een dashboard waar je je vermogen beheert.

### Typografie
- **Segoe UI Variable** is Windows-only. Op Mac/Linux valt het terug naar system-ui, wat inconsistent rendert.
- **Geen monospace/tabular font voor getallen** behalve `font-variant-numeric: tabular-nums` op twee plekken (KPI value, table numeric). Dit is onvoldoende — alle bedragen in alle contexten moeten verticaal uitlijnen.
- Geen bewuste type-scale. Maten variëren van 10px tot 28px zonder duidelijk systeem.

### Data-dichtheid & layout
- **KPI-cards** zijn functioneel maar generiek. Geen sparklines, geen trend-indicatie, geen micro-chart context.
- **Positietabel** mist sticky header bij scroll. Tabular alignment van bedragen is niet consequent.
- **Geen empty states** — lege portfolio toont gewoon niets. Geen onboarding-flow.
- **Sidebar market data** verdwijnt volledig bij collapse — beter: altijd zichtbaar in compact vorm.
- **Ticker-bar** neemt 32px permanente ruimte in zonder hoge informatiewaarde. Overweeg: vouw in in suite-bar of maak dismissable.

### Kleur & semantiek
- **Win/loss kleuren** (#107c10 / #d13438) zijn de standaard Windows-kleuren: te schel, niet colorblind-safe.
- Dark mode is functioneel maar niet "premium dark" — de achtergrond #1a1a1a met accent #4CC2FF voelt als een developer tool, niet als een wealth dashboard.
- Geen semantische kleurnaming — code gebruikt directe hex waarden naast tokens door elkaar.

### Interactie & motion
- `fade-in` animatie op elke card en KPI → voelt "flikkering" bij tab-switch, niet soepel.
- Geen skeleton loaders — AI-content verschijnt ineens of toont alleen een spinner.
- Geen number-transition bij waardeverandering.
- `prefers-reduced-motion` wordt nergens gerespecteerd.

### Responsive
- Twee breakpoints is te weinig. Tablet (768px) ontbreekt. Op 900px springt het direct van sidebar naar collapsed — geen tussenvorm.
- Tabellen op mobile (<600px) zijn niet bruikbaar — geen horizontale scroll-affordance, geen card-variant.
- Touch targets zijn soms te klein (11.5px tekst zonder voldoende padding).

### Accessibility
- **Geen ARIA-attributen** — geen `aria-label`, `aria-live`, `aria-current`, `role="dialog"` op modals.
- **Geen zichtbare focus-states** — keyboard-navigatie is effectief onzichtbaar.
- **Modals trappen geen focus** — tabben loopt door naar achterliggende content.
- Contrast op sommige secondary tekst (var(--gray-400) = #8a8886 op wit) faalt WCAG AA op 14px.
- Icon-only buttons (🌙, 🔄, ✏️, 🗑️) hebben geen screen-reader label.

---

## 4. Component herontwerp-inventaris

| Component | Status | Actie |
|---|---|---|
| **Design tokens (CSS vars)** | Aanwezig, maar naming is niet semantisch | Herontwerpen: semantische namen, OKLCH-basis |
| **Suite bar** | Functioneel | Herontwerp: minder "Windows", meer fintech identity |
| **Sidebar** | Goed qua structuur | Herontwerp: iconen vervangen (SVG), typografie, spacing |
| **KPI cards** | Basisvorm OK | Herontwerp: expressieve bedragen, sparklines (optioneel), betere deltas |
| **Data tables** | Functioneel | Herontwerp: sticky headers, betere alignment, row-detail affordance |
| **Cards/panels** | Generiek | Herontwerp: subtielere borders, betere header-styling |
| **Buttons** | OK | Herontwerp: focus-states, betere sizing, consistent radius |
| **Forms** | Functioneel | Herontwerp: betere labels, focus, error-styling |
| **Modals** | Functioneel | Herontwerp: focus trap, glassmorphism overlay, animatie |
| **Badges** | OK | Herontwerp: muted semantische kleuren |
| **Progress/risk bars** | OK | Herontwerp: betere kleuren, ronde caps |
| **Ticker bar** | Functioneel maar neemt ruimte in | Herontwerp: eleganter, dismissable of integreerbaar |
| **Upload area** | Functioneel | Herontwerp: modernere drag-drop |
| **Alerts** | OK | Herontwerp: subtielere kleuren |
| **Charts** | Chart.js — alleen styling | Herontwerp tokens: kleuren, gridlines, tooltips |
| **Spinner/loader** | Basis | Vervangen door skeleton loaders |
| **Empty states** | Ontbreken | Toevoegen |
| **Investor cards** | Functioneel | Herontwerp: premium selectiekaarten |
| **Login wall** | Functioneel | Herontwerp: meer welcoming |

---

## 5. Risico's: waar styling functionaliteit kan breken

| Risico | Toelichting | Mitigatie |
|---|---|---|
| **Chart.js kleuren** | Grafiek gebruikt hardcoded hex (#0078d4 etc.) in JS `renderWealthChart()` | Alleen kleurvariabelen in JS aanpassen, chart-config structuur niet wijzigen |
| **Tabelsortering** | Sorteer-headers gebruiken `th.sort-asc::after` en `th.sort-desc::after` | CSS class-namen behouden, alleen styling aanpassen |
| **Formulier-validatie** | Forms gebruiken `required`-attribuut en inline `onchange`/`oninput` | HTML-structuur en attributes niet wijzigen |
| **Modal z-index stacking** | Modals, login-wall, profile-dropdown, ticker hebben specifieke z-indexes | Documenteer en behoud z-index hiërarchie |
| **Sidebar collapse** | JS leest `sidebar.classList.contains('collapsed')`, localStorage sync | Class-naam `.collapsed` behouden |
| **Dark mode toggle** | JS toggled `body.dark` class, leest `meridian-darkmode` | `body.dark` class-naam behouden |
| **Responsive breakpoints** | JS/CSS mengen: bij ≤900px wordt sidebar visueel gecollapsed | Breakpoints mogen veranderen maar gedrag moet consistent blijven |
| **`data-tab` attributen** | `switchTab()` zoekt op `data-tab` waarden | Niet wijzigen |
| **Emoji icons in HTML** | Gebruikt als navigatie-iconen; sommige JS bevat emoji's in `innerHTML` | Bij vervanging door SVG: zowel HTML als JS-strings updaten |
| **`font-variant-numeric: tabular-nums`** | Staat op .kpi-card-value en .data-table .numeric | Moet behouden/uitgebreid worden bij nieuw font |
| **Inline styles in JS** | Veel `element.style.xxx = '...'` en `.innerHTML` met inline styles | Waar mogelijk naar CSS classes migreren, maar voorzichtig |

---

## 6. Bestanden

| Bestand | Actie |
|---|---|
| `portfolio-advisor.html` | **Wijzigen** — CSS volledig herontwerpen, HTML-structuur aanpassen waar nodig voor semantiek en iconen, minimale JS-wijzigingen (alleen kleurreferenties in chart, eventueel icon-strings) |
| `DESIGN_AUDIT.md` | **Nieuw** — dit bestand |
| `DESIGN_SYSTEM.md` | **Nieuw** — wordt aangemaakt in Fase 2 |

Geen andere bestanden worden aangemaakt of gewijzigd. Geen nieuwe dependencies tenzij expliciet goedgekeurd.

---

## 7. Aanbevolen aanpak per fase

**Fase 2 — Design System**:
1. Nieuw kleurenpalet definiëren (HSL-basis, semantische tokens)
2. Font laden: Inter Variable (self-hosted of CDN), JetBrains Mono voor getallen
3. Type-scale vastleggen (12/13/14/16/20/24/32/48)
4. Spacing-scale (4px grid: 4/8/12/16/20/24/32/40/48/64)
5. Alle tokens documenteren in `DESIGN_SYSTEM.md`

**Fase 3 — Implementatie** (per view, incrementeel):
1. Globale tokens + reset + font
2. Suite bar + sidebar
3. KPI cards + portfolio tabel (page-portfolio)
4. Formulieren + zoek (page-add, page-import)
5. AI-output views (risk, esg, currency, advice, degiro)
6. Spaarrekeningen + totaaloverzicht (page-savings, page-wealth)
7. Settings + API config + profielen
8. Modals + login wall
9. Responsive + accessibility pass
10. Dark mode pass

Na elke stap: visuele verificatie + functionaliteitstest.
