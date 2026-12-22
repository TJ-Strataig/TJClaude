/** Tekent een fles met etiket (SVG) voor de verzonnen wijnen van de demo: geen foto-opslag en geen echte etiketten. */
import { DEMO_WINES, DemoWine } from "./demoData";
import { escapeHtml } from "./util";

// Per type: achtergrond (boven, onder), glas (rand, midden) en capsule.
const LOOK: Record<string, [string, string, string, string, string]> = {
  rood: ["#6d2733", "#2c0d14", "#0e1510", "#2c3b2c", "#5a1420"],
  wit: ["#dfe3cf", "#9aa583", "#6f7b3c", "#c3c97c", "#c9a24a"],
  "rosé": ["#f6dcd4", "#d79a90", "#d98b80", "#f8c9bd", "#e7d6d0"],
  mousserend: ["#e9dfc4", "#a98f55", "#14301f", "#3a6246", "#c9a24a"],
  versterkt: ["#4a2a3a", "#170a12", "#0b0a0c", "#2b2229", "#1d1418"],
  dessert: ["#f3dfae", "#b98532", "#b9781d", "#f0c251", "#8a5a14"],
  oranje: ["#f2d3a8", "#b56a2b", "#a9561a", "#eba04f", "#5b3216"],
};
const RED_WALLS = [["#6d2733", "#2c0d14"], ["#a48a72", "#4f3a2c"], ["#5d6a68", "#222b2b"]]; // rood komt het meest voor: wat afwisseling
const PAPER = [["#fbf5e6", "#3a1a20", "#a8823a"], ["#f4efe6", "#1f2a37", "#7a2230"], ["#1f1a1c", "#f3e6cf", "#c9a24a"]];
// Hoge schouders (Bordeaux) en aflopende schouders (Bourgogne, Champagne, Mosel).
const SQUARE = "M268 120h64v130c0 40 58 44 58 104v356q0 30-30 30H240q-30 0-30-30V354c0-60 58-64 58-104z";
const SLOPED = "M270 120h60v110c4 70 72 110 72 190v290q0 30-30 30H228q-30 0-30-30V420c0-80 68-120 72-190z";
const SQUARE_REGIONS = ["Bordeaux", "Rioja", "Piemonte", "Toscane", "Barossa Valley", "Douro"];

/** Regels van hooguit `max` tekens, op woordgrenzen. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && `${line} ${word}`.length > max) {
      lines.push(line);
      line = word;
    } else line = `${line} ${word}`.trim();
  }
  return [...lines, line];
}

/** Bestandsnaam uit het fotoadres (`<wijn>-<jaar van openen>[-achter]`) → SVG, of null als de wijn niet bestaat. */
export function demoLabelSvg(file: string): string | null {
  const m = /^([a-z-]+)-(20\d\d)(-achter)?$/.exec(file);
  const index = m ? DEMO_WINES.findIndex((w) => w.key === m[1]) : -1;
  if (!m || index < 0) return null;
  const w = DEMO_WINES[index];
  const [wallTop, wallBottom, edge, middle, capsule] = LOOK[w.type] ?? LOOK.rood;
  const [top, bottom] = w.type === "rood" ? RED_WALLS[index % RED_WALLS.length] : [wallTop, wallBottom];
  const [paper, ink, accent] = PAPER[index % PAPER.length];
  const square = SQUARE_REGIONS.includes(w.region);
  const [x, width] = square ? [210, 180] : [198, 204];
  const neck = w.type === "mousserend" ? 170 : 120;
  const label = m[3] ? backText(w, ink, accent) : frontText(w, Number(m[2]), ink, accent);
  const height = label.bottom - 452 + 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
<linearGradient id="g"><stop offset="0" stop-color="${edge}"/><stop offset=".32" stop-color="${middle}"/><stop offset=".6" stop-color="${edge}"/><stop offset="1" stop-color="${edge}"/></linearGradient></defs>
<rect width="600" height="800" fill="url(#b)"/><ellipse cx="300" cy="742" rx="150" ry="16" fill="#000" opacity=".28"/>
<path d="${square ? SQUARE : SLOPED}" fill="url(#g)"/><rect x="264" y="70" width="72" height="${neck}" rx="8" fill="${capsule}"/><rect x="264" y="${58 + neck}" width="72" height="5" fill="#000" opacity=".25"/>
<rect x="${x}" y="452" width="${width}" height="${height}" fill="${paper}"/><rect x="${x + 7}" y="459" width="${width - 14}" height="${height - 14}" fill="none" stroke="${accent}" stroke-width="1.5"/>
<g font-family="Georgia, 'Times New Roman', serif" text-anchor="middle">${label.svg}</g></svg>`;
}

const textLine = (value: string, y: number, size: number, color: string, extra = "") =>
  `<text x="300" y="${y}" font-size="${size}" fill="${color}" ${extra}>${escapeHtml(value)}</text>`;

function frontText(w: DemoWine, year: number, ink: string, accent: string) {
  let y = 470;
  const add = (value: string, size: number, color: string, gap: number, extra = "") => textLine(value, (y += gap), size, color, extra);
  const name = wrap(w.name, 13);
  const rows = [
    ...wrap(w.producer, 19).map((l) => add(l, 17, ink, 21, 'letter-spacing="0.5"')),
    ...name.map((l, i) => add(l, name.length > 2 ? 23 : 27, ink, i ? 27 : 40, 'font-weight="700"')),
  ];
  y += 16;
  rows.push(`<path d="M270 ${y}h60" stroke="${accent}" stroke-width="2"/>`);
  y += 4;
  rows.push(...wrap(w.appellation, 22).map((l) => add(l, 14, accent, 19, 'font-style="italic"')), add(w.age === null ? "N.V." : String(year - w.age), 21, ink, 27));
  return { svg: rows.join(""), bottom: y };
}

function backText(w: DemoWine, ink: string, accent: string) {
  let y = 466;
  const rows = [...wrap(w.text, 25), "", ...wrap(w.grapes.join(", "), 25)].map((l) => textLine(l, (y += 18), 13, ink));
  rows.push(textLine(`${String(w.alcohol).replace(".", ",")}% vol · ${(w.ml ?? 750) / 10} cl`, (y += 28), 13, accent));
  return { svg: rows.join(""), bottom: y };
}
