# Wijnnotities

Een mobiele webapp voor Angela, Dorien en Tije om wijnproefnotities bij te houden en te delen.

**Wat kan de app?**

- **Inloggen:** drie accounts, elk met een eigen pincode van 4 cijfers. Na 5 foute pogingen wordt het account een tijd geblokkeerd, en die blokkade wordt telkens langer.
- **Wijn toevoegen in drie stappen:**
  1. Foto van de voorkant maken of kiezen, en optioneel ook van het achteretiket.
  2. De AI (Claude) herkent de wijn op basis van één of beide foto's, en jij controleert het resultaat en keurt het goed.
  3. Proefnotitie invullen.
- **Wat de AI invult:** producent, naam, jaartal, type, land, regio, appellation, classificatie, druiven, alcohol, flesformaat, drinkvenster en een korte achtergrond. Alles blijft aanpasbaar.
- **De proefnotitie:**
  - score van 0,5 tot 5 sterren (halve sterren mogelijk)
  - kleur, aroma's (snelkeuze plus eigen aroma's), neus, smaak en afdronk
  - structuur op een schaal van 1 tot 5: zoetheid, zuur, tannine, body en afdronk
  - wat er bij past, gelegenheid, vrije tekst, en of je de wijn nog eens zou kopen
- **Herkomst:** gekocht, gekregen, restaurant/bar of proeverij, met waar of van wie, prijs (per fles of per glas), datum en voorraad.
- **Meerdere proevers per wijn:** iedereen kan een eigen notitie toevoegen aan een wijn die een ander heeft ingevoerd. De app waarschuwt als je een wijn toevoegt die al in de lijst staat.
- **Totaaloverzicht voor iedereen:**
  - zoeken in naam, druif, aroma en notitie
  - filteren op proever, type, land, regio, druif, jaartal (van–tot), minimale score, gekocht/gekregen, maximale prijs, "nog eens kopen" en "op voorraad"
  - sorteren op datum, score, jaartal, prijs of naam
- **Delen:**
  - **Deel met foto** opent het deelmenu van de telefoon, met de foto van de fles plus tekst en link (bijvoorbeeld naar WhatsApp).
  - **WhatsApp** opent WhatsApp met tekst en een link naar een openbare alleen-lezen pagina van die ene wijn. WhatsApp toont daarbij de foto als preview.
  - Het totaaloverzicht blijft achter de pincode.
- **Overig:** exporteren naar CSV (Excel), pincode wijzigen, donkere modus, en op het beginscherm te zetten als app.

## Hoe het in elkaar zit

```
web/      Statische webapp (HTML/CSS/JS)                 → GitHub Pages
worker/   API, database, foto's, AI en deelpagina's      → Cloudflare Workers (gratis plan)
            ├─ D1  (SQLite-database: gebruikers, wijnen, notities)
            ├─ R2  (opslag van de foto's)
            └─ Claude API (wijnherkenning op de foto)
```

GitHub Pages kan alleen statische bestanden hosten: er is geen database, geen opslag voor foto's en geen veilige plek voor de API-sleutel. Daarom draait dat deel als Cloudflare Worker. Beide delen worden automatisch vanuit deze GitHub-repository uitgerold via GitHub Actions zodra er iets op `main` verandert.

### Kosten

| Onderdeel | Kosten |
|---|---|
| GitHub Pages | Gratis voor een publieke repository. Voor een privé-repository heb je GitHub Pro of hoger nodig. |
| Cloudflare Workers + D1 | Gratis plan: 100.000 verzoeken per dag, 5 GB database. |
| Cloudflare R2 (foto's) | De eerste 10 GB per maand is gratis. Cloudflare kan bij het activeren om een betaalmethode vragen. |
| Claude API | Je betaalt per gebruik: naar schatting een paar cent per herkende foto. |

## Eenmalig instellen

### 1. Cloudflare

1. Maak een gratis account aan op [dash.cloudflare.com](https://dash.cloudflare.com).
2. Maak de database aan: **Storage & Databases → D1 → Create database** met de naam `wijnapp`. Kopieer het **Database ID**.
3. Activeer **R2** (Storage & Databases → R2). De bucket `wijnapp-fotos` wordt bij de eerste uitrol automatisch aangemaakt.
4. Maak een API-token aan: **My Profile → API Tokens → Create Token**.
   - Kies de template **Edit Cloudflare Workers**.
   - Controleer dat deze rechten erin staan, en voeg ze toe als ze ontbreken: *Account → D1 → Edit* en *Account → Workers R2 Storage → Edit*.
5. Noteer je **Account ID** (te vinden in het dashboard onder Workers & Pages, rechts in beeld).

### 2. Claude API-sleutel

Maak op [console.anthropic.com](https://console.anthropic.com) een API-sleutel aan (**API Keys**) en zet er wat tegoed op.

### 3. GitHub-repository

**Settings → Pages → Build and deployment → Source:** kies **GitHub Actions**.

**Settings → Secrets and variables → Actions → *Secrets*** (geheim, niemand kan ze teruglezen):

| Naam | Waarde |
|---|---|
| `CLOUDFLARE_API_TOKEN` | het Cloudflare API-token |
| `CLOUDFLARE_ACCOUNT_ID` | je Cloudflare Account ID |
| `ANTHROPIC_API_KEY` | de Claude API-sleutel |
| `INITIAL_PINS` | startpincodes, bv. `angela:4821,dorien:1937,tije:6054` |

**Settings → Secrets and variables → Actions → *Variables***:

| Naam | Waarde |
|---|---|
| `D1_DATABASE_ID` | het Database ID van de D1-database `wijnapp` |
| `API_URL` | `https://wijnapp-api.<jouw-subdomein>.workers.dev` (subdomein: Cloudflare → Workers & Pages → *Your subdomain*) |

Automatisch geregeld, hoef je niet in te stellen:
- `SESSION_SECRET` wordt bij de eerste uitrol willekeurig aangemaakt en in Cloudflare bewaard.
- Het adres van de webapp wordt `https://<eigenaar>.github.io/<repository>/`. Wil je een ander adres, zet dan de variabele `APP_URL`.

### 4. Uitrollen

1. Zet de code op `main`, bijvoorbeeld door de pull request te mergen. Beide workflows (**API → Cloudflare Workers** en **Webapp → GitHub Pages**) draaien dan vanzelf. Latere wijzigingen worden ook automatisch uitgerold.
2. Controleer onder **Actions** of beide groen zijn.
3. Open de webapp (bv. `https://tj-strataig.github.io/TJClaude/`) op je telefoon en zet de app op je beginscherm:
   - iPhone: Safari → Deel → *Zet op beginscherm*
   - Android: Chrome-menu → *Toevoegen aan startscherm*

## Pincodes

- Bij de eerste keer inloggen gebruikt iedereen de pincode uit `INITIAL_PINS`. Daarna kan ieder die zelf wijzigen onder **Profiel**. Bij het wijzigen wordt de gebruiker op zijn of haar andere apparaten uitgelogd.
- **Pincode vergeten?** Voer in het Cloudflare-dashboard (D1 → `wijnapp` → Console) uit:
  ```sql
  UPDATE users SET pin_hash = NULL, pin_salt = NULL, failed_attempts = 0, locked_until = 0 WHERE id = 'dorien';
  ```
  Daarna geldt weer de pincode uit `INITIAL_PINS`.

## Privacy en beveiliging

- Het overzicht, de notities en het toevoegen of wijzigen werken alleen na inloggen met een pincode.
- **Openbare deelpagina's:** die staan op `…/s/<id>`. Iedereen met de link kan ze bekijken; het id is willekeurig en niet te raden. Op een deelpagina staan de foto, de wijn, de scores en de notities, en bij gekochte wijnen ook winkel en prijs. Van wie een wijn gekregen is, staat er niet op.
- **Foto's:** die staan op willekeurige, niet te raden adressen, zodat WhatsApp ze als preview kan tonen.
- **Beveiliging van de pincodes:** een pincode van 4 cijfers is geen sterk wachtwoord. De opbouwende blokkade (5 min, 10 min, 20 min … tot 24 uur) maakt raden wel onpraktisch.
- **Wie mag wat wijzigen:** alleen degene die een wijn heeft toegevoegd kan die bewerken of verwijderen. Iedereen beheert alleen de eigen proefnotitie.

## AI-instellingen

In `worker/wrangler.toml`:

| Instelling | Standaard | Betekenis |
|---|---|---|
| `AI_MODEL` | `claude-opus-5-5` | Het Claude-model dat de foto's herkent. |
| `AI_EFFORT` | `low` | Hoeveel het model nadenkt: `low`, `medium` of `high`. Hoger kan nauwkeuriger zijn bij moeilijke etiketten, maar is trager en duurder. |

Weigert het model een verzoek, dan probeert de API het automatisch opnieuw met een ander model (server-side fallback). Lukt herkennen niet, dan kun je alle velden zelf invullen.

## Lokaal ontwikkelen

```bash
cd worker
npm install
cat > .dev.vars <<'EOF'
SESSION_SECRET="lokaal-geheim-0123456789abcdef"
INITIAL_PINS="angela:1111,dorien:2222,tije:3333"
# ANTHROPIC_API_KEY="sk-ant-..."   # optioneel, voor echte herkenning
EOF
npm run db:migrate:local
npm run dev                         # API op http://127.0.0.1:8787

# in een tweede terminal:
cd web && python3 -m http.server 8080   # app op http://localhost:8080
```
