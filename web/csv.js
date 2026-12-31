/** Kolommen van beide methoden: de gedeelde velden één keer, daarna wat alleen WSET heeft. */
function tastingColumns(TASTING) {
  const cols = TASTING.sden.flatMap((sec) => [...sec.fields.map((f) => ({ ...f, title: `${sec.label}: ${f.label}` })), { key: sec.note, title: `${sec.label}: toelichting` }]);
  for (const sec of TASTING.wset) for (const f of sec.fields) if (!cols.some((c) => c.key === f.key)) cols.push({ ...f, title: `WSET ${sec.label}: ${f.label}` });
  return cols;
}

export async function makeCsv(load, { TASTING, METHOD_LABEL, methodOf, namesText, fmtRating, userName, shareUrl, ACQ, space }) {
  const wines = await load();
  if (!Array.isArray(wines) || wines.some(w => !w || !Array.isArray(w.notes))) {
    throw new Error("De wijnlijst is onvolledig. Probeer het opnieuw.");
  }
  if (!wines.length) throw new Error("Er zijn geen wijnen om te exporteren.");
  const tcols = tastingColumns(TASTING);
  const cols = ["Producent", "Naam", "Jaartal", "Type", "Land", "Regio", "Appellation", "Druiven", "Alcohol", "Herkomst", "Waar/van wie", "Prijs", "Per", "Datum", "Voorraad",
    "Proever", "Geproefd op", "Score", "Methode", ...tcols.map((c) => c.title),
    "Past bij", "Gelegenheid", "Algemene indruk", "Nog eens kopen", "Privé", "Toegevoegd door", "Link", "Omgeving", "Classificatie", "Flesinhoud (ml)", "Drinken vanaf", "Drinken tot", "Achtergrond"];
  const cell = (v) => {
    let s = v == null ? "" : String(v);
    // Tegen formule-injectie (Excel, Numbers, Google Sheets): tekst die met =, +, -, @, tab of CR begint wordt als
    // tekst gemarkeerd met een apostrof, zodat bijv. "=HYPERLINK(...)" uit een notitie nooit als formule wordt uitgevoerd.
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\n\r\t']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [];
  for (const w of wines) {
    const base = [w.producer, w.name, w.vintage, w.wine_type, w.country, w.region, w.appellation, (w.grapes || []).join(", "), w.alcohol, ACQ[w.acquisition] || "", w.source,
      w.price != null ? String(w.price).replace(".", ",") : "", w.price_unit, w.acquired_on, w.stock];
    const tail = [userName(w.created_by), shareUrl(w), space(w.space_id), w.classification, w.bottle_ml, w.drink_from, w.drink_until, w.description];
    const notes = w.notes.length ? w.notes : [null];
    for (const n of notes) {
      const tasting = [n ? METHOD_LABEL[methodOf(n)] : "", ...tcols.map((c) => (c.kind === "aromas" ? (n?.[c.key] || []).join(", ") : n?.[c.key]))];
      rows.push([...base, n ? namesText(n) : "", n?.tasted_on, n?.rating != null ? fmtRating(n.rating) : "", ...tasting,
        n?.food_pairing, n?.occasion, n?.text, n?.buy_again == null ? "" : n.buy_again ? "ja" : "nee", n?.is_private === 1 || w.is_private === 1 ? "ja" : "", ...tail]);
    }
  }
  const csv = "﻿" + [cols, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  return { csv, wines: wines.length, notes: wines.reduce((n, w) => n + w.notes.length, 0) };
}
