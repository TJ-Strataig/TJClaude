# Wijnnotities

Een mobiele webapp voor Angela, Dorien en Tije om wijnproefnotities bij te houden en te delen.

**Wat kan de app?**

- **Inloggen:** drie accounts, elk met een eigen pincode van 4 cijfers. Na 5 foute pogingen per dag kan het account die dag niet meer inloggen op een nieuw apparaat.
- **Wijn toevoegen in drie stappen:**
  1. Foto van de voorkant maken of kiezen, en optioneel ook van het achteretiket.
  2. De AI (Claude) herkent de wijn op basis van één of beide foto's, en jij controleert het resultaat en keurt het goed.
  3. Proefnotitie invullen.
- **Wat de AI invult:** producent, naam, jaartal, type, land, regio, appellation, classificatie, druiven, alcohol, flesformaat, drinkvenster en een korte achtergrond. Alles blijft aanpasbaar.
- **De proefnotitie volgens het proefformulier:**
  - **Kleur:** helderheid, intensiteit en kleur (tint), met een kleurenkaart per wijntype.
  - **Geur:** zuiverheid, geurintensiteit, aroma's, houtgebruik en ontwikkeling.
  - **Smaak:** zoetgehalte, zuurgraad, aroma's, alcohol, tannine, mondgevoel, body, smaakintensiteit en afdronk.
  - **Oordeel:** kwaliteit (objectief) en een persoonlijke score van 0,5 tot 5 sterren.
  - Meerkeuze waar het formulier meerkeuze heeft; tik nogmaals om een keuze weer uit te zetten.
  - **Aroma's** kies je in een aromawiel-popup per categorie en subgroep, met zoeken en eigen aroma's. Bij smaak kan "zelfde als geur" in één tik.
  - Elke sectie heeft een vrij tekstveld. Daarnaast zijn er velden voor wat erbij past, de gelegenheid, een algemene indruk en of je de wijn nog eens zou kopen.
- **Herkomst:** gekocht, gekregen, restaurant/bar of proeverij, met waar of van wie, prijs (per fles of per glas), datum en voorraad.
- **Samen geproefd:**
  - Bij **👥 Geproefd door** kies je de andere app-gebruikers die mee proefden, plus eventueel namen van mensen zonder account. Dan is het één notitie voor jullie allemaal.
  - De notitie telt voor iedere proever: in de lijst, in het filter "Proever" en in de statistieken.
  - Mede-proevers kunnen de inhoud mee bewerken of zichzelf uit de notitie halen. Alleen de maker past aan wie er bij horen.
  - Wie bij een fles al een eigen notitie heeft, kan daar geen mede-proever worden. Zo telt niemand dubbel.
- **Gedeeld of privé:**
  - Standaard zien alle gebruikers je proefnotitie.
  - Met **🔒 Alleen voor mij** is een notitie alleen voor jou zichtbaar. Bij een nieuwe fles die je zelf toevoegt, geldt dat ook voor de fles.
  - Privé-notities en privé-flessen staan nooit op een openbare deelpagina. Een privé-fles kan niet gedeeld worden.
- **Meerdere proevers per wijn:** iedereen kan een eigen notitie toevoegen aan een wijn die een ander heeft ingevoerd: via **+ → Proefnotitie bij een fles uit de lijst**, of via de knop in de wijn zelf. De app waarschuwt als je een wijn toevoegt die al in de lijst staat.
- **Totaaloverzicht voor iedereen:**
  - zoeken in naam, druif, aroma en notitie
  - filteren op proever, type, land, regio, druif, jaartal (van–tot), minimale score, gekocht/gekregen, maximale prijs, "nog eens kopen" en "op voorraad"
  - sorteren op datum, score, jaartal, prijs of naam
- **Delen:**
  - **Deel met foto** opent het deelmenu van de telefoon, met de foto van de fles plus tekst en link (bijvoorbeeld naar WhatsApp).
  - **WhatsApp** opent WhatsApp met tekst en een link naar een openbare alleen-lezen pagina van die ene wijn. WhatsApp toont daarbij de foto als preview.
  - Het totaaloverzicht blijft achter de pincode.
- **Overig:** exporteren naar CSV (Excel), pincode wijzigen, donkere modus, en op het beginscherm te zetten als app.
- **Wijnkelder (alleen Angela en Tije):** zie *Koppeling met de wijnkelder* hieronder. Proef een fles uit jullie wijnkelder, met de gegevens en etiketfoto uit de kelder, en verplaats daarna de gedronken fles(sen) naar de historie van de wijnkelder.

## Koppeling met de wijnkelder

Proefnotities maak je voortaan hier, ook voor wijnen uit de wijnkelder van Angela en Tije (https://tj-strataig.github.io/wijnkelder/). De wijnkelder houdt alleen de voorraad bij.

- **Alleen voor Angela en Tije.** De server staat het koppelen alleen toe voor de accounts in `CELLAR_USERS` (`angela,tije` in `worker/wrangler.toml`). Dorien ziet geen wijnkelderknoppen en krijgt op alle wijnkelderroutes een 403.
- **Koppelen:** *Profiel → Koppel met wijnkelder*. Je logt in de wijnkelder in met je eigen passkey en geeft toestemming. Daarna kom je terug op `#/wijnkelder-koppeling`; dat werkt ook als de wijnkelder in een ander venster opende, zoals Safari buiten de app op het beginscherm. De server controleert dat de voornaam van het wijnkelderaccount gelijk is aan die van jouw account, en dat een wijnkelderaccount aan maar één Wijnnotities-account hangt. De toegangssleutel staat versleuteld (AES-GCM, afgeleid van `SESSION_SECRET`) in D1 en komt nooit in de browser.
- **Fles uit de wijnkelder:** *+ → Fles uit de wijnkelder*. Je ziet de wijnen met voorraad. Kies er een: de gegevens (wijnhuis, naam, jaargang, type, herkomst, druiven, alcohol, inhoud, drinkvenster, beschrijving) en de etiketfoto's (voorkant, en de achterkant als die in de wijnkelder staat) komen mee, zonder aankoopprijs of kelderlocatie. Heeft de ander die wijn net toegevoegd en heb jij er nog geen notitie bij, dan schrijf je je notitie bij dezelfde fles. Anders komt er een nieuwe fles bij. Een link vanuit de historie van de wijnkelder (`#/wijnkelder/<id>`) werkt hetzelfde.
- **Naar de historie:** na het opslaan van je notitie vraagt de app of de fles naar de historie in de wijnkelder moet. Je kiest welke fles(sen); bij meerdere flessen zie je per fles de plek en aankoopdatum. Kies je *Nee*, dan kan het later via de knop op de wijnpagina.
- **Oude proefnotities overzetten:** *Profiel → Proefnotities uit de wijnkelder overzetten*. Je eigen notities uit de wijnkelder komen mee, met de etiketfoto's (voor- en achterkant). Scores worden omgerekend naar sterren zoals de wijnkelder ze toonde: score / 20, afgerond op halve sterren, minimaal 0,5. Dus 90 = 4,5, 86 = 4,5 en 80 = 4. Kleur, neus, smaak en afdronk, notities, gelegenheid, gerecht en "opnieuw kopen" gaan naar de overeenkomende velden. Per fles heeft iedereen één notitie; heb je dezelfde kelderwijn vaker geproefd, dan komt elke notitie bij een eigen fles. Opnieuw overzetten slaat al overgezette notities over. Overgezette notities zijn gedeeld, zoals elke notitie die niet op *Alleen voor mij* staat. Etiketfoto's in HEIC-formaat kunnen niet worden overgenomen; dat meldt de app.
- **Ontkoppelen** in Profiel trekt ook de sleutel in de wijnkelder in. Intrekken kan ook in de wijnkelder (*Instellingen → Gekoppelde apps*); Wijnnotities merkt dat bij de volgende aanroep.
- **Instellingen** in `worker/wrangler.toml`:
  - `CELLAR_USERS`: wie mag koppelen;
  - `CELLAR_API_URL`: adres van de wijnkelder-API;
  - `CELLAR_APP_URL`: adres van de wijnkelder-webapp.
  
  Het terugkeeradres is `<APP_URL-origin>/#/wijnkelder-koppeling` en moet exact gelijk zijn aan `WIJNNOTITIES_REDIRECT` in de wijnkelder. De vlag `global_fetch_strictly_public` zorgt dat de Worker de wijnkelder-API via het openbare internet aanroept; zonder die vlag kan Cloudflare een aanroep tussen Workers van hetzelfde account weigeren.
- **Migratie** `0006_wijnkelder.sql` wordt bij de uitrol automatisch uitgevoerd.

## Hoe het in elkaar zit

De app staat op **https://wijnnotities.pages.dev**. Ook de deellinks (`https://wijnnotities.pages.dev/s/…`) en de foto's staan op dat adres.

```
web/      De webapp (HTML/CSS/JS)                         ┐
pages/    Cloudflare Pages-project "wijnnotities":        ├→ https://wijnnotities.pages.dev
            stuurt /api, /photo en /s door naar de Worker ┘
worker/   API, database, foto's, AI en deelpagina's       → Cloudflare Worker "wijnapp-api"
            ├─ D1  (SQLite-database: gebruikers, wijnen, notities)
            ├─ R2  (opslag van de foto's)
            └─ Claude API (wijnherkenning op de foto's)
redirect/ Doorverwijzing van het oude GitHub Pages-adres naar het nieuwe adres
```

Alles wordt automatisch vanuit deze GitHub-repository uitgerold via GitHub Actions zodra er iets op `main` verandert. Het Pages-project wordt bij de eerste uitrol vanzelf aangemaakt.

### Kosten

| Onderdeel | Kosten |
|---|---|
| Cloudflare Pages, Workers en D1 | Gratis plan: 100.000 verzoeken per dag, 5 GB database. |
| Cloudflare R2 (foto's) | De eerste 10 GB per maand is gratis. Cloudflare kan bij het activeren om een betaalmethode vragen. |
| GitHub Pages (alleen de doorverwijzing) | Gratis voor een publieke repository. |
| Claude API | Je betaalt per gebruik: naar schatting een paar cent per herkende foto. |

## Eenmalig instellen

### 1. Cloudflare

1. Maak de database aan op de pagina **D1 SQL database** → **Create Database**, met de naam `wijnapp`. Kopieer het **Database ID**.
2. Activeer **R2** via **Storage & databases → R2 → Overview**. De bucket `wijnapp-fotos` wordt bij de eerste uitrol automatisch aangemaakt.
3. Maak een API-token aan via **https://dash.cloudflare.com/profile/api-tokens** → **Create Token** → eigen token.
   - Kies bij de rechten je eigen account en zoek met *Search for permission groups* deze rechten op:

     | Recht | Niveau |
     |---|---|
     | Workers Scripts | Edit |
     | D1 | Edit |
     | Workers R2 Storage | Edit |
     | Cloudflare Pages | Edit |
     | Account Settings | Read |

   - Bewerk het token later altijd via deze profielpagina, niet via de R2-pagina. Die laatste toont alleen R2-rechten.
4. Kopieer je **Account ID**: druk in het dashboard op **Ctrl/Cmd+K** en zoek op `Copy account ID`.

### 2. Claude API-sleutel

Maak op **https://platform.claude.com/settings/keys** een API-sleutel aan (begint met `sk-ant-`) en zet er wat tegoed op.

### 3. GitHub-repository

**Settings → Secrets and variables → Actions → *Secrets***:

| Naam | Waarde |
|---|---|
| `CLOUDFLARE_API_TOKEN` | het Cloudflare API-token (begint met `cfut_`) |
| `CLOUDFLARE_ACCOUNT_ID` | je Cloudflare Account ID |
| `ANTHROPIC_API_KEY` | de Claude API-sleutel (begint met `sk-ant-`) |
| `INITIAL_PINS` | startpincodes, bv. `angela:4821,dorien:1937,tije:6054` |
| `RESEND_API_KEY` | (optioneel) API-sleutel van [Resend](https://resend.com) voor de e-mail bij een geblokkeerd account (begint met `re_`) |
| `ALERT_EMAIL` | (optioneel) ontvanger van die e-mail; zonder eigen domein bij Resend moet dit het e-mailadres van je Resend-account zijn |

**Settings → Secrets and variables → Actions → *Variables***:

| Naam | Waarde |
|---|---|
| `D1_DATABASE_ID` | het Database ID van de D1-database `wijnapp` |

Automatisch geregeld, hoef je niet in te stellen:
- `SESSION_SECRET` wordt bij de eerste uitrol willekeurig aangemaakt en in Cloudflare bewaard.
- Het adres van de app wordt opgezocht bij Cloudflare (`wijnnotities.pages.dev`). Wil je een eigen domein, zet dan de variabele `APP_URL`.

Voor de doorverwijzing vanaf het oude adres staat **Settings → Pages → Source** op **GitHub Actions**.

### 4. Uitrollen

1. Zet de code op `main`, bijvoorbeeld door een pull request te mergen. De workflow **Uitrollen naar Cloudflare** draait dan vanzelf.
2. Controleer onder **Actions** of hij groen is.
3. Open **https://wijnnotities.pages.dev** op je telefoon en zet de app op je beginscherm:
   - iPhone: Safari → Deel → *Zet op beginscherm*
   - Android: Chrome-menu → *Toevoegen aan startscherm*

## Pincodes

- **Eerste keer inloggen:** iedereen logt in met de startpincode uit `INITIAL_PINS` en moet daarna direct een eigen pincode kiezen. Daarvoor werkt de app niet.
- **Zwakke pincodes:** 4× hetzelfde cijfer (1111), een reeks (1234, 4321) en een herhaald paar (1212) worden geweigerd.
- **Pincode wijzigen:** kan altijd onder **Profiel**. Daarbij word je op je andere apparaten uitgelogd.
- **Vandaag 5× fout en geblokkeerd?** Log in op een apparaat waar je al bent ingelogd, of wacht tot de volgende dag (01:00 of 02:00 Nederlandse tijd). Vrijgeven kan ook in het Cloudflare-dashboard (D1 → `wijnapp` → Console): `DELETE FROM daily_counters WHERE kind = 'login' AND user_id = 'tije';`
- **Telefoon kwijt?** Gebruik **Profiel → Uitloggen op alle apparaten**, of wijzig je pincode.
- **Pincode vergeten?** Voer in het Cloudflare-dashboard (D1 → `wijnapp` → Console) uit:
  ```sql
  UPDATE users SET pin_hash = NULL, pin_salt = NULL, pin_is_initial = 1 WHERE id = 'dorien';
  DELETE FROM login_attempts WHERE user_id = 'dorien';
  DELETE FROM daily_counters WHERE kind = 'login' AND user_id = 'dorien';
  ```
  Daarna geldt weer de startpincode uit `INITIAL_PINS`, en die moet dan opnieuw worden gewijzigd.

## Privacy en beveiliging

- **Inloggen:**
  - Het overzicht, de notities en het toevoegen of wijzigen werken alleen na inloggen.
  - Pincodes worden gehasht opgeslagen (PBKDF2-SHA256 met een unieke salt per gebruiker).
  - Sessies zijn ondertekend (HMAC) en 180 dagen geldig.
- **Bescherming tegen raden:**
  - Elke poging wordt vóór de controle in één databasestap geteld; een geslaagde poging telt achteraf niet mee. Ook veel pogingen tegelijk komen zo niet langs de blokkade.
  - Per account geldt een plafond van **5 foute pogingen per dag** (UTC-dag, dus tot 01:00 of 02:00 Nederlandse tijd), over alle netwerken en apparaten samen. Na elke foute poging zie je hoeveel pogingen je nog hebt; na de 5e is het account geblokkeerd tot dat tijdstip, ook voor de juiste pincode. Wie al ingelogd is, merkt niets.
  - Per netwerk (IP-adres, IPv6 per /64) wordt bijgehouden waar de foute pogingen vandaan kwamen, alleen ter informatie in de e-mail bij een blokkade.
  - Wie al ingelogd is, merkt niets van een blokkade.
  - Onder **Profiel** zie je hoeveel mislukte inlogpogingen er vandaag op jouw account zijn gedaan.
  - **E-mail bij een blokkade:** zodra een account de 5e foute pincode van de dag krijgt, gaat er één e-mail naar `ALERT_EMAIL`, met het account, het tijdstip, het aantal netwerken met foute pogingen en wat je kunt doen. Verstuurd via Resend, vanaf `onboarding@resend.dev`. Zonder `RESEND_API_KEY` of `ALERT_EMAIL` wordt er niets verstuurd; de uitrol waarschuwt dan.
- **CSV-export:** tekst die met `=`, `+`, `-` of `@` begint, krijgt een apostrof ervoor. Zo voert Excel (of Numbers, Google Sheets) iets als `=HYPERLINK(...)` uit een notitie nooit als formule uit.
- **Invoer:** datums (proefdatum, aankoopdatum) worden op de server alleen als echte datum `JJJJ-MM-DD` geaccepteerd, en de app en de deelpagina escapen alle tekst voordat die in de pagina komt.
- **Security-headers:**
  - De app heeft een strikte Content-Security-Policy (alleen eigen scripts en verbindingen), `nosniff` en een verbod op inbedden in een frame (`web/_headers`).
  - De API, de deelpagina's en de foto's hebben eigen strikte headers.
- **Foto's:**
  - De server controleert aan de inhoud of een upload echt een JPEG, PNG of WebP is.
  - Foto's staan op willekeurige, niet te raden adressen, zodat WhatsApp ze als preview kan tonen.
- **AI-kosten:**
  - Maximaal 50 AI-herkenningen per persoon per dag (`AI_DAILY_LIMIT` in `worker/wrangler.toml`). Mislukte herkenningen tellen niet mee.
  - Stel daarnaast een maandlimiet in op https://platform.claude.com.
- **Openbare deelpagina's:**
  - Die staan op `…/s/<id>`. Iedereen met de link kan ze bekijken; het id is willekeurig en niet te raden.
  - Op een deelpagina staan de foto, de wijn, de scores en de notities, en bij gekochte wijnen ook winkel en prijs.
  - Van wie een wijn gekregen is, staat er niet op.
- **Oud adres (`wijnapp-api….workers.dev`):**
  - Dat adres stuurt alleen nog oude deellinks door naar het nieuwe adres en toont oude foto's.
  - De API is daar niet meer bereikbaar.
- **Privé:** de server geeft privé-notities en privé-flessen alleen aan de maker. Andere gebruikers en de openbare deelpagina krijgen ze ook niet via de API.
- **Wie mag wat wijzigen:** alleen degene die een wijn heeft toegevoegd kan die bewerken of verwijderen. Iedereen beheert alleen de eigen proefnotitie.
- **Foto's naar Anthropic:** voor de herkenning gaan foto's naar de Claude API van Anthropic. Zet geen persoonlijke dingen in beeld.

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
npx wrangler dev --var "ALLOWED_ORIGINS:http://127.0.0.1:8788" --var "APP_URL:http://127.0.0.1:8788/"   # API op :8787

# in een tweede terminal: de app zoals op Cloudflare Pages (http://127.0.0.1:8788)
cd pages && rm -rf public && cp -r ../web public && echo 'window.WIJN_CONFIG = { apiUrl: "" };' > public/config.js
../worker/node_modules/.bin/wrangler pages dev --port 8788
```
