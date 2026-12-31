# Wijnproefnotities: instructies voor AI-assistenten

Geldt voor Claude Code en Codex. Deze repository heet `TJClaude`; de app heet Wijnproefnotities. De zusterapp staat in `TJ-Strataig/wijnkelder`.

<!-- gedeeld:begin — dit deel is gelijk in TJClaude en wijnkelder; wijzig het altijd in beide -->
## Samenwerken: Claude Code en Codex

Tije werkt met beide assistenten aan dezelfde code. Ze zien elkaars gesprekken en geheugen niet. **Alleen wat in GitHub staat, is gedeeld.**

| Waar | Wat staat er |
|---|---|
| `AGENTS.md` | Werkwijze, architectuur, valkuilen. Voor beide assistenten; `CLAUDE.md` verwijst er alleen naar. |
| `README.md` | Wat de app doet, instellen, uitrollen. Lang: zoek de paragraaf die je nodig hebt. |
| `docs/besluiten.md` | Keuzes van Tije, geparkeerd werk en open punten. |
| Open pull requests | Waar nu aan gewerkt wordt. |

**Voor je begint**
1. Haal de nieuwste `main` op en maak daar een nieuwe branch van: `claude/<onderwerp>` of `codex/<onderwerp>`.
2. Bekijk de open pull requests, ook hun bestanden. Raakt er een dezelfde bestanden of gebruikt die al een migratienummer, meld dat dan aan Tije.
3. Lees `docs/besluiten.md`. Draai een besluit niet terug zonder dat Tije erom vraagt.
4. **Grotere opdracht? Maak hem vooraf zichtbaar.** Raakt het werk meerdere schermen of onderdelen, de database of beide repositories, open dan direct na de eerste kleine commit een concept-pull request. Zet erin: het doel, welke onderdelen je gaat wijzigen en welk migratienummer je gebruikt. Bouw daarna pas verder. Een kleine wijziging mag meteen als gewone pull request.

**Tijdens het werk**
- Eén onderwerp per branch en per pull request. Werk niet op een branch van de andere assistent, tenzij Tije vraagt om dat werk over te nemen.
- Nooit rechtstreeks naar `main` pushen en nooit force-pushen op andermans branch.
- Is `main` intussen gewijzigd, voeg `main` dan samen in je branch en draai de controles opnieuw.
- Stop je halverwege, laat dan een concept-pull request achter met: wat af is, wat nog moet, wat getest is.

**Afronden**
- Open een pull request en vul het sjabloon in. Schrijf erbij wat je *niet* hebt getest.
- **Samenvoegen naar `main` zet de app live. Dat gebeurt alleen na uitdrukkelijk akkoord van Tije voor die pull request.** Een opdracht om iets te bouwen is geen akkoord om samen te voegen.

**De andere assistent kijkt na bij database, beveiliging en de koppeling**
- Dit geldt voor een pull request die een van deze dingen wijzigt: het databaseschema, een migratie of bestaande gegevens; inloggen, rechten, sessies, sleutels, privacy of openbare pagina's; de koppeling tussen de twee apps. Andere pull requests hoeven niet te worden nagekeken. Twijfel je, laat het dan nakijken.
- De bouwer vult *Nakijken* in het sjabloon in en vraagt Tije om de andere assistent het nummer van de pull request te geven. De assistenten kunnen elkaar niet zelf oproepen.
- De nakijker leest de hele wijziging, draait de controles en wijzigt niets op de branch. Het oordeel komt als reactie op de pull request en begint met *Nagekeken door Claude Code* of *Nagekeken door Codex*, met de beoordeelde commit, wat is gecontroleerd en wat moet veranderen. Beide assistenten werken onder het GitHub-account van Tije, dus een formele goedkeuring in GitHub kan niet.
- Een gevonden beveiligingslek dat al live staat, meld je alleen aan Tije en niet in de reactie.
- De bouwer verwerkt de punten of legt uit waarom niet. Verandert daarna de code, dan kijkt de nakijker die wijziging ook na.
- Vraag Tije pas daarna om akkoord. Nakijken vervangt dat akkoord niet. Alleen Tije kan besluiten het nakijken over te slaan.

**Documentatie hoort bij de wijziging, in dezelfde pull request**
- Gedrag, scherm, instelling of limiet gewijzigd: pas de paragraaf in `README.md` aan. Verwijder wat niet meer klopt; zet er geen nieuwe versie naast.
- Beveiliging of privacy gewijzigd: pas ook de beveiligingstekst aan (wijnkelder: `SECURITY.md`; TJClaude: README, *Privacy en beveiliging*).
- Architectuur, opdrachten, migratieregels of uitrol gewijzigd: pas `AGENTS.md` aan.
- Tije maakt een blijvende keuze, parkeert iets of een open punt is klaar: pas `docs/besluiten.md` aan.
- Spreken code en documentatie elkaar tegen, dan geldt de code. Herstel de tekst en meld het.

**Taal en stijl**
- Antwoord Tije in het Nederlands, kort en feitelijk. Controleer beweringen; zeg het als iets een aanname is.
- Teksten in de app, documentatie, commits en pull requests zijn Nederlands. Volg de stijl van de bestaande code; geen nieuwe afhankelijkheden zonder reden.

**Deze repository is openbaar**
- Zet nooit sleutels, wachtwoorden, codes, e-mailadressen, gegevens uit de database of nog niet opgeloste beveiligingslekken in code, documentatie, commits, pull requests of logs. Meld een lek alleen aan Tije.
- Productiegeheimen staan in GitHub Actions en Cloudflare. Vraag er niet om en zet ze niet in een ontwikkelomgeving. Vervang `SESSION_SECRET` nooit.
- Voer zonder akkoord van Tije niets uit op productie: geen `wrangler deploy`, geen opdracht met `--remote`, geen handmatige start van een uitrol.

## Twee apps, één keten

| | Wijnproefnotities | Wijnkelder |
|---|---|---|
| Repository | `TJ-Strataig/TJClaude` | `TJ-Strataig/wijnkelder` |
| Doel | Wijn proeven, notities, groepen, delen | Voorraad, historie, drinkvensters, AI-sommelier |
| Adres | https://wijnproefnotities.app | https://wijnkelder.wijnproefnotities.app |
| Oud adres, blijft werken | `wijnnotities.pages.dev` | `tj-strataig.github.io/wijnkelder` |
| API | Worker `wijnapp-api`, TypeScript | Worker `wijnkelder-api`, JavaScript |
| Databasemigratie | Automatisch bij de uitrol | Met de hand, door Tije |

In de code en oudere teksten heet Wijnproefnotities ook *Wijnnotities* of *wijnapp*. De "Wijnkelder-app" en "de Sommelier" horen bij `wijnkelder`.

De apps praten via `/api/link/*` en `/api/links/*` van de wijnkelder. Wijzig je die koppeling, controleer dan altijd beide kanten:

| Onderdeel | TJClaude | wijnkelder |
|---|---|---|
| Koppel-API | `worker/src/cellar.ts` | `api/src/links.js`, `api/src/tastingSync.js` |
| Terugkeeradres, moet exact gelijk zijn | variabele `APP_URL` in GitHub + `#/wijnkelder-koppeling` | `WIJNNOTITIES_REDIRECT` in `api/wrangler.toml` |
| Adres van de andere app | `CELLAR_API_URL`, `CELLAR_APP_URL` in `worker/wrangler.toml` | `WIJNNOTITIES_URL` in `web/config.js` |

Zijn er wijzigingen in beide repositories nodig, maak dan twee pull requests die naar elkaar verwijzen en schrijf op welke eerst live moet. Meestal is dat de wijnkelder-API, die met de oude Wijnproefnotities moet blijven werken.

Passkeys horen bij een domein. Wijzig `APP_URL`, `ORIGIN` of `RP_ID` nooit zonder overleg: bestaande passkeys werken dan niet meer.
<!-- gedeeld:eind -->

## Architectuur van deze repository

```
web/       Webapp: HTML, CSS en JavaScript zonder bouwstap (app.js is het grootste deel)
pages/     Cloudflare Pages-project "wijnnotities"; stuurt /api, /photo en /s door naar de Worker
worker/    API in TypeScript, Cloudflare Worker "wijnapp-api"
  src/index.ts     router
  src/accounts.ts  accounts, 2FA, beheer      src/passkeys.ts  passkeys
  src/spaces.ts    omgevingen en groepen      src/wines.ts     flessen en notities
  src/cellar.ts    koppeling met de wijnkelder
  src/ai.ts        etiketherkenning (Claude)  src/demo.ts      openbare demo
  migrations/      D1-migraties
redirect/  Doorverwijzing vanaf het oude GitHub Pages-adres
```

Gegevens staan in D1 (`wijnapp`), foto's in R2 (`wijnapp-fotos`).

## Controleren

Node 22, zoals in de uitrol.

```bash
cd worker
npm ci
npx tsc --noEmit
npm test
```

Op elke pull request naar `main` voert `.github/workflows/checks.yml` dezelfde stappen uit zonder repositorygeheimen of uitrol. Draai ze ook lokaal. De uitrol herhaalt de typecontrole. De gedragstests in `worker/test/` draaien op Node 22.15 of hoger, zonder productieverbinding. Controleer gewijzigd gedrag lokaal in de browser (README, *Lokaal ontwikkelen*), op telefoonbreedte en in licht en donker, en schrijf in de pull request wat je hebt bekeken.

## Database

- Migraties staan in `worker/migrations/` als `NNNN_naam.sql`. Pak het eerstvolgende vrije nummer, ook gerekend met open pull requests.
- **Bij de uitrol draaien nieuwe migraties automatisch op de echte database, vóór de nieuwe API live is.** Een migratie moet dus ook met de draaiende versie werken: toevoegen mag, hernoemen of verwijderen niet in dezelfde stap.
- Wijzig nooit een migratie die al op `main` staat; maak een nieuwe.
- Test lokaal met `npm run db:migrate:local`. Gebruik `db:migrate:remote` niet.
- Verwijdert of wijzigt een migratie bestaande gegevens, zet dat dan bovenaan de pull request.

## Uitrol

Samenvoegen naar `main` start `.github/workflows/deploy.yml` als er iets wijzigt in `worker/`, `web/`, `pages/` of dat bestand zelf: typecontrole, migraties, API, webapp. Alleen documentatie wijzigen rolt niets uit. Controleer daarna of de workflow is geslaagd, en bekijk de app pas na ongeveer een minuut.

## Valkuilen

- `web/tasting.js` en `worker/src/tasting.ts` beschrijven hetzelfde formulier (SDEN en WSET). Houd ze gelijk.
- De uitrol zet `?v=<commit>` achter `styles.css`, `config.js`, `app.js`, `tasting.js`, `csv.js` en `passkeys.js`. Voeg je een los script toe, pas dan ook die stap in `deploy.yml` aan, anders ziet niet iedereen de nieuwe versie.
- Nieuwe API-routes zijn in de demo dicht. Hoort een scherm in de demo, voeg de leesroute dan toe in `handleDemo` in `worker/src/demo.ts`.
- De server bepaalt wie iets mag zien: alleen actieve leden van de omgeving, en privé-notities alleen de maker. Controleer dat bij elke nieuwe route.
