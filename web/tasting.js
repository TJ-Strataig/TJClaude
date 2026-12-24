// Proefformulier, aroma's en kleurenkaart voor de proefnotitie.

/** SDEN: indeling volgens het proefformulier. Moet overeenkomen met worker/src/tasting.ts. */
const SDEN = [
  {
    key: "kleur", label: "Kleur", icon: "👁️", note: "color_note",
    fields: [
      { key: "clarity", label: "Helderheid", options: ["helder", "troebel"] },
      { key: "color_intensity", label: "Intensiteit", options: ["bleek", "gemiddeld", "diep"] },
      { key: "color_hue", label: "Kleur (tint)", kind: "color" },
    ],
  },
  {
    key: "geur", label: "Geur", icon: "👃", note: "nose_note",
    fields: [
      { key: "nose_condition", label: "Zuiverheid", options: ["zuiver", "onzuiver"] },
      { key: "nose_intensity", label: "Geurintensiteit", options: ["licht", "gemiddeld", "hoog"] },
      { key: "nose_aromas", label: "Aroma's", kind: "aromas" },
      { key: "oak", label: "Houtgebruik", options: ["geen", "lichte houttonen", "sterke houttonen"] },
      { key: "development", label: "Ontwikkeling", options: ["jong", "ontwikkeld", "geoxideerd"], hint: { geoxideerd: "te ver" } },
    ],
  },
  {
    key: "smaak", label: "Smaak", icon: "👄", note: "palate_note",
    fields: [
      { key: "sweetness_level", label: "Zoetgehalte", sub: "restsuiker", options: ["droog", "iets zoet", "halfzoet", "zoet"] },
      { key: "acidity_level", label: "Zuurgraad", options: ["laag", "gemiddeld", "hoog"] },
      { key: "palate_aromas", label: "Aroma's", sub: "indien anders dan bij de geur", kind: "aromas" },
      { key: "alcohol_level", label: "Alcohol", options: ["laag", "gemiddeld", "hoog", "versterkt"] },
      { key: "tannin_level", label: "Tannine", options: ["geen", "laag", "gemiddeld", "hoog"] },
      { key: "mouthfeel", label: "Mondgevoel", options: ["strak", "stroef", "rond", "filmend"] },
      { key: "body_level", label: "Body", options: ["dun", "gemiddeld", "vol"] },
      { key: "flavor_intensity", label: "Smaakintensiteit", options: ["laag", "gemiddeld", "hoog"] },
      { key: "finish_level", label: "Afdronk", options: ["kort", "gemiddeld", "lang"] },
    ],
  },
  {
    key: "oordeel", label: "Oordeel", icon: "🍷", note: "conclusion_note",
    fields: [{ key: "quality", label: "Kwaliteit", sub: "objectief", options: ["slecht", "voldoende", "goed", "uitstekend"] }],
  },
];

const MEDIUM = ["gemiddeld(-)", "gemiddeld", "gemiddeld(+)"];

/** WSET niveau 3, met de Nederlandse termen van WSET. Moet overeenkomen met worker/src/tasting.ts. */
const WSET = [
  {
    key: "kleur", label: "Uiterlijk", icon: "👁️", note: "color_note",
    fields: [
      { key: "clarity", label: "Helderheid", options: ["helder", "troebel"] },
      { key: "color_intensity", label: "Intensiteit", options: ["licht", "gemiddeld", "diep"] },
      { key: "color_hue", label: "Kleur", kind: "color" },
    ],
  },
  {
    key: "geur", label: "Geur", icon: "👃", note: "nose_note",
    fields: [
      { key: "nose_condition", label: "Conditie", options: ["zuiver", "onzuiver"] },
      { key: "nose_intensity", label: "Geurintensiteit", options: ["licht", ...MEDIUM, "sterk"] },
      { key: "nose_primary", label: "Primaire aroma's", sub: "druif en gisting", kind: "aromas" },
      { key: "nose_secondary", label: "Secundaire aroma's", sub: "wijnbereiding", kind: "aromas" },
      { key: "nose_tertiary", label: "Tertiaire aroma's", sub: "rijping", kind: "aromas" },
      { key: "development", label: "Ontwikkeling", options: ["jong", "in ontwikkeling", "volledig ontwikkeld", "vermoeid/over hoogtepunt"] },
    ],
  },
  {
    key: "smaak", label: "Smaak", icon: "👄", note: "palate_note",
    fields: [
      { key: "sweetness_level", label: "Zoetheid", options: ["droog", "iets zoet", "halfdroog", "halfzoet", "zoet", "volzoet"] },
      { key: "acidity_level", label: "Zuren", options: ["laag", ...MEDIUM, "hoog"] },
      { key: "tannin_level", label: "Tannine", sub: "leeg bij wijn zonder tannine", options: ["laag", ...MEDIUM, "hoog"] },
      { key: "alcohol_level", label: "Alcohol", options: ["laag", "gemiddeld", "hoog"] },
      { key: "body_level", label: "Body", options: ["licht", ...MEDIUM, "vol"] },
      { key: "mousse", label: "Mousse", sub: "alleen bij mousserende wijn", options: ["verfijnd", "romig", "hard"] },
      { key: "flavor_intensity", label: "Smaakintensiteit", options: ["licht", ...MEDIUM, "sterk"] },
      { key: "palate_primary", label: "Primaire smaken", kind: "aromas" },
      { key: "palate_secondary", label: "Secundaire smaken", kind: "aromas" },
      { key: "palate_tertiary", label: "Tertiaire smaken", kind: "aromas" },
      { key: "finish_level", label: "Afdronk", options: ["kort", ...MEDIUM, "lang"] },
    ],
  },
  {
    key: "oordeel", label: "Conclusie", icon: "🍷", note: "conclusion_note",
    fields: [
      { key: "quality", label: "Kwaliteitsniveau", options: ["fout", "slecht", "redelijk", "goed", "heel goed", "voortreffelijk"] },
      { key: "readiness", label: "Drinkrijpheid", options: ["te jong", "nu drinken, kan nog rijpen", "nu drinken, niet geschikt om te rijpen", "te oud"] },
    ],
  },
];

export const TASTING = { sden: SDEN, wset: WSET };
export const METHOD_LABEL = { sden: "SDEN", wset: "WSET" };

/**
 * Aroma's per categorie en subgroep. Eigen weergave; de termen volgen de indeling
 * van het aromawiel dat bij de cursus hoort.
 */
export const AROMA_GROUPS = [
  {
    name: "Fruitig", color: "#d9a400",
    subs: [
      ["Citrus", ["grapefruit", "citroen", "limoen", "sinaasappel", "mandarijn"]],
      ["Groen fruit", ["granny smith", "kiwi", "druif", "kruisbes", "(onrijpe) peer"]],
      ["Rood fruit", ["rode bes", "vlierbes", "aardbei", "framboos", "kers", "bosbes", "cassis", "braam"]],
      ["Exotisch fruit", ["banaan", "lychee", "ananas", "meloen", "passievrucht", "mango", "perzik", "abrikoos"]],
      ["Gedroogd fruit", ["gedroogde pruim", "tutti frutti", "rozijnen", "dadels", "vijg", "gedroogde abrikoos", "vruchtenjam"]],
    ],
  },
  {
    name: "Floraal", color: "#d9485f",
    subs: [
      ["Bloemig", ["parfum", "viooltjes", "rozen"]],
      ["Bloesem", ["vlierbes", "bloesems", "honing"]],
    ],
  },
  {
    name: "Kruidig", color: "#b5432f",
    subs: [
      ["Specerijen", ["kaneel", "peper", "kruidnagel", "kardemom", "laurier", "kerrie", "nootmuskaat", "vanille", "drop", "tabak"]],
      ["Kruiden", ["munt", "anijs", "eucalyptus", "tijm", "rozemarijn", "salie", "peterselie", "selderij", "oregano"]],
    ],
  },
  {
    name: "Houtachtig", color: "#a86b2d",
    subs: [
      ["Hout", ["vanille", "cederhout", "sigarenkist", "eikenhout", "zoethout", "hars", "potloodslijpsel"]],
      ["Gebrand", ["(gebrande) noten", "amandel", "butterscotch", "karamel", "geroosterd brood", "biscuit", "toast", "koffie", "cacao", "chocolade", "gerookt"]],
    ],
  },
  {
    name: "Aards", color: "#7d6b2a",
    subs: [["Aards", ["aarde", "bos", "natte bladeren", "mos", "herfst", "truffel", "paddestoelen", "champignons", "schimmel", "kurk", "rottend fruit"]]],
  },
  {
    name: "Plantaardig", color: "#5f8f3a",
    subs: [
      ["Planten", ["hooi", "vers gemaaid gras", "buxus"]],
      ["Groente", ["asperge", "paprika", "groentennat", "kool", "venkel"]],
    ],
  },
  {
    name: "Biologisch", color: "#8a9a3c",
    subs: [
      ["Animaal", ["leer", "wild", "stal", "mest", "natte wol", "kattenpis", "muskus"]],
      ["Etherisch", ["yoghurt", "room", "boter", "gist", "zuivel"]],
    ],
  },
  {
    name: "Chemisch", color: "#2a8fa3",
    subs: [["Chemisch", ["petroleum", "zwavel", "lucifer", "alcohol", "aceton"]]],
  },
];

/** WSET: aroma's naar herkomst (druif en gisting, wijnbereiding, rijping). Eigen selectie; andere aroma's kun je zelf toevoegen. */
export const WSET_AROMA_GROUPS = {
  primary: [
    { name: "Bloemen", color: "#d9485f", subs: [["Bloemen", ["bloesem", "rozen", "viooltjes", "kamperfoelie"]]] },
    {
      name: "Fruit", color: "#d9a400",
      subs: [
        ["Groen fruit", ["appel", "peer", "kruisbes", "druif"]],
        ["Citrus", ["citroen", "limoen", "grapefruit", "sinaasappel"]],
        ["Steenvruchten", ["perzik", "abrikoos", "nectarine"]],
        ["Tropisch fruit", ["ananas", "banaan", "lychee", "mango", "meloen", "passievrucht"]],
        ["Rood fruit", ["aardbei", "framboos", "kers", "rode bes", "rode pruim"]],
        ["Zwart fruit", ["cassis", "braam", "bosbes", "zwarte kers", "zwarte pruim"]],
      ],
    },
    {
      name: "Kruiden", color: "#5f8f3a",
      subs: [
        ["Groen", ["paprika", "vers gemaaid gras", "asperge", "tomatenblad"]],
        ["Kruiden", ["munt", "eucalyptus", "venkel", "laurier"]],
        ["Specerijen", ["zwarte peper", "witte peper", "zoethout"]],
      ],
    },
    { name: "Overig", color: "#2a8fa3", subs: [["Overig", ["natte stenen", "vuursteen", "natte wol"]]] },
  ],
  secondary: [
    { name: "Gist", color: "#8a9a3c", subs: [["Gist en autolyse", ["gist", "biscuit", "brood", "brioche", "toast"]]] },
    { name: "Melkzuur", color: "#d9a400", subs: [["Melkzure omzetting", ["boter", "room", "yoghurt", "kaas"]]] },
    { name: "Hout", color: "#a86b2d", subs: [["Eikenhout", ["vanille", "kruidnagel", "kokos", "cederhout", "nootmuskaat", "geroosterd brood", "gerookt", "koffie", "chocolade"]]] },
  ],
  tertiary: [
    { name: "Oxidatie", color: "#a86b2d", subs: [["Oxidatie", ["amandel", "hazelnoot", "walnoot", "karamel", "toffee", "koffie", "chocolade"]]] },
    { name: "Fruit", color: "#b5432f", subs: [["Ontwikkeld fruit", ["gedroogde abrikoos", "gedroogde pruim", "vijg", "rozijnen", "marmelade", "gekookt fruit"]]] },
    { name: "Flesrijping", color: "#7d6b2a", subs: [["Flesrijping", ["honing", "petroleum", "hooi", "leer", "tabak", "aarde", "bosgrond", "paddestoelen", "wild", "natte bladeren"]]] },
  ],
};

/** Kleurenkaart: veelgebruikte tinten per wijntype (benaderende kleuren). */
export const WINE_COLORS = [
  {
    group: "Wit", types: ["wit", "mousserend", "dessert"],
    colors: [
      ["waterhelder", "#f6f3df"], ["groengeel", "#e9ecaa"], ["citroengeel", "#f1e78d"], ["strogeel", "#ecd67a"],
      ["goudgeel", "#e2b84c"], ["amber", "#c98a2e"], ["bruin", "#8a5a23"],
    ],
  },
  {
    group: "Rosé", types: ["rosé"],
    colors: [
      ["bleekroze", "#f7dcd6"], ["uienschil", "#f0c2a2"], ["zalmroze", "#f2a58c"], ["roze", "#ef93ad"],
      ["framboosroze", "#e05f84"], ["oranjeroze", "#ec9468"],
    ],
  },
  {
    group: "Oranje", types: ["oranje"],
    colors: [["lichtoranje", "#efb15c"], ["oranje", "#e0912f"], ["koper", "#b8682a"], ["amber", "#c98a2e"]],
  },
  {
    group: "Rood", types: ["rood", "versterkt"],
    colors: [
      ["paarsrood", "#5b1238"], ["robijnrood", "#8f1430"], ["kersenrood", "#a3182c"], ["granaatrood", "#7c2228"],
      ["steenrood", "#8c3b26"], ["taankleurig", "#9a5a2f"], ["bruin", "#5c3720"],
    ],
  },
];

/** WSET: de vaste kleurschaal per wijnsoort (benaderende kleuren). */
export const WSET_COLORS = [
  { group: "Wit", types: ["wit", "mousserend", "dessert", "oranje"], colors: [["groengeel", "#e9ecaa"], ["citroengeel", "#f1e78d"], ["goudgeel", "#e2b84c"], ["ambergeel", "#c98a2e"], ["bruin", "#8a5a23"]] },
  { group: "Rosé", types: ["rosé"], colors: [["roze", "#ef93ad"], ["zalmroze", "#f2a58c"], ["oranje", "#e0912f"]] },
  { group: "Rood", types: ["rood", "versterkt"], colors: [["paars", "#5b1238"], ["robijnrood", "#8f1430"], ["granaatrood", "#7c2228"], ["bruinrood", "#9a5a2f"], ["bruin", "#5c3720"]] },
];

export const aromasIn = (groups) => [...new Set(groups.flatMap((g) => g.subs.flatMap(([, list]) => list)))];
