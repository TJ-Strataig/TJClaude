/**
 * Indeling van de proefnotitie per methode: SDEN (het proefformulier: Kleur, Geur, Smaak, Oordeel) of WSET (niveau 3).
 * `options` = meerkeuze; zonder options = vrij veld of lijst.
 */
export interface TastingField {
  key: string;
  label: string;
  options?: string[];
  kind?: "text" | "aromas";
}

export interface TastingSection {
  key: string;
  label: string;
  fields: TastingField[];
  note: string; // vrije toelichting bij deze sectie
}

const SDEN: TastingSection[] = [
  {
    key: "kleur",
    label: "Kleur",
    note: "color_note",
    fields: [
      { key: "clarity", label: "Helderheid", options: ["helder", "troebel"] },
      { key: "color_intensity", label: "Intensiteit", options: ["bleek", "gemiddeld", "diep"] },
      { key: "color_hue", label: "Kleur (tint)", kind: "text" },
    ],
  },
  {
    key: "geur",
    label: "Geur",
    note: "nose_note",
    fields: [
      { key: "nose_condition", label: "Zuiverheid", options: ["zuiver", "onzuiver"] },
      { key: "nose_intensity", label: "Geurintensiteit", options: ["licht", "gemiddeld", "hoog"] },
      { key: "nose_aromas", label: "Aroma's", kind: "aromas" },
      { key: "oak", label: "Houtgebruik", options: ["geen", "lichte houttonen", "sterke houttonen"] },
      { key: "development", label: "Ontwikkeling", options: ["jong", "ontwikkeld", "geoxideerd"] },
    ],
  },
  {
    key: "smaak",
    label: "Smaak",
    note: "palate_note",
    fields: [
      { key: "sweetness_level", label: "Zoetgehalte", options: ["droog", "iets zoet", "halfzoet", "zoet"] },
      { key: "acidity_level", label: "Zuurgraad", options: ["laag", "gemiddeld", "hoog"] },
      { key: "palate_aromas", label: "Aroma's", kind: "aromas" },
      { key: "alcohol_level", label: "Alcohol", options: ["laag", "gemiddeld", "hoog", "versterkt"] },
      { key: "tannin_level", label: "Tannine", options: ["geen", "laag", "gemiddeld", "hoog"] },
      { key: "mouthfeel", label: "Mondgevoel", options: ["strak", "stroef", "rond", "filmend"] },
      { key: "body_level", label: "Body", options: ["dun", "gemiddeld", "vol"] },
      { key: "flavor_intensity", label: "Smaakintensiteit", options: ["laag", "gemiddeld", "hoog"] },
      { key: "finish_level", label: "Afdronk", options: ["kort", "gemiddeld", "lang"] },
    ],
  },
  {
    key: "oordeel",
    label: "Oordeel",
    note: "conclusion_note",
    fields: [{ key: "quality", label: "Kwaliteit", options: ["slecht", "voldoende", "goed", "uitstekend"] }],
  },
];

const MEDIUM = ["gemiddeld(-)", "gemiddeld", "gemiddeld(+)"];

/** WSET niveau 3, met de Nederlandse termen van WSET. Bij smaak volgen de aroma's dezelfde driedeling als bij geur. */
const WSET: TastingSection[] = [
  {
    key: "kleur", label: "Uiterlijk", note: "color_note",
    fields: [
      { key: "clarity", label: "Helderheid", options: ["helder", "troebel"] },
      { key: "color_intensity", label: "Intensiteit", options: ["licht", "gemiddeld", "diep"] },
      { key: "color_hue", label: "Kleur", kind: "text" },
    ],
  },
  {
    key: "geur", label: "Geur", note: "nose_note",
    fields: [
      { key: "nose_condition", label: "Conditie", options: ["zuiver", "onzuiver"] },
      { key: "nose_intensity", label: "Geurintensiteit", options: ["licht", ...MEDIUM, "sterk"] },
      { key: "nose_primary", label: "Primaire aroma's", kind: "aromas" },
      { key: "nose_secondary", label: "Secundaire aroma's", kind: "aromas" },
      { key: "nose_tertiary", label: "Tertiaire aroma's", kind: "aromas" },
      { key: "development", label: "Ontwikkeling", options: ["jong", "in ontwikkeling", "volledig ontwikkeld", "vermoeid/over hoogtepunt"] },
    ],
  },
  {
    key: "smaak", label: "Smaak", note: "palate_note",
    fields: [
      { key: "sweetness_level", label: "Zoetheid", options: ["droog", "iets zoet", "halfdroog", "halfzoet", "zoet", "volzoet"] },
      { key: "acidity_level", label: "Zuren", options: ["laag", ...MEDIUM, "hoog"] },
      { key: "tannin_level", label: "Tannine", options: ["laag", ...MEDIUM, "hoog"] },
      { key: "alcohol_level", label: "Alcohol", options: ["laag", "gemiddeld", "hoog"] },
      { key: "body_level", label: "Body", options: ["licht", ...MEDIUM, "vol"] },
      { key: "mousse", label: "Mousse", options: ["verfijnd", "romig", "hard"] },
      { key: "flavor_intensity", label: "Smaakintensiteit", options: ["licht", ...MEDIUM, "sterk"] },
      { key: "palate_primary", label: "Primaire smaken", kind: "aromas" },
      { key: "palate_secondary", label: "Secundaire smaken", kind: "aromas" },
      { key: "palate_tertiary", label: "Tertiaire smaken", kind: "aromas" },
      { key: "finish_level", label: "Afdronk", options: ["kort", ...MEDIUM, "lang"] },
    ],
  },
  {
    key: "oordeel", label: "Conclusie", note: "conclusion_note",
    fields: [
      { key: "quality", label: "Kwaliteitsniveau", options: ["fout", "slecht", "redelijk", "goed", "heel goed", "voortreffelijk"] },
      { key: "readiness", label: "Drinkrijpheid", options: ["te jong", "nu drinken, kan nog rijpen", "nu drinken, niet geschikt om te rijpen", "te oud"] },
    ],
  },
];

export type Method = "sden" | "wset";
export const TASTING: Record<Method, TastingSection[]> = { sden: SDEN, wset: WSET };
export const METHOD_LABEL: Record<Method, string> = { sden: "SDEN", wset: "WSET" };
export const isMethod = (v: unknown): v is Method => v === "sden" || v === "wset";
/** Methode van een opgeslagen notitie; zonder (geldige) methode is het SDEN. */
export const methodOf = (n: { method?: unknown }): Method => (isMethod(n.method) ? n.method : "sden");

const fieldsOf = (m: Method) => TASTING[m].flatMap((s) => s.fields);
const enumsOf = (m: Method): Record<string, string[]> => Object.fromEntries(fieldsOf(m).filter((f) => f.options).map((f) => [f.key, f.options!]));

/** Per methode alle meerkeuzevelden met hun toegestane waarden. */
export const TASTING_ENUMS: Record<Method, Record<string, string[]>> = { sden: enumsOf("sden"), wset: enumsOf("wset") };

/** Per methode de velden die alleen de andere methode heeft; die worden niet opgeslagen. */
const without = (m: Method, other: Method) => fieldsOf(other).map((f) => f.key).filter((k) => !fieldsOf(m).some((f) => f.key === k));
export const OTHER_METHOD_FIELDS: Record<Method, string[]> = { sden: without("sden", "wset"), wset: without("wset", "sden") };

/** WSET: de lijst met alle aroma's samen en de drie lijsten waaruit die bestaat. */
export const WSET_AROMAS: Record<string, string[]> = {
  nose_aromas: ["nose_primary", "nose_secondary", "nose_tertiary"],
  palate_aromas: ["palate_primary", "palate_secondary", "palate_tertiary"],
};
