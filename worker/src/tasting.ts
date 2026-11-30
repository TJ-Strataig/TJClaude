/**
 * Indeling van de proefnotitie volgens het proefformulier (Kleur, Geur, Smaak, Oordeel).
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

export const TASTING: TastingSection[] = [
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

/** Alle meerkeuzevelden met hun toegestane waarden. */
export const TASTING_ENUMS: Record<string, string[]> = Object.fromEntries(
  TASTING.flatMap((s) => s.fields.filter((f) => f.options).map((f) => [f.key, f.options!])),
);
