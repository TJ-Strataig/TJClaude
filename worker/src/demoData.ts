/**
 * De verzonnen gegevens van de demo (zie demo.ts). Wijnhuizen, wijnen en personen bestaan niet; streken en druiven wel.
 * Jaartallen en datums rekenen vanaf het moment van openen, zodat de demo er altijd recent uitziet.
 */
const SOPHIE = "demo-sophie";
const DAAN = "demo-daan";
const MARIT = "demo-marit";
const PRIVATE = `p_${SOPHIE}`;
const CLUB = "demo-wijnclub";
const FAMILY = "demo-familie";
const DAY = 86400_000;

/** De bezoeker kijkt mee als Sophie: een gewone gebruiker met eigen flessen, twee groepen en een gekoppelde wijnkelder. */
export const DEMO_VISITOR = { id: SOPHIE, name: "Sophie" };
const PEOPLE: Record<string, string> = { [SOPHIE]: "Sophie", [DAAN]: "Daan", [MARIT]: "Marit" };
export const demoName = (id: string) => PEOPLE[id] ?? "Onbekend";

/** Velden van de proefnotitie (zie tasting.ts); zonder `method` is het SDEN; `by` = maker, `with` = mede-proevers, `days` = dagen voor het openen. */
interface DemoNote {
  by: string;
  days: number;
  rating: number;
  text: string;
  nose_aromas: string[];
  with?: string[];
  guests?: string[];
  private?: boolean;
  again?: boolean;
  [field: string]: unknown;
}

export interface DemoWine {
  key: string;
  producer: string;
  name: string;
  age: number | null; // leeftijd in jaren; null = zonder jaartal
  type: string;
  country: string;
  region: string;
  appellation: string;
  classification?: string;
  grapes: string[];
  alcohol: number;
  ml?: number;
  drink?: [number, number]; // jaren ten opzichte van nu
  text: string;
  space?: string; // ontbreekt = ligt alleen in de wijnkelder, nog niet geproefd
  by?: string;
  added?: number; // dagen geleden
  from?: [acquisition: string, source: string, price: number | null, unit?: string];
  stock?: number;
  back?: boolean;
  share?: boolean;
  cellar?: number; // flessen in de (verzonnen) wijnkelder
  notes?: DemoNote[];
}

export const DEMO_WINES: DemoWine[] = [
  {
    key: "bel-exemple", producer: "Château Bel Exemple", name: "Grand Vin", age: 10, type: "rood", country: "Frankrijk", region: "Bordeaux", appellation: "Saint-Estèphe", classification: "Cru Bourgeois",
    grapes: ["Cabernet Sauvignon", "Merlot"], alcohol: 13.5, drink: [-2, 10], text: "Klassieke, stevige Bordeaux van kiezelgrond, gerijpt op eikenhout.",
    space: CLUB, by: SOPHIE, added: 6, from: ["gekocht", "Wijnhandel De Proef", 42], stock: 5, back: true, share: true, cellar: 5,
    notes: [
      {
        by: SOPHIE, with: [DAAN], guests: ["Karel"], days: 6, rating: 4.5, again: true, text: "Prachtig in balans. Na een uur in de karaf kwam het fruit los. Fles voor een lange avond.",
        clarity: "helder", color_intensity: "diep", color_hue: "granaatrood", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["cassis", "cederhout", "tabak", "potloodslijpsel"], oak: "lichte houttonen", development: "ontwikkeld", nose_note: "Eerst gesloten, daarna steeds meer cassis.",
        sweetness_level: "droog", acidity_level: "gemiddeld", palate_aromas: ["cassis", "leer", "chocolade"], alcohol_level: "gemiddeld", tannin_level: "hoog", mouthfeel: "rond", body_level: "vol", flavor_intensity: "hoog", finish_level: "lang", palate_note: "Stevige tannine, maar mooi rijp.",
        quality: "uitstekend", conclusion_note: "Kan nog jaren mee.", food_pairing: "Lamsrack met rozemarijn", occasion: "Proefavond van de wijnclub",
      },
      {
        by: MARIT, days: 5, rating: 4, again: true, text: "Restje van de avond ervoor. Een dag open deed hem goed.",
        clarity: "helder", color_intensity: "diep", color_hue: "granaatrood", nose_condition: "zuiver", nose_intensity: "gemiddeld", nose_aromas: ["cassis", "laurier"], oak: "lichte houttonen", development: "ontwikkeld",
        sweetness_level: "droog", acidity_level: "gemiddeld", tannin_level: "gemiddeld", mouthfeel: "rond", body_level: "vol", finish_level: "lang", quality: "goed", food_pairing: "Oude kaas",
      },
    ],
  },
  {
    key: "musterberg", producer: "Weingut Musterberg", name: "Riesling Kabinett", age: 5, type: "wit", country: "Duitsland", region: "Mosel", appellation: "Mosel", classification: "Kabinett",
    grapes: ["Riesling"], alcohol: 8.5, drink: [-3, 8], text: "Lichte, speelse riesling van steile leisteenhellingen.",
    space: PRIVATE, by: SOPHIE, added: 2, from: ["gekocht", "Wijnhandel De Proef", 14], stock: 3, cellar: 3,
    notes: [{
      by: SOPHIE, days: 2, rating: 4, again: true, text: "Precies goed bij pittig eten: het zoetje vangt de peper op.",
      clarity: "helder", color_intensity: "bleek", color_hue: "groengeel", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["perzik", "limoen", "petroleum"], oak: "geen", development: "jong",
      sweetness_level: "halfzoet", acidity_level: "hoog", palate_aromas: ["perzik", "granny smith"], alcohol_level: "laag", tannin_level: "geen", mouthfeel: "strak", body_level: "dun", flavor_intensity: "hoog", finish_level: "gemiddeld",
      quality: "goed", food_pairing: "Groene curry", occasion: "Doordeweeks",
    }],
  },
  {
    key: "modele-rood", producer: "Domaine du Modèle", name: "Les Vieilles Vignes", age: 6, type: "rood", country: "Frankrijk", region: "Bourgogne", appellation: "Gevrey-Chambertin",
    grapes: ["Pinot Noir"], alcohol: 13, drink: [-1, 5], text: "Verfijnde pinot van oude stokken op kalk en klei.",
    space: CLUB, by: DAAN, added: 21, from: ["gekocht", "Bij het domein, vakantie", 58], stock: 2, share: true,
    notes: [
      {
        by: DAAN, days: 21, rating: 3.5, again: false, text: "Mooi, maar voor mij mag het wat voller.",
        method: "wset", clarity: "helder", color_intensity: "licht", color_hue: "robijnrood", nose_condition: "zuiver", nose_intensity: "gemiddeld(+)", nose_aromas: ["kers", "framboos", "cederhout", "aarde"],
        nose_primary: ["kers", "framboos"], nose_secondary: ["cederhout"], nose_tertiary: ["aarde"], development: "in ontwikkeling",
        sweetness_level: "droog", acidity_level: "hoog", tannin_level: "gemiddeld(-)", alcohol_level: "gemiddeld", body_level: "gemiddeld(-)", flavor_intensity: "gemiddeld", palate_aromas: ["kers", "cederhout"], palate_primary: ["kers"], palate_secondary: ["cederhout"],
        finish_level: "gemiddeld(+)", quality: "heel goed", readiness: "nu drinken, kan nog rijpen", food_pairing: "Eendenborst",
      },
      {
        by: SOPHIE, days: 21, rating: 5, again: true, text: "Elegant en geurig. Mijn favoriet van dit jaar.",
        clarity: "helder", color_intensity: "bleek", color_hue: "robijnrood", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["kers", "framboos", "viooltjes", "champignons"], oak: "lichte houttonen", development: "ontwikkeld",
        sweetness_level: "droog", acidity_level: "hoog", palate_aromas: ["kers", "bos"], alcohol_level: "gemiddeld", tannin_level: "gemiddeld", mouthfeel: "filmend", body_level: "gemiddeld", flavor_intensity: "hoog", finish_level: "lang", quality: "uitstekend", food_pairing: "Paddenstoelenrisotto", occasion: "Verjaardag van Daan",
      },
    ],
  },
  {
    key: "prototype-brut", producer: "Maison Prototype", name: "Brut Réserve", age: null, type: "mousserend", country: "Frankrijk", region: "Champagne", appellation: "Champagne",
    grapes: ["Chardonnay", "Pinot Noir", "Pinot Meunier"], alcohol: 12, text: "Frisse champagne met een fijne mousse en drie jaar rijping op de gist.",
    space: FAMILY, by: DAAN, added: 34, from: ["gekregen", "Oom Karel", null], stock: 0,
    notes: [{
      by: DAAN, with: [SOPHIE], guests: ["Opa Wim", "Lotte"], days: 34, rating: 4, again: true, text: "Feestelijk en strak. De fles was te snel leeg.",
      clarity: "helder", color_intensity: "bleek", color_hue: "strogeel", nose_condition: "zuiver", nose_intensity: "gemiddeld", nose_aromas: ["granny smith", "biscuit", "gist"], oak: "geen", development: "ontwikkeld",
      sweetness_level: "droog", acidity_level: "hoog", palate_aromas: ["citroen", "geroosterd brood"], alcohol_level: "gemiddeld", tannin_level: "geen", mouthfeel: "strak", body_level: "gemiddeld", finish_level: "lang", quality: "goed", food_pairing: "Oesters", occasion: "Jubileum van opa en oma",
    }],
  },
  {
    key: "ejemplo", producer: "Bodegas Ejemplo", name: "Reserva", age: 9, type: "rood", country: "Spanje", region: "Rioja", appellation: "Rioja", classification: "Reserva",
    grapes: ["Tempranillo", "Garnacha"], alcohol: 14, drink: [-4, 1], text: "Rioja in klassieke stijl: lang op hout en klaar om te drinken.",
    space: CLUB, by: MARIT, added: 48, from: ["gekocht", "Online besteld", 22], stock: 3, back: true, share: true,
    notes: [
      {
        by: MARIT, with: [SOPHIE, DAAN], days: 48, rating: 4.5, again: true, text: "Zacht, rijp en heel compleet. Iedereen wilde een tweede glas.",
        clarity: "helder", color_intensity: "gemiddeld", color_hue: "steenrood", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["gedroogde pruim", "vanille", "leer"], oak: "sterke houttonen", development: "ontwikkeld",
        sweetness_level: "droog", acidity_level: "gemiddeld", palate_aromas: ["vijg", "karamel"], alcohol_level: "hoog", tannin_level: "gemiddeld", mouthfeel: "rond", body_level: "vol", flavor_intensity: "hoog", finish_level: "lang", palate_note: "Veel hout, maar goed gedoseerd.", quality: "uitstekend", food_pairing: "Stoofvlees", occasion: "Proefavond Spanje",
      },
    ],
  },
  {
    key: "mostra", producer: "Adega Mostra", name: "Albariño", age: 2, type: "wit", country: "Spanje", region: "Rías Baixas", appellation: "Rías Baixas",
    grapes: ["Albariño"], alcohol: 12.5, drink: [-1, 1], text: "Ziltige witte wijn uit de groene kuststreek van Galicië.",
    space: CLUB, by: SOPHIE, added: 63, from: ["restaurant", "Restaurant De Voorbeeldkade", 7.5, "glas"],
    notes: [
      {
        by: SOPHIE, days: 63, rating: 4, again: true, text: "Zee in een glas.",
        clarity: "helder", color_intensity: "bleek", color_hue: "citroengeel", nose_condition: "zuiver", nose_intensity: "gemiddeld", nose_aromas: ["grapefruit", "abrikoos"], oak: "geen", development: "jong",
        sweetness_level: "droog", acidity_level: "hoog", alcohol_level: "gemiddeld", tannin_level: "geen", mouthfeel: "strak", body_level: "gemiddeld", finish_level: "gemiddeld", quality: "goed", food_pairing: "Mosselen", occasion: "Uit eten met Marit",
      },
      {
        by: MARIT, days: 63, rating: 3.5, text: "Fris en zilt, wel wat kort.",
        clarity: "helder", color_intensity: "bleek", color_hue: "citroengeel", nose_intensity: "licht", nose_aromas: ["citroen", "meloen"], oak: "geen", sweetness_level: "droog", acidity_level: "hoog", body_level: "dun", finish_level: "kort", quality: "voldoende",
      },
    ],
  },
  {
    key: "campione", producer: "Tenuta Campione", name: "Chianti Classico", age: 4, type: "rood", country: "Italië", region: "Toscane", appellation: "Chianti Classico",
    grapes: ["Sangiovese"], alcohol: 13.5, drink: [-1, 3], text: "Sappige sangiovese van heuvels tussen Florence en Siena.",
    space: CLUB, by: DAAN, added: 80, from: ["gekocht", "Supermarkt", 17], stock: 1,
    notes: [
      {
        by: DAAN, days: 80, rating: 4, again: true, text: "Topwijn voor een doordeweekse pasta.",
        clarity: "helder", color_intensity: "gemiddeld", color_hue: "kersenrood", nose_condition: "zuiver", nose_intensity: "gemiddeld", nose_aromas: ["kers", "tijm", "oregano"], oak: "lichte houttonen", development: "jong",
        sweetness_level: "droog", acidity_level: "hoog", tannin_level: "gemiddeld", mouthfeel: "stroef", body_level: "gemiddeld", finish_level: "gemiddeld", quality: "goed", food_pairing: "Lasagne",
      },
      {
        by: SOPHIE, private: true, days: 79, rating: 2.5, again: false, text: "Niet hardop gezegd, maar ik vond hem te zuur. Deze notitie is privé: Daan ziet hem niet.",
        clarity: "helder", color_intensity: "gemiddeld", color_hue: "kersenrood", nose_aromas: ["rode bes"], sweetness_level: "droog", acidity_level: "hoog", tannin_level: "hoog", mouthfeel: "stroef", body_level: "gemiddeld", finish_level: "kort", quality: "voldoende",
      },
    ],
  },
  {
    key: "essai-rose", producer: "Domaine de l’Essai", name: "Rosé de l’Essai", age: 1, type: "rosé", country: "Frankrijk", region: "Provence", appellation: "Côtes de Provence",
    grapes: ["Grenache", "Cinsault"], alcohol: 12.5, drink: [0, 1], text: "Bleke, droge rosé uit de Provence.",
    space: FAMILY, by: SOPHIE, added: 130, from: ["gekocht", "Supermarkt", 11.5], stock: 2,
    notes: [{
      by: SOPHIE, with: [DAAN], days: 130, rating: 3.5, again: true, text: "Zomer op het terras.",
      clarity: "helder", color_intensity: "bleek", color_hue: "zalmroze", nose_condition: "zuiver", nose_intensity: "licht", nose_aromas: ["aardbei", "meloen"], oak: "geen", development: "jong",
      sweetness_level: "droog", acidity_level: "gemiddeld", tannin_level: "geen", mouthfeel: "rond", body_level: "dun", finish_level: "kort", quality: "voldoende", food_pairing: "Salade niçoise",
    }],
  },
  {
    key: "nimushi", producer: "Nimushi Cellar", name: "Rkatsiteli Qvevri", age: 4, type: "oranje", country: "Georgië", region: "Kacheti", appellation: "Kacheti",
    grapes: ["Rkatsiteli"], alcohol: 12.5, drink: [-1, 4], text: "Witte druiven, met schil en al gerijpt in een ingegraven kruik van klei.",
    space: CLUB, by: MARIT, added: 155, from: ["proeverij", "Wijnbeurs", 19], share: true,
    notes: [
      {
        by: MARIT, days: 155, rating: 4, again: true, text: "Even wennen, daarna niet meer weg te denken.",
        clarity: "troebel", color_intensity: "gemiddeld", color_hue: "koper", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["gedroogde abrikoos", "honing", "(gebrande) noten"], oak: "geen", development: "ontwikkeld",
        sweetness_level: "droog", acidity_level: "gemiddeld", alcohol_level: "gemiddeld", tannin_level: "gemiddeld", mouthfeel: "stroef", body_level: "vol", finish_level: "lang", quality: "goed", food_pairing: "Gegrilde aubergine",
      },
      {
        by: DAAN, days: 155, rating: 2, again: false, text: "Interessant, maar niet mijn ding.",
        clarity: "troebel", color_hue: "koper", nose_aromas: ["hooi", "gist"], sweetness_level: "droog", tannin_level: "hoog", mouthfeel: "stroef", quality: "voldoende",
      },
    ],
  },
  {
    key: "modele-wit", producer: "Domaine du Modèle", name: "Clos de la Maquette", age: 4, type: "wit", country: "Frankrijk", region: "Bourgogne", appellation: "Meursault",
    grapes: ["Chardonnay"], alcohol: 13, drink: [-2, 4], text: "Rijke chardonnay, vergist en gerijpt op eikenhouten vaten.",
    space: PRIVATE, by: SOPHIE, added: 190, from: ["gekocht", "Bij het domein, vakantie", 49], stock: 1,
    notes: [{
      by: SOPHIE, guests: ["Mama"], days: 190, rating: 4.5, again: true, text: "Romig zonder zwaar te worden.",
      clarity: "helder", color_intensity: "gemiddeld", color_hue: "goudgeel", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["(gebrande) noten", "boter", "citroen"], oak: "lichte houttonen", development: "ontwikkeld",
      sweetness_level: "droog", acidity_level: "gemiddeld", palate_aromas: ["butterscotch", "perzik"], alcohol_level: "gemiddeld", tannin_level: "geen", mouthfeel: "filmend", body_level: "vol", flavor_intensity: "hoog", finish_level: "lang", quality: "uitstekend", food_pairing: "Tarbot met beurre blanc", occasion: "Moederdag",
    }],
  },
  {
    key: "echantillon", producer: "Château Échantillon", name: "Sauternes", age: 12, type: "dessert", country: "Frankrijk", region: "Bordeaux", appellation: "Sauternes",
    grapes: ["Sémillon", "Sauvignon Blanc"], alcohol: 14, ml: 375, drink: [-5, 15], text: "Zoete wijn van druiven met edele rotting, met frisse zuren die alles dragen.",
    space: FAMILY, by: DAAN, added: 360, from: ["gekregen", "De buren", null], stock: 1,
    notes: [{
      by: DAAN, with: [SOPHIE], guests: ["Lotte"], days: 360, rating: 5, again: true, text: "Een glas is genoeg, maar wat een glas.",
      clarity: "helder", color_intensity: "diep", color_hue: "amber", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["honing", "abrikoos", "sinaasappel"], oak: "lichte houttonen", development: "ontwikkeld",
      sweetness_level: "zoet", acidity_level: "gemiddeld", palate_aromas: ["gedroogde abrikoos", "karamel"], alcohol_level: "gemiddeld", tannin_level: "geen", mouthfeel: "filmend", body_level: "vol", flavor_intensity: "hoog", finish_level: "lang", quality: "uitstekend", food_pairing: "Roquefort", occasion: "Kerst",
    }],
  },
  {
    key: "prototipo-port", producer: "Quinta do Protótipo", name: "Vintage Port", age: 15, type: "versterkt", country: "Portugal", region: "Douro", appellation: "Porto",
    grapes: ["Touriga Nacional", "Touriga Franca"], alcohol: 20, drink: [-3, 25], text: "Donkere port uit één oogstjaar, die nog decennia mee kan.",
    space: CLUB, by: DAAN, added: 300, from: ["gekocht", "Wijnhandel De Proef", 48], stock: 1,
    notes: [{
      by: DAAN, days: 300, rating: 4.5, again: true, text: "Bij de open haard, met een stuk blauwe kaas.",
      clarity: "helder", color_intensity: "diep", color_hue: "paarsrood", nose_condition: "zuiver", nose_intensity: "hoog", nose_aromas: ["braam", "chocolade", "peper"], oak: "lichte houttonen", development: "ontwikkeld",
      sweetness_level: "zoet", acidity_level: "gemiddeld", alcohol_level: "versterkt", tannin_level: "hoog", mouthfeel: "filmend", body_level: "vol", flavor_intensity: "hoog", finish_level: "lang", quality: "uitstekend", food_pairing: "Blauwe kaas",
    }],
  },
  // Alleen in de wijnkelder: te kiezen via + → Fles uit de wijnkelder.
  {
    key: "esempio-barolo", producer: "Cantina Esempio", name: "Riserva della Prova", age: 8, type: "rood", country: "Italië", region: "Piemonte", appellation: "Barolo",
    grapes: ["Nebbiolo"], alcohol: 14.5, drink: [1, 15], text: "Krachtige barolo met rozen, teer en kers. Heeft nog een paar jaar rust nodig.", cellar: 3,
  },
  {
    key: "demo-sancerre", producer: "Domaine de la Démo", name: "Sancerre", age: 2, type: "wit", country: "Frankrijk", region: "Loire", appellation: "Sancerre",
    grapes: ["Sauvignon Blanc"], alcohol: 12.5, drink: [-1, 3], text: "Strak en mineraal, met kruisbes, citrus en vuursteen.", cellar: 2,
  },
  {
    key: "demo-ridge", producer: "Sample Ridge Estate", name: "Shiraz", age: 7, type: "rood", country: "Australië", region: "Barossa Valley", appellation: "Barossa Valley",
    grapes: ["Shiraz"], alcohol: 14.5, drink: [-3, 4], text: "Gul en donker, met braam, zwarte peper en eucalyptus.", cellar: 1,
  },
];

const yearOf = (opened: number) => new Date(opened).getUTCFullYear();
const vintageOf = (w: DemoWine, opened: number) => (w.age === null ? null : yearOf(opened) - w.age);
const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const cellarId = (w: DemoWine) => `demo-kelder-${w.key}`;

/** Een fles zoals de API hem geeft (zie publicWine in wines.ts), met alle notities. */
function toWine(w: DemoWine, opened: number) {
  const { by = SOPHIE, added = 0, space = PRIVATE } = w;
  const [acquisition, source, price, unit] = w.from ?? [null, null, null];
  const photo = `/photo/demo/${w.key}-${yearOf(opened)}`;
  const createdAt = opened - added * DAY;
  return {
    id: `demo-${w.key}`, space_id: space, created_by: by, created_at: createdAt, updated_at: createdAt,
    producer: w.producer, name: w.name, vintage: vintageOf(w, opened), wine_type: w.type, country: w.country, region: w.region, appellation: w.appellation,
    classification: w.classification ?? null, grapes: w.grapes, alcohol: w.alcohol, bottle_ml: w.ml ?? 750,
    drink_from: w.drink ? yearOf(opened) + w.drink[0] : null, drink_until: w.drink ? yearOf(opened) + w.drink[1] : null, description: w.text,
    acquisition, source, price, price_unit: price === null ? null : unit ?? "fles", acquired_on: w.from ? isoDay(createdAt) : null, stock: w.stock ?? null,
    is_private: 0, public_share: w.share ? 1 : 0, cellar_wine_id: w.cellar ? cellarId(w) : null,
    photo_url: `${photo}.svg`, thumb_url: `${photo}.svg`, back_photo_url: w.back ? `${photo}-achter.svg` : null,
    notes: (w.notes ?? []).map(({ by: author, with: co = [], guests = [], days, private: isPrivate, again, ...fields }, i) => ({
      palate_aromas: [], ...fields, id: `demo-${w.key}-notitie-${i}`, wine_id: `demo-${w.key}`, user_id: author, co_tasters: co, guests,
      is_private: isPrivate ? 1 : 0, buy_again: again === undefined ? null : again ? 1 : 0, tasted_on: isoDay(opened - days * DAY),
      created_at: opened - days * DAY, updated_at: opened - days * DAY,
    })),
  };
}

/** De wijnlijst van de bezoeker, nieuwste eerst. */
export const demoWines = (opened: number) =>
  DEMO_WINES.filter((w) => w.space).map((w) => toWine(w, opened)).sort((a, b) => b.created_at - a.created_at);

/** Gekozen kelderwijn als nieuwe fles zonder notitie; wordt nergens bewaard. */
export function demoFromCellar(id: string, opened: number) {
  const w = DEMO_WINES.find((x) => x.cellar && cellarId(x) === id);
  if (!w) return null;
  return { ...toWine({ ...w, by: SOPHIE, space: PRIVATE, added: 0, from: undefined, notes: [], share: false, stock: w.cellar }, opened), id: `demo-proef-${w.key}` };
}

export function demoWine(id: string, opened: number) {
  const key = /^demo-proef-(.+)$/.exec(id)?.[1];
  return key ? demoFromCellar(`demo-kelder-${key}`, opened) : demoWines(opened).find((w) => w.id === id) ?? null;
}

/** De wijnkelder zoals GET /api/cellar/wines hem geeft. */
export const demoCellar = (opened: number) =>
  DEMO_WINES.filter((w) => w.cellar).map((w) => ({
    id: cellarId(w), producer: w.producer, name: w.name, vintage: vintageOf(w, opened), type: w.type, country: w.country, region: w.region,
    appellation: w.appellation, grapes: w.grapes, alcohol: w.alcohol, volume_ml: w.ml ?? 750, description: w.text, bottles_in_cellar: w.cellar,
    photo: true, back_photo: !!w.back, in_notes: w.space ? 1 : 0, my_note: !!w.space,
  }));

export function demoBottles(id: string, opened: number) {
  const w = DEMO_WINES.find((x) => x.cellar && cellarId(x) === id);
  return Array.from({ length: w?.cellar ?? 0 }, (_, i) => ({
    id: `${id}-fles-${i + 1}`, size_ml: w?.ml ?? 750, gifted: false, location: `Kelder, Rek ${"AB"[i % 2]}`, purchase_date: isoDay(opened - (200 + i * 90) * DAY),
  }));
}

export function demoSpaces() {
  const member = (id: string, role = "member", status = "active") => ({ id, name: demoName(id), role, status });
  return {
    spaces: [
      { id: PRIVATE, name: "Privé", kind: "personal", owner_id: SOPHIE, default_public: 0, role: "owner", members: [member(SOPHIE, "owner")] },
      { id: CLUB, name: "Wijnclub Vrijdag", kind: "group", owner_id: SOPHIE, default_public: 0, role: "owner", members: [member(SOPHIE, "owner"), member(DAAN), member(MARIT)] },
      { id: FAMILY, name: "Familie", kind: "group", owner_id: DAAN, default_public: 0, role: "member", members: [member(DAAN, "owner"), member(SOPHIE)] },
    ],
    invites: [{ id: "demo-uitnodiging", name: "Bourgogne-reis", owner_id: MARIT, owner_name: demoName(MARIT), invited_by: MARIT, invited_by_name: demoName(MARIT) }],
    people: PEOPLE,
  };
}

/** Vast voorbeeld van de etiketherkenning; de foto van de bezoeker wordt niet gelezen. */
export const demoRecognition = (opened: number) => ({
  is_wine: true, producer: "Domaine de l’Aperçu", name: "Vin de Démonstration", vintage: yearOf(opened) - 3, non_vintage: false, wine_type: "rood", country: "Frankrijk",
  region: "Languedoc", appellation: "Pic Saint-Loup", classification: null, grapes: ["Syrah", "Grenache"], grapes_on_label: false, alcohol: 13.5, bottle_ml: 750,
  drink_from: yearOf(opened) - 1, drink_until: yearOf(opened) + 4, description: "Kruidige rode wijn van de zuidelijke uitlopers van de Cevennen, met braam en tijm.",
  confidence: "hoog", remarks: "Dit is een vast voorbeeld uit de demo; je foto is niet verstuurd of gelezen.",
});
