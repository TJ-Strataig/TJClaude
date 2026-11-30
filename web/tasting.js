// Proefformulier, aroma's en kleurenkaart voor de proefnotitie.

/** Indeling volgens het proefformulier. Moet overeenkomen met worker/src/tasting.ts. */
export const TASTING = [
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

export const ALL_AROMAS = [...new Set(AROMA_GROUPS.flatMap((g) => g.subs.flatMap(([, list]) => list)))];
