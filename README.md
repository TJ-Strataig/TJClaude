# Wijnproefnotities

Een mobiele webapp om wijnproefnotities bij te houden en te delen. Begonnen voor Angela, Dorien en Tije; nieuwe gebruikers kunnen zich aanmelden en krijgen na goedkeuring door Tije een eigen, privé omgeving.

**Verder werken aan de code, met Claude Code, Codex of zelf?** Lees eerst [AGENTS.md](AGENTS.md) (werkwijze, architectuur, database, uitrol) en [docs/besluiten.md](docs/besluiten.md) (keuzes en open punten).

**Wat kan de app?**

- **Inloggen:** met een passkey (Face ID, vingerafdruk of de pincode van je apparaat, zonder wachtwoord), of met e-mailadres, een sterk wachtwoord en 2FA: een code per e-mail of uit een authenticator-app. Inloggen met een pincode kan niet meer; wie nog niet is overgestapt, krijgt van de beheerder een overstaplink (zie *Overstaplink*).
- **Opstarten:** lukt het tijdelijk niet om je profiel op te halen, kies dan **Opnieuw proberen**. Bij een verlopen sessie log je opnieuw in.
- **Wijn toevoegen in drie stappen:**
  1. Foto van de voorkant maken of kiezen, en optioneel ook van het achteretiket.
  2. De AI (Claude) herkent de wijn op basis van één of beide foto's, en jij controleert het resultaat en keurt het goed.
  3. Proefnotitie invullen.
- **Etiketfoto’s:** bij gelijktijdige vervanging blijft de eerste opgeslagen wijziging behouden. Herlaad de wijn voordat je het opnieuw probeert. De app ruimt ongebruikte bestanden op en probeert dit bij een tijdelijke opslagstoring ’s nachts opnieuw.
- **Wat de AI invult:** producent, naam, jaartal, type, land, regio, appellation, classificatie, druiven, alcohol, flesformaat, drinkvenster en een korte achtergrond. Alles blijft aanpasbaar.
- **Eerst de methode kiezen:** bij elke nieuwe proefnotitie kies je **SDEN** (het proefformulier) of **WSET** (niveau 3). De methode staat bij de notitie, op de deelpagina en in de CSV-export. Een opgeslagen notitie houdt zijn methode; notities van vóór deze keuze zijn SDEN. De indeling staat in `web/tasting.js` en `worker/src/tasting.ts` (houd ze gelijk).
- **WSET (niveau 3):**
  - **Uiterlijk:** helderheid, intensiteit en kleur, met de vaste WSET-kleurschaal per wijnsoort.
  - **Geur:** conditie, geurintensiteit, primaire, secundaire en tertiaire aroma's, en ontwikkeling.
  - **Smaak:** zoetheid, zuren, tannine, alcohol, body, mousse, smaakintensiteit, primaire, secundaire en tertiaire smaken, en afdronk. Waar WSET vijf stappen heeft, zijn dat er hier ook vijf (gemiddeld(-), gemiddeld, gemiddeld(+)).
  - **Conclusie:** kwaliteitsniveau en drinkrijpheid, plus de persoonlijke score in sterren.
  - De wijnkelder krijgt de aroma's als één lijst, en mousse en drinkrijpheid in de toelichting.
  - Het WSET-schema is auteursrechtelijk beschermd en WSET is een merk; WSET vraagt schriftelijke toestemming voor reproductie ([voorwaarden](https://wsetglobal.com/qualifications/25.asp)).
- **SDEN (het proefformulier):**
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
  - Mede-proevers kunnen de inhoud mee bewerken of zichzelf uit de notitie halen. Alleen de maker past aan wie er bij horen en of de notitie privé is.
  - Wie bij een fles al een eigen notitie heeft, kan daar geen mede-proever worden. Zo telt niemand dubbel.
- **Omgevingen:** iedereen heeft een eigen **privé-omgeving** die alleen hij of zij ziet, en kan in **groepen** zitten waarin de leden elkaars flessen zien en samen notities maken. Bij het toevoegen kies je waar de fles komt.
- **Gedeeld of privé binnen een groep:**
  - Standaard zien alle leden van de groep je proefnotitie.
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
  - Een openbare deellink staat alleen aan voor flessen waarvoor je dat bewust aanzet (**Deellink aanzetten** in de wijn); dat kan alleen wie de fles heeft toegevoegd. Bestaande flessen van Angela, Dorien en Tije en nieuwe flessen in hun groep staan standaard aan, zoals voorheen.
  - Het totaaloverzicht blijft achter de login.
- **Demo:** de beheerder kan een openbare demo met verzonnen wijnen openzetten, voor een aantal dagen en met een pincode (zie *Demo*).
- **Overig:** een actuele CSV-export van zichtbare wijnen en proefnotities (zonder fotobestanden), wachtwoord wijzigen, account verwijderen, een privacyverklaring (`#/privacy`), donkere modus, en op het beginscherm te zetten als app.
- **Wijnkelder (Angela en Tije, en wie van de beheerder een eigen wijnkelder kreeg):** zie *Koppeling met de wijnkelder* hieronder. Proef een fles uit jullie wijnkelder, met de gegevens en etiketfoto uit de kelder, en verplaats daarna de gedronken fles(sen) naar de historie van de wijnkelder. Je proefnotitie komt vanzelf ook in de wijnkelder (historie en smaakprofiel).

## Accounts, omgevingen en groepen

### Aanmelden (nieuwe gebruikers)

1. Op het inlogscherm: **Account aanmaken** met voornaam, achternaam, e-mailadres en wachtwoord. In de app zien anderen alleen de voornaam; de achternaam ziet alleen de beheerder (in **Beheer** en in de aanmeldmail).
2. Bevestigen via de link in de e-mail (24 uur geldig, één keer te gebruiken).
3. Inloggen en 2FA kiezen:
   - **Passkey** (makkelijkst en veiligst): zie *Inloggen met een passkey*.
   - **Code per e-mail**: bij inloggen op een nieuw apparaat komt er een code van 6 cijfers in je mail (10 minuten geldig, één keer te gebruiken).
   - **Authenticator-app** (bijv. Google Authenticator, Microsoft Authenticator, 1Password): op de telefoon opent de knop de app direct, anders typ je de getoonde sleutel over. Daarna krijg je 10 herstelcodes voor als je telefoon kwijt is: bewaar die.

   Wisselen kan later onder **Profiel → Account** (met je wachtwoord).
4. Tije krijgt een e-mail en keurt de aanmelding goed onder **Profiel → Beheer**. Pas daarna kan de nieuwe gebruiker de app gebruiken; die krijgt daarvan een e-mail.

**Wachtwoordeisen:** minstens 12 tekens, niet je naam of e-mailadres, en niet voorkomend in bekende datalekken (gecontroleerd via [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords) met k-anonimiteit: alleen de eerste 5 tekens van een SHA-1-hash gaan de deur uit). Is die dienst onbereikbaar, dan gaat de aanmelding door zonder die controle.

### Inloggen met een passkey

Zelfde techniek als in de wijnkelder (WebAuthn, `worker/src/passkeys.ts`, `web/passkeys.js`, migratie `0018`).

- **Eenmalige vraag:** wie nog een code gebruikt, krijgt bij de eerstvolgende keer openen de vraag om over te stappen. *Nu niet* wordt bij het account onthouden; later kan het onder **Profiel → Account**. De vraag komt alleen op het adres van `APP_URL` en op een apparaat dat zelf passkeys kan maken; anders blijft hij staan voor een volgende keer.
- **De passkey vervangt de code** (per e-mail of uit de app). Instellen kan met je wachtwoord, of zonder als je minder dan 10 minuten geleden inlogde. Je krijgt 10 herstelcodes en op je andere apparaten word je uitgelogd.
- **Meer apparaten:** passkeys synchroniseren meestal via iCloud of Google. Op een ander apparaat log je in met de QR-code die de browser toont; daarna voeg je daar in Profiel een eigen passkey toe (max. 10).
- **Apparaat kwijt:** log in met je wachtwoord en een herstelcode, of laat de beheerder 2FA uitzetten.
- **Passkey verwijderen** kan in Profiel met je wachtwoord, of zonder als je minder dan 10 minuten geleden inlogde. De laatste blijft staan. Een nieuw wachtwoord verwijdert geen passkeys: verwijder een passkey die je niet kent dus zelf.
- **Terug naar een code** kan in Profiel met je wachtwoord; je passkeys vervallen dan.
- **Een passkey hoort bij het domein van `APP_URL`.** Verandert dat domein, dan werken bestaande passkeys niet meer en heeft iedereen een herstelcode nodig. Op het oude adres `wijnnotities.pages.dev` verwijst het inlogscherm naar het juiste adres. Staat de app nog vanaf het oude adres op het beginscherm, dan legt de app uit hoe je hem opnieuw toevoegt (een link zou een browservenster binnen de app openen).

### Overstappen (Angela, Dorien en Tije)

Zodra het e-mailadres van de app is ingesteld (zie *Eigen domein voor de app en de e-mail*), vroeg de app na het inloggen met pincode om eenmalig over te stappen (de pincode-login is inmiddels afgeschaft; zie *Overstaplink*): e-mailadres + wachtwoord kiezen, e-mail bevestigen en 2FA kiezen (code per e-mail of authenticator-app). Daarna werkt de pincode niet meer en log je overal opnieuw in met e-mail, wachtwoord en 2FA. Alle bestaande flessen en notities blijven gewoon in de groep **Angela, Dorien & Tije**. Geen goedkeuring nodig. Na elke afgeronde overstap krijgt de beheerder een mail (naam en e-mailadres); was jij of die persoon het niet, blokkeer het account dan direct in **Beheer**.

**Tije eerst:** beheer (goedkeuren van nieuwe gebruikers) kan alleen na inloggen met e-mail, wachtwoord en 2FA. Als beheerder gebruik je een passkey of de authenticator-app, geen e-mailcode: wie het beheerdersaccount overneemt, kan gebruikers goedkeuren, verwijderen en hun 2FA uitzetten.

### Omgevingen en groepen

- **Privé:** wat je hier toevoegt, ziet alleen jij. Dit is de standaard voor nieuwe gebruikers.
- **Groepen** (onder **Profiel → Groepen**):
  - Iedereen kan groepen aanmaken (max. 20) en goedgekeurde gebruikers uitnodigen op e-mailadres (max. 30 leden per groep).
  - **Uitnodigingslink:** elk lid kan voor de groep een link maken en delen via WhatsApp of een andere app (één link per groep). De link is 7 dagen geldig en voor meer mensen te gebruiken; de maker van de groep kan hem intrekken. Hij vervalt ook als de maker een lid verwijdert of als een lid de groep verlaat. Wie een account heeft, wordt na bevestigen meteen lid. Wie nog geen account heeft, meldt zich via de link aan en wordt lid zodra de beheerder de aanmelding goedkeurt (in **Beheer** staat bij welke groep dat is). Zie `worker/src/groupLinks.ts` en migratie `0016`.
  - Een uitnodiging per e-mail moet eerst geaccepteerd worden; daarna zien de leden elkaars flessen in die groep en kunnen ze samen proeven (**👥 Geproefd door**) of een eigen notitie toevoegen.
  - De maker kan de groep hernoemen, leden verwijderen en de groep verwijderen zolang er geen flessen in staan. Leden kunnen een groep verlaten.
  - Max. 20 uitnodigingen per e-mail per gebruiker per dag (elke uitnodiging is een mail; zo kan niemand het mailtegoed opmaken).
  - **Vertrekken of verwijderd worden:** je eigen flessen waar alleen jij een notitie bij hebt, gaan mee naar je privé-omgeving (zonder openbare deellink). Flessen waar anderen ook bij hebben geproefd, en je notities bij flessen van anderen, blijven in de groep.
  - Bij gelijktijdig bewerken van een notitie krijgt de tweede schrijver een melding en blijft de eigen invoer in beeld. Binnen een groep kan een notitie nog steeds **🔒 Alleen voor mij** zijn.
- **Verplaatsen:** de maker van een fles kan die naar een andere omgeving verplaatsen, als alle proevers van die fles daar lid zijn.
- **Filter:** bovenaan de lijst kies je *Alles*, *Privé* of een groep.
- Notities uit andere omgevingen zijn nooit zichtbaar: de server geeft alleen flessen uit omgevingen waarvan je actief lid bent.

### Limieten voor nieuwe gebruikers

| Wat | Nieuwe gebruikers | Angela, Dorien, Tije |
|---|---|---|
| Nieuwe proefnotities (incl. nieuwe flessen, mislukte opslag telt niet mee) | standaard 15 per dag, 30 per 7 dagen; per gebruiker aan te passen in **Beheer** | altijd onbeperkt |
| AI-herkenningen | 5 per dag (`NEW_USER_AI_DAILY_LIMIT`) | 50 per dag (`AI_DAILY_LIMIT`) |

Een dag is een UTC-dag (tot 01:00 of 02:00 Nederlandse tijd); de week is de afgelopen 7 dagen. Onder **Profiel** ziet iedereen het eigen gebruik.

### Beheer (alleen Tije)

Onder **Profiel → Beheer**: aanmeldingen goedkeuren of afwijzen, accounts blokkeren, deblokkeren en verwijderen, per gebruiker de limiet voor proefnotities instellen (per dag en per 7 dagen; leeg = standaard, 0 = geen nieuwe, of onbeperkt; je ziet ook het gebruik van vandaag en de afgelopen 7 dagen), en 2FA van een account uitzetten.

- **2FA uitzetten:** die persoon stelt 2FA opnieuw in bij de volgende keer inloggen, en heeft daarvoor alleen het wachtwoord nodig. Doe dit dus alleen als je (bijvoorbeeld telefonisch) zeker weet dat het verzoek van die persoon zelf komt. De gebruiker krijgt er een mail over.
- **Beheer kan tot 24 uur na het inloggen.** Daarna vraagt de app je opnieuw in te loggen (met je passkey, of met wachtwoord en 2FA-code). Zo kan iemand die je telefoon in handen krijgt terwijl je ingelogd bent, niet aan het beheer komen.
- **Naam of e-mailadres van iemand wijzigen** kan (nog) niet in de app, wel in het Cloudflare-dashboard (D1 → `wijnapp` → Console), bijv. `UPDATE users SET email = 'nieuw@voorbeeld.nl' WHERE id = 'u_…';`.

### Demo

Onder **Profiel → Beheer → Demo** zet Tije een openbare demo open op `#/demo`, voor 1 tot en met 90 dagen en met een pincode van 4 cijfers. De demo werkt hetzelfde als die van de wijnkelder.

- Bezoekers kijken mee als de verzonnen gebruiker Sophie, met eigen flessen, twee groepen, een uitnodiging en een gekoppelde wijnkelder. Alles is te bekijken en formulieren zijn in te vullen, maar de server weigert elke wijziging.
- **Na drie foute pincodes op rij**, over alle bezoekers samen, gaat de demo dicht, ook voor wie al binnen is. Er gaat dan een mail naar `ALERT_EMAIL`. Opnieuw openen kan alleen met een andere pincode dan de vorige. Een juiste pincode zet de teller terug op nul.
- **Los van echte gegevens:** de wijnen, notities en etiketten staan in de code (`worker/src/demoData.ts`, `demoLabel.ts`). Een bezoeker komt nooit bij de gewone routes, de foto-opslag, de AI of de wijnkelder. In de database staat alleen de stand (tabel `demo_access`, migratie `0015`), met de pincode als HMAC. De pincode geeft geen toegang tot een account.
- AI-herkenning geeft een vast voorbeeld. Foto's en wachtwoorden die een bezoeker invult, blijven op het apparaat.
- Een demobezoek geldt alleen in dat tabblad; een eigen login op hetzelfde apparaat blijft staan.
- Nieuwe API-routes zijn in de demo vanzelf dicht. Hoort een nieuw scherm ook in de demo te werken, voeg de leesroute dan toe in `handleDemo` (`worker/src/demo.ts`).

### Account verwijderen

Onder **Profiel → Account verwijderen** (met je wachtwoord), of door de beheerder in **Beheer**. Het account van de beheerder zelf kan niet worden verwijderd.

- Je privé-omgeving met alle flessen, notities en foto's wordt gewist, net als al je notities in groepen. Als mede-proever word je uit notities van anderen gehaald.
- Flessen die je in een groep toevoegde en waar anderen een eigen notitie bij hebben, blijven voor hen bestaan en gaan over naar degene met de oudste notitie. Andere flessen van jou worden verwijderd.
- Groepen die je maakte gaan over naar het lid dat het langst in de groep zit; zonder andere leden wordt de groep met alle flessen verwijderd.
- Ook de koppeling met de wijnkelder, e-maillinks, inlogcodes en tellers worden gewist. Je krijgt een bevestiging per mail.

**Wachtwoord vergeten:** via **Wachtwoord vergeten?** op het inlogscherm (link 1 uur geldig). 2FA blijft daarbij nodig.

**Telefoon met de authenticator-app kwijt:** log in met een herstelcode in plaats van de 2FA-code, of laat Tije 2FA uitzetten.

**Geen toegang meer tot je mailbox (bij een code per e-mail):** laat Tije 2FA uitzetten en je e-mailadres wijzigen (zie hierboven). Bij de volgende keer inloggen (met je wachtwoord) stel je 2FA opnieuw in; kies dan de authenticator-app.

### Wijnkelder

Angela en Tije koppelen met jullie gedeelde wijnkelder (vaste accounts `angela`, `tije`). Andere gebruikers kunnen alleen koppelen als de beheerder hun een **eigen wijnkelder** geeft (zie hieronder); zelf een wijnkelder aanvragen kan niet. Wie al een eigen wijnkelder heeft, kan daar wel een account in deze app aanvragen.

## Koppeling met de wijnkelder

Proefnotities maak je voortaan hier, ook voor wijnen uit de wijnkelder van Angela en Tije (https://wijnkelder.wijnproefnotities.app/). De wijnkelder houdt alleen de voorraad bij.

- **Wie mag koppelen:** de accounts in `CELLAR_USERS` (`angela,tije` in `worker/wrangler.toml`) met de gedeelde wijnkelder, en gebruikers aan wie de beheerder een eigen wijnkelder gaf (tabel `cellar_grants`, migratie `0011`). Anderen zien geen wijnkelderknoppen en krijgen op alle wijnkelderroutes een 403.
- **Eigen wijnkelder geven (alleen beheerder):** *Profiel → Beheer*, bij een actieve gebruiker *eigen wijnkelder geven*. De server vraagt met de wijnkelder-koppeling van de beheerder (`/api/link/admin/invites`) een uitnodiging aan voor een volledig eigen, lege wijnkelder die aan dit account is gebonden, en mailt de link (48 uur geldig, eenmalig) naar de gebruiker; de beheerder ziet de link ook. De gebruiker maakt in de wijnkelder een passkey aan en koppelt daarna via *Profiel → Koppel met wijnkelder*. Bij het koppelen geeft de wijnkelder terug voor welk account de uitnodiging was; alleen dat account kan koppelen (geen voornaamcontrole nodig). Daarna werkt alles zoals bij Angela en Tije, maar met de eigen kelder. *Toegang intrekken* verbreekt de koppeling en voorkomt opnieuw koppelen; de wijnkelder zelf schakel je uit in de wijnkelder (*Beheer → Eigen wijnkelders*). Vereist: de beheerder is zelf gekoppeld en de wijnkelder-API ondersteunt eigen wijnkelders.
- **Aangevraagd vanuit de wijnkelder:** iemand met een eigen wijnkelder zonder account hier kiest in de wijnkelder *Instellingen → Gekoppelde apps → Proefnotitieomgeving aanvragen* en komt op `#/registreren/<code>`. De server wisselt die eenmalige code (1 uur geldig) bij het registreren in en onthoudt de wijnkelder (tabel `cellar_requests`, migratie `0014`). Verder is het een gewone aanmelding: e-mail bevestigen, 2FA, goedkeuring in *Profiel → Beheer*, waar staat uit welke wijnkelder de aanvraag komt. Bij goedkeuren krijgt het account wijnkelder-toegang en legt de wijnkelder vast dat alleen dit account mag koppelen (`/api/link/admin/notes-requests`, met de koppeling van de beheerder; is die er niet, dan blijft de aanmelding wachten). De gebruiker koppelt daarna zelf met de eigen passkey. Een bestaand account kan zo niet aan een wijnkelder worden gebonden.
- **Koppelen:** *Profiel → Koppel met wijnkelder*. Je logt in de wijnkelder in met je eigen passkey en geeft toestemming. Daarna kom je terug op `#/wijnkelder-koppeling`; dat werkt ook als de wijnkelder in een ander venster opende, zoals Safari buiten de app op het beginscherm. Voor Angela en Tije controleert de server dat de voornaam van het wijnkelderaccount gelijk is aan die van jouw account (en dat het geen eigen wijnkelder van een ander is); bij een eigen wijnkelder moet het account precies het uitgenodigde account zijn. Een wijnkelderaccount hangt aan maar één Wijnproefnotities-account. De toegangssleutel staat versleuteld (AES-GCM, afgeleid van `SESSION_SECRET`) in D1 en komt nooit in de browser.
- **Fles uit de wijnkelder:** *+ → Fles uit de wijnkelder*. Je ziet de wijnen met voorraad. Kies er een: de gegevens (wijnhuis, naam, jaargang, type, herkomst, druiven, alcohol, inhoud, drinkvenster, beschrijving) en de etiketfoto's (voorkant, en de achterkant als die in de wijnkelder staat) komen mee, zonder aankoopprijs of kelderlocatie. Heeft de ander die wijn net toegevoegd en heb jij er nog geen notitie bij, dan schrijf je je notitie bij dezelfde fles. Anders komt er een nieuwe fles bij. Een link vanuit de historie van de wijnkelder (`#/wijnkelder/<id>`) werkt hetzelfde.
- **Synchroniseren:** knop *Synchroniseer met wijnkelder* boven de wijnlijst en in *Profiel*. Alleen zichtbaar voor wie toegang heeft tot een wijnkelder én gekoppeld is; de server controleert dat ook (`POST /api/cellar/sync`: anders 403 of 409).
  - De knop werkt alleen kelderwijnen bij die al in de lijst staan. Er komen geen wijnen bij: een nog niet geproefde wijn kies je via *+ → Fles uit de wijnkelder*.
  - Bijgewerkt worden de voorraad, lege velden en ontbrekende etiketfoto's. Heeft een wijn nog geen proefnotitie (gekozen, maar niet afgemaakt), dan neemt hij ook gewijzigde gegevens van de wijnkelder over.
  - Ligt een wijn niet meer in de kelder, dan wordt de voorraad 0. Synchroniseren verwijdert niets.
  - Het gaat in delen (hooguit 20 foto's en 30 wijzigingen per verzoek), vanwege de limieten van Cloudflare Workers.
- **Naar de historie:** na het opslaan van je notitie vraagt de app of de fles naar de historie in de wijnkelder moet. Je kiest welke fles(sen); bij meerdere flessen zie je per fles de plek en aankoopdatum. Kies je *Nee*, dan kan het later via de knop op de wijnpagina.
- **Proefnotities naar de wijnkelder:** een notitie bij een fles uit de wijnkelder gaat automatisch ook naar de wijnkelder, met je eigen koppelsleutel: na elke wijziging (op de achtergrond) en elke nacht om 03:17 UTC nog eens voor alle notities (vangt gemiste doorgiftes op; cron in `worker/wrangler.toml`). In de wijnkelder staat hij in de historie bij de gedronken fles (afgeboekt binnen 3 dagen van de proefdatum; samen geproefd = dezelfde fles), bij de wijn, in het smaakprofiel (ook aroma's, zuur, tannine, body, zoet en hout) en bij de Sommelier. Mede-proevers met een eigen koppeling krijgen de notitie ook in hun profiel. Wijzigen of verwijderen hier gaat daar mee; ook een fles verwijderen. **Privé-notities gaan niet mee** (en verdwijnen daar als je ze privé maakt). Bij grote lijsten stuurt de app de notities in delen via één verbinding (maximaal 4.000 notities en 8.000.000 bytes). Bij een mislukte overdracht verschijnt een melding in Profiel. De wijnkelder past de lijst pas toe als alle delen binnen zijn. Elke volledige lijst krijgt een oplopend nummer, zodat de wijnkelder vertraagde lijsten kan overslaan. Nieuwe sterwaarderingen worden punten (4,5 sterren = 90). Een overgezette oude wijnkeldernotitie wordt in de wijnkelder overgenomen, niet verdubbeld. Notities bij flessen die niet uit de wijnkelder komen, gaan nooit mee. Na ontkoppelen blijven al doorgegeven notities in de wijnkelder staan; daar kun je ze dan zelf verwijderen.
  - **Uitrol en herstel:** rol eerst de ontvangende versie van Wijnkelder uit. Migratie `0020` bewaart de laatste overdrachtsstatus per koppeling. Migratie `0019` voegt automatisch de teller `cellar_sync_counter` toe. Controleer bij herstel van een oudere database vóór hervatting van de synchronisatie dat de volgende lijst een hoger nummer krijgt dan alle al ontvangen lijsten. Na de eerste genummerde lijst per lid negeert Wijnkelder ook lijsten zonder nummer.
- **Oude proefnotities overzetten:** *Profiel → Proefnotities uit de wijnkelder overzetten*. Je eigen notities uit de wijnkelder komen mee, met de etiketfoto's (voor- en achterkant). Scores worden omgerekend naar sterren zoals de wijnkelder ze toonde: score / 20, afgerond op halve sterren, minimaal 0,5. Dus 90 = 4,5, 86 = 4,5 en 80 = 4. Kleur, neus, smaak en afdronk, notities, gelegenheid, gerecht en "opnieuw kopen" gaan naar de overeenkomende velden. Per fles heeft iedereen één notitie; heb je dezelfde kelderwijn vaker geproefd, dan komt elke notitie bij een eigen fles. Opnieuw overzetten slaat al overgezette notities over. Overgezette notities zijn gedeeld, zoals elke notitie die niet op *Alleen voor mij* staat. Etiketfoto's in HEIC-formaat kunnen niet worden overgenomen; dat meldt de app.
- **Ontkoppelen** in Profiel trekt ook de sleutel in de wijnkelder in. Intrekken kan ook in de wijnkelder (*Instellingen → Gekoppelde apps*); Wijnproefnotities merkt dat bij de volgende aanroep.
- **Instellingen** in `worker/wrangler.toml`:
  - `CELLAR_USERS`: wie mag koppelen;
  - `CELLAR_API_URL`: adres van de wijnkelder-API;
  - `CELLAR_APP_URL`: adres van de wijnkelder-webapp.
  
  Het terugkeeradres is `<APP_URL-origin>/#/wijnkelder-koppeling` en moet exact gelijk zijn aan `WIJNNOTITIES_REDIRECT` in de wijnkelder. De vlag `global_fetch_strictly_public` zorgt dat de Worker de wijnkelder-API via het openbare internet aanroept; zonder die vlag kan Cloudflare een aanroep tussen Workers van hetzelfde account weigeren.
- **Migraties** `0006_wijnkelder.sql`, `0012_kelderwijn_omgeving.sql` (zet kelderwijnen van gebruikers met een eigen wijnkelder in hun privé-omgeving), `0013_ongeproefde_kelderwijnen.sql` (ruimt wijnen zonder proefnotitie op die de eerste versie van de synchronisatieknop toevoegde; hun foto's verdwijnen de nacht erna) en `0014_proefnotities_aanvraag.sql` (aanvragen vanuit de wijnkelder) worden bij de uitrol automatisch uitgevoerd.

## Hoe het in elkaar zit

De app staat op **https://wijnproefnotities.app** (GitHub-variabele `APP_URL`). Ook de deellinks (`https://wijnproefnotities.app/s/…`) en de foto's staan op dat adres. Het oude adres `https://wijnnotities.pages.dev` blijft werken.

```
web/      De webapp (HTML/CSS/JS)                         ┐
pages/    Cloudflare Pages-project "wijnnotities":        ├→ https://wijnproefnotities.app
            stuurt /api, /photo en /s door naar de Worker ┘
worker/   API, database, foto's, AI en deelpagina's       → Cloudflare Worker "wijnapp-api"
            ├─ D1  (SQLite-database: gebruikers, wijnen, notities)
            ├─ R2  (opslag van de foto's)
            └─ Claude API (wijnherkenning op de foto's)
redirect/ Doorverwijzing van het oude GitHub Pages-adres naar het nieuwe adres
```

De app wordt automatisch uitgerold via GitHub Actions zodra er op `main` iets verandert in `worker/`, `web/`, `pages/` of het uitrolscript. Alleen documentatie wijzigen rolt niets uit. Het Pages-project wordt bij de eerste uitrol vanzelf aangemaakt.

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
| `RESEND_API_KEY` | API-sleutel van [Resend](https://resend.com) voor alle e-mail (begint met `re_`) |
| `ALERT_EMAIL` | ontvanger van meldingen aan de beheerder (nieuwe aanmelding, geblokkeerd account); zonder eigen domein bij Resend moet dit het e-mailadres van je Resend-account zijn |

**Settings → Secrets and variables → Actions → *Variables***:

| Naam | Waarde |
|---|---|
| `D1_DATABASE_ID` | het Database ID van de D1-database `wijnapp` |
| `MAIL_FROM` | afzender op je eigen, bij Resend geverifieerde domein, bv. `Wijnproefnotities <noreply@mail.jouwdomein.nl>` (zie *Eigen domein voor de app en de e-mail*) |
| `CONTACT_EMAIL` | contactadres voor vragen over privacy; staat in de privacyverklaring in de app en is dus openbaar (gebruik bijv. een apart adres) |

Automatisch geregeld, hoef je niet in te stellen:
- `SESSION_SECRET` wordt bij de eerste uitrol willekeurig aangemaakt en in Cloudflare bewaard. **Verander of verwijder deze nooit:** behalve de sessies zijn ook de wachtwoord-hashes en de versleutelde 2FA-sleutels ervan afhankelijk. Een nieuwe waarde betekent dat niemand meer kan inloggen.
- Het adres van de app wordt opgezocht bij Cloudflare (`wijnnotities.pages.dev`). Wil je een eigen domein, zet dan de variabele `APP_URL` (zie stap 5).

Voor de doorverwijzing vanaf het oude adres staat **Settings → Pages → Source** op **GitHub Actions**.

### 4. Uitrollen

Bij elke pull request naar `main` draait **Typecontrole** in GitHub Actions. Met Node 22 (vanaf 22.15) voert de workflow in `worker/` achtereenvolgens `npm ci`, `npx tsc --noEmit` en de gedragstests met `npm test` uit, zonder repositorygeheimen of uitrol.

1. Voeg de pull request na goedkeuring samen. Bij wijzigingen in `worker/`, `web/`, `pages/` of `.github/workflows/deploy.yml` start **Uitrollen naar Cloudflare** automatisch.
2. Controleer onder **Actions** of hij groen is.
3. Open het adres van de app (nu **https://wijnproefnotities.app**) op je telefoon en zet de app op je beginscherm:
   - iPhone: Safari → Deel → *Zet op beginscherm*
   - Android: Chrome-menu → *Toevoegen aan startscherm*

### 5. Eigen domein voor de app en de e-mail

Registreren, e-mail bevestigen, wachtwoord vergeten, codes per e-mail en het overstappen naar e-mail + 2FA werken pas als de app e-mail kan sturen naar willekeurige adressen. Resend doet dat alleen vanaf een domein dat je bezit en bij Resend hebt geverifieerd. Zolang dat niet is ingesteld, kan niemand registreren of overstappen.

Eén domein (hier `wijnproefnotities.app`) kan voor allebei: de app op het domein zelf en de e-mail vanaf een subdomein (bijv. `mail.wijnproefnotities.app`, zoals Resend aanraadt).

1. **Domein kopen** bij een registrar naar keuze.
2. **Domein in Cloudflare zetten** (gratis): Cloudflare-dashboard → *Add a domain* → Free-plan → zet bij je registrar de twee nameservers die Cloudflare toont. Wacht tot het domein *Active* is. (Wil je de app alleen op een subdomein zoals `app.jouwdomein.nl`, dan kan het ook zonder Cloudflare-nameservers met een CNAME naar `wijnnotities.pages.dev`; voor het domein zelf zijn Cloudflare-nameservers nodig.)
3. **App op het domein:** *Workers & Pages* → `wijnnotities` → *Custom domains* → *Set up a custom domain* → `wijnproefnotities.app`. Cloudflare maakt het DNS-record en het certificaat zelf aan; wacht tot de status *Active* is.
4. **E-mail:** Resend → *Domains → Add domain* → `mail.wijnproefnotities.app`. Zet de records die Resend toont in Cloudflare → DNS, met de oranje wolk **uit** (*DNS only*). Klik op *Verify* en wacht tot de status *Verified* is.
5. **GitHub → Settings → Secrets and variables → Actions → *Variables*:**
   - `APP_URL` = `https://wijnproefnotities.app/` (voor de links in e-mails en op deelpagina's)
   - `MAIL_FROM` = `Wijnproefnotities <noreply@mail.wijnproefnotities.app>`
6. Zorg dat de secrets `RESEND_API_KEY` en `ALERT_EMAIL` zijn ingesteld en rol opnieuw uit: **Actions → Uitrollen naar Cloudflare → Run workflow**.
7. Tije stapt als eerste over (zie *Overstappen*), daarna Angela en Dorien.

**Het oude adres** `wijnnotities.pages.dev` blijft werken, net als bestaande deellinks. Inloggen geldt per adres: op het nieuwe adres log je één keer opnieuw in, en zet je de app opnieuw op je beginscherm.

## Overstaplink (voor wie nog niet is overgestapt)

Inloggen met een pincode van 4 cijfers kan niet meer: met 5 pogingen per dag is zo'n pincode op den duur te raden, en met een geraden pincode kon iemand het account overnemen. De routes `/api/login`, `/api/pin` en de openbare lijst `/api/users` zijn daarom weg (`/api/login` en `/api/pin` geven 410 met uitleg).

- **Nog niet overgestapt?** Maak als beheerder in **Profiel → Beheer** bij die persoon een **overstaplink** en stuur die (bijvoorbeeld via WhatsApp) alleen aan die persoon zelf. Met de link stelt hij of zij een e-mailadres en wachtwoord in, en gaat daarna verder met e-mail bevestigen en 2FA. De link werkt één keer en is 2 dagen geldig; een nieuwe link maakt de vorige ongeldig.
- **Halverwege gestopt?** Wie al een e-mailadres en wachtwoord heeft ingesteld, logt in met e-mail en wachtwoord en maakt daar de overstap af (e-mail bevestigen, 2FA instellen).
- **Al overgestapt?** Gebruik **Wachtwoord vergeten?** op het inlogscherm.
- Wie nog op een apparaat is ingelogd met een oude pincode-sessie, ziet alleen het overstapscherm.
- Het secret `INITIAL_PINS` wordt niet meer gebruikt; je kunt het uit GitHub en Cloudflare verwijderen (`npx wrangler secret delete INITIAL_PINS`).

## Privacy en beveiliging

- **Inloggen:**
  - Het overzicht, de notities en het toevoegen of wijzigen werken alleen na inloggen.
  - Wachtwoorden worden gehasht opgeslagen (PBKDF2-SHA256, 100.000 rondes, unieke salt per gebruiker); wachtwoorden daarnaast met een geheime "pepper" afgeleid van `SESSION_SECRET`, zodat een gelekte database alleen niet genoeg is om ze te kraken.
  - 2FA met een authenticator-app volgens TOTP (RFC 6238, 30 seconden, 6 cijfers). Een code werkt maar één keer. De 2FA-sleutel staat versleuteld (AES-GCM) in de database; herstelcodes alleen als hash. Na elke inlog met de app komt er een melding per mail.
  - 2FA per e-mail: de code wordt pas verstuurd na het juiste wachtwoord, is 10 minuten geldig, werkt één keer, staat alleen als hash in de database en vervalt na 5 foute pogingen. Max. 10 codes per account per dag. Let op: wie je mailbox overneemt, kan via *Wachtwoord vergeten* ook je wachtwoord vervangen; met een code per e-mail is je mailbox dus in feite de sleutel. Daarom zijn een passkey en de app veiliger en kan de beheerder geen e-mailcode gebruiken.
  - Passkeys: gebruikersverificatie (biometrie of pincode) is verplicht, elke opdracht werkt één keer en is 5 minuten geldig, en domein, afzender en handtekening worden gecontroleerd (`@simplewebauthn/server`). De database bevat alleen publieke sleutels. Na elke inlog en bij toevoegen of verwijderen komt er een mail. Max. 200 inlogpogingen per netwerk per dag.
  - Wisselen van 2FA-methode, je wachtwoord wijzigen en je account verwijderen kan alleen met je huidige wachtwoord (max. 10 foute pogingen per dag, ook als iemand je sessie heeft).
  - **Meldingen per mail** bij een gewijzigd wachtwoord (ook via *Wachtwoord vergeten*), een gewijzigde 2FA, 2FA uitgezet door de beheerder, en een verwijderd account.
  - Inloggen gaat in twee stappen: na het juiste wachtwoord krijg je alleen een kortlevend tussenbewijs waarmee je niets anders kunt dan de 2FA-code invoeren.
  - Foutmeldingen verraden niet of een e-mailadres bestaat.
  - Foute wachtwoorden: max. 10 per account per netwerk per dag, en 50 per account per dag over alle netwerken samen. Foute 2FA-codes: max. 10 per account per dag (daarvoor moet het wachtwoord al kloppen). Per netwerk max. 50 inlogpogingen en 10 aanmeldingen per dag.
  - E-maillinks (bevestigen, wachtwoord herstellen) zijn eenmalig, verlopen, en worden alleen als hash bewaard.
  - Wachtwoord wijzigen of herstellen logt je overal uit.
  - Sessies zijn ondertekend (HMAC) en 180 dagen geldig; beheer kan alleen tot 24 uur na het inloggen.
- **Bescherming tegen raden:**
  - Elke poging wordt vóór de controle in één databasestap geteld; een geslaagde poging telt achteraf niet mee. Ook veel pogingen tegelijk komen zo niet langs de blokkade.
  - De blokkade voor foute wachtwoorden geldt **per account en per netwerk** (IP-adres, IPv6 per /64): wie vanaf één netwerk je wachtwoord probeert te raden, blokkeert alleen dat netwerk, niet jou. Pas na 50 foute pogingen op één dag (vanaf minstens 5 netwerken) gaat het hele account dicht. Een dag is een UTC-dag (tot 01:00 of 02:00 Nederlandse tijd).
  - Inloggen op een account met een pincode kan niet meer (zie *Overstaplink*). Alleen de demo heeft een pincode, en daar staan geen echte gegevens in (zie *Demo*).
  - Wie al ingelogd is, merkt niets van een blokkade.
  - Vrijgeven kan in het Cloudflare-dashboard (D1 → `wijnapp` → Console); de query staat in de e-mail bij een blokkade.
  - Onder **Profiel** zie je hoeveel mislukte inlogpogingen er vandaag op jouw account zijn gedaan.
  - **E-mail bij een blokkade:** bij elke blokkade (pincode, een netwerk, het hele account, of 2FA-codes) gaat er één e-mail naar `ALERT_EMAIL`, met het account, het tijdstip, de netwerken met foute pogingen en wat je kunt doen. Zonder `RESEND_API_KEY` of `ALERT_EMAIL` wordt er niets verstuurd; de uitrol waarschuwt dan.
  - Dagtellers (waar IP-adressen in staan) en aanmeldingen waarvan het e-mailadres nooit is bevestigd, worden na 30 dagen gewist (elke nacht, in de cron).
  - Cloudflare Pages laat elke eerdere uitrol op een eigen adres staan (`<code>.wijnnotities.pages.dev`). De API weigert verzoeken via die adressen: een oude versie zou de limieten per netwerk kunnen omzeilen.
- **CSV-export:** tekst die met `=`, `+`, `-` of `@` begint, krijgt een apostrof ervoor. Zo voert Excel (of Numbers, Google Sheets) iets als `=HYPERLINK(...)` uit een notitie nooit als formule uit.
- **Invoer:** datums (proefdatum, aankoopdatum) worden op de server alleen als echte datum `JJJJ-MM-DD` geaccepteerd, en de app en de deelpagina escapen alle tekst voordat die in de pagina komt.
- **Security-headers:**
  - De app heeft een strikte Content-Security-Policy (alleen eigen scripts en verbindingen), `nosniff` en een verbod op inbedden in een frame (`web/_headers`).
  - De API, de deelpagina's en de foto's hebben eigen strikte headers.
- **Foto's:**
  - De server controleert aan de inhoud of een upload echt een JPEG, PNG of WebP is.
  - Foto's staan op willekeurige, niet te raden adressen, zodat WhatsApp ze als preview kan tonen.
  - Alleen het apparaat van de bezoeker bewaart een foto (`cache-control: private`), niet de cache van Cloudflare. Zo is een verwijderde foto ook echt weg.
  - Flessen uit de wijnkelder krijgen hun kleine foto voor de lijst van de app van de maker (`POST /api/wines/<id>/thumb`), op de achtergrond na het openen van de lijst.
- **AI-kosten:**
  - Maximaal 50 AI-herkenningen per dag voor Angela, Dorien en Tije (`AI_DAILY_LIMIT`) en 5 voor nieuwe gebruikers (`NEW_USER_AI_DAILY_LIMIT`), in `worker/wrangler.toml`. Mislukte herkenningen tellen niet mee.
  - Stel daarnaast een maandlimiet in op https://platform.claude.com.
- **Openbare deelpagina's:**
  - Die staan op `…/s/<id>`. Iedereen met de link kan ze bekijken; het id is willekeurig en niet te raden.
  - Op een deelpagina staan de foto, de wijn, de scores en de notities, en bij gekochte wijnen ook winkel en prijs.
  - Van wie een wijn gekregen is, staat er niet op. Proevers staan er met hun voornaam op.
- **Oud adres (`wijnapp-api….workers.dev`):**
  - Dat adres stuurt alleen nog oude deellinks door naar het nieuwe adres en toont oude foto's.
  - De API is daar niet meer bereikbaar.
- **Privé:** de server geeft flessen alleen aan leden van de omgeving waarin ze staan, en privé-notities en privé-flessen alleen aan de maker. Andere gebruikers en de openbare deelpagina krijgen ze ook niet via de API.
- **Deelpagina's** werken alleen voor flessen waarvan de deellink aan staat en die niet privé zijn.
- **Wie mag wat wijzigen:** alleen degene die een wijn heeft toegevoegd kan die bewerken, verwijderen, verplaatsen of de openbare deellink aanzetten; uitzetten kan iedereen die de fles ziet. Iedereen beheert alleen de eigen proefnotitie.
- **Privacyverklaring:** in de app onder `#/privacy` (link op het inlogscherm, bij registreren en in Profiel). Met de GitHub-variabele `CONTACT_EMAIL` staat daar een contactadres in. Dit is een praktische basis, geen juridisch advies.
- **Foto's naar Anthropic:** voor de herkenning gaan foto's naar de Claude API van Anthropic. Zet geen persoonlijke dingen in beeld.

## AI-instellingen

In `worker/wrangler.toml`:

| Instelling | Standaard | Betekenis |
|---|---|---|
| `AI_MODEL` | `claude-sonnet-5-6` | Het Claude-model dat de foto's herkent. |
| `AI_EFFORT` | `low` | Hoeveel het model nadenkt: `low`, `medium` of `high`. Hoger kan nauwkeuriger zijn bij moeilijke etiketten, maar is trager en duurder. |

Weigert het model een verzoek, dan wijkt de app niet uit naar een ander model. Lukt herkennen niet, dan kun je alle velden zelf invullen.

## Lokaal ontwikkelen

```bash
cd worker
npm install
cat > .dev.vars <<'EOF'
SESSION_SECRET="lokaal-geheim-0123456789abcdef"
MAIL_DEV_LOG="1"   # mails (links, codes) in het logboek in plaats van versturen; nooit in productie
# ANTHROPIC_API_KEY="sk-ant-..."   # optioneel, voor echte herkenning
EOF
npm run db:migrate:local
npx wrangler dev --var "ALLOWED_ORIGINS:http://127.0.0.1:8788" --var "APP_URL:http://127.0.0.1:8788/"   # API op :8787

# in een tweede terminal: de app zoals op Cloudflare Pages (http://127.0.0.1:8788)
cd pages && rm -rf public && cp -r ../web public && echo 'window.WIJN_CONFIG = { apiUrl: "" };' > public/config.js
../worker/node_modules/.bin/wrangler pages dev --port 8788
```

Lokaal maak je een account aan via *Account aanmaken*; e-maillinks en codes (registratie, overstap) staan in het logboek van `wrangler dev`. Beheerder word je lokaal met `npx wrangler d1 execute wijnapp --local --command "UPDATE users SET role = 'admin', status = 'active' WHERE email = 'jij@example.com'"`; daarna kun je overstaplinks maken voor de oude pincode-accounts.

## Licentie
Copyright © 2026 Tije Rotman. Alle rechten voorbehouden.

Privéproject voor eigen gebruik. Dat de repository openbaar is, geeft geen recht om de code te gebruiken, te kopiëren of te verspreiden; zie [LICENSE](LICENSE). Onderdelen van derden (zoals `@anthropic-ai/sdk`) vallen onder hun eigen licentie.
