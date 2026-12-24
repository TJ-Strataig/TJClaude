import { getWine } from "./wines";
import { METHOD_LABEL, methodOf, TASTING } from "./tasting";
import { CSP_SHARE, Env, escapeHtml } from "./util";

/** Voornamen bij de gebruikers-id's van deze fles (de interne id's komen niet op de openbare pagina). */
async function firstNames(env: Env, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = (
    await env.DB.prepare("SELECT id, name FROM users WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(unique)).all<{ id: string; name: string }>()
  ).results;
  return new Map(rows.map((r) => [r.id, r.name]));
}

function stars(r: number | null | undefined): string {
  if (r == null) return "";
  const full = Math.floor(r);
  const half = r - full >= 0.25 && r - full < 0.75;
  const shown = r - full >= 0.75 ? full + 1 : full;
  return "★".repeat(shown) + (half ? "½" : "") + ` ${String(r).replace(".", ",")}/5`;
}

const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
function fmtDate(v: unknown): string {
  if (!v) return "";
  const d = typeof v === "number" ? new Date(v) : new Date(`${v}T12:00:00Z`);
  return isNaN(d.getTime()) ? String(v) : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const fmtNum = (n: unknown) => String(n).replace(".", ",");
const euro = (n: unknown) => `€ ${Number(n).toFixed(2).replace(".", ",")}`;

/** Feitenlijst (label, waarde) → <dl>; lege waarden worden overgeslagen. Waarden worden hier ge-escaped. */
function factsHtml(rows: [string, unknown][]): string {
  const filled = rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return filled.length ? `<dl class="facts">${filled.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join("")}</dl>` : "";
}

export function wineTitle(w: { producer?: unknown; name?: unknown; vintage?: unknown }): string {
  const base = [w.producer, w.name].filter(Boolean).join(" – ") || "Wijn";
  return [base, w.vintage].filter(Boolean).join(" ");
}

/** Openbare alleen-lezen pagina voor één wijn, met Open Graph-tags voor de WhatsApp-preview. */
export async function sharePage(env: Env, url: URL, id: string): Promise<Response> {
  const wine = await getWine(env, id, null); // openbaar: alleen gedeelde wijn en notities
  if (!wine) return new Response("Wijn niet gevonden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const w = wine as Record<string, any>;
  const notes = (w.notes as Record<string, any>[]) ?? [];
  const names = await firstNames(env, [w.created_by, ...notes.flatMap((n) => [n.user_id, ...((n.co_tasters as string[]) ?? [])])]);
  const appLink = env.APP_URL ? `${env.APP_URL.replace(/#.*$/, "")}#/wijn/${encodeURIComponent(id)}` : "";
  return renderSharePage(w, (userId) => names.get(userId) ?? "Onbekend", url, appLink);
}

/** De pagina zelf; `w` bevat alleen wat openbaar mag zijn. Ook gebruikt door de demo (demo.ts). */
export function renderSharePage(w: Record<string, any>, nameOf: (id: string) => string, url: URL, appLink: string): Response {
  const title = wineTitle(w);
  const notes = (w.notes as Record<string, any>[]) ?? [];
  const rated = notes.filter((n) => n.rating != null);
  const avg = rated.length ? Math.round((rated.reduce((s, n) => s + n.rating, 0) / rated.length) * 10) / 10 : null;
  const origin = [...new Set([w.appellation, w.region, w.country].filter(Boolean))].join(", ");
  const grapes = (w.grapes as string[]).join(", ");
  const firstText = notes.find((n) => n.text)?.text ?? notes.find((n) => n.conclusion_note)?.conclusion_note ?? "";
  const descParts = [w.wine_type, origin, grapes, avg != null ? `${stars(avg)}` : "", firstText].filter(Boolean);
  const description = descParts.join(" · ").slice(0, 280);
  const img = w.thumb_url ? `${url.origin}${w.thumb_url}` : "";
  const bigImg = w.photo_url ? `${url.origin}${w.photo_url}` : img;

  const wineFacts = factsHtml([
    ["Wijnhuis", w.producer],
    ["Wijn", w.name],
    ["Jaartal", w.vintage],
    ["Type", w.wine_type],
    ["Land", w.country],
    ["Regio", w.region],
    ["Appellation", w.appellation],
    ["Classificatie", w.classification],
    ["Druiven", grapes],
    ["Alcohol", w.alcohol != null ? `${fmtNum(w.alcohol)}%` : ""],
    ["Fles", w.bottle_ml ? `${fmtNum(w.bottle_ml / 10)} cl` : ""],
    ["Drinkvenster", w.drink_from || w.drink_until ? `${w.drink_from ?? "…"} – ${w.drink_until ?? "…"}` : ""],
  ]);

  // Herkomst: wel winkel/restaurant, prijs en datum; niet van wie een wijn gekregen is.
  const acqLabel: Record<string, string> = { gekocht: "Gekocht bij", restaurant: "Gedronken bij", proeverij: "Geproefd op" };
  const acqFacts = factsHtml([
    [acqLabel[w.acquisition] ?? (w.acquisition === "gekregen" ? "Herkomst" : ""), w.acquisition === "gekregen" ? "gekregen" : w.acquisition === "anders" ? "" : w.source],
    ["Prijs", w.price != null && w.acquisition !== "gekregen" ? `${euro(w.price)} per ${w.price_unit === "glas" ? "glas" : "fles"}` : ""],
    ["Datum", fmtDate(w.acquired_on)],
    ["Toegevoegd door", `${nameOf(w.created_by)}, ${fmtDate(w.created_at)}`],
  ].filter(([k]) => k) as [string, unknown][]);

  const notesHtml = notes.map((n) => noteHtml(n, nameOf)).join("");

  const html = `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Wijnproefnotities</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Wijnproefnotities">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url.href)}">
${img ? `<meta property="og:image" content="${escapeHtml(img)}">\n<meta property="og:image:type" content="image/jpeg">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<style>
:root{--bg:#fbf6ef;--fg:#2b1a1e;--muted:#705a5f;--soft:#efe5d8;--accent:#96202f;--star:#a25c1f;--line:#ebdfd1;--serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,"Times New Roman",serif;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#180b0d;--fg:#f1e6dc;--muted:#bfa79f;--soft:#3a2224;--accent:#eab98c;--star:#e6b684;--line:#46292c}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--fg)}
.top{background:#4a0612;color:#fffdfb;padding:14px 16px;font:600 1.1rem/1.3 var(--serif)}.top div{max-width:648px;margin:0 auto}
main{max-width:680px;margin:0 auto;padding:16px 16px 40px}
img.hero{display:block;width:100%;max-height:70vh;object-fit:contain;border-radius:16px;background:var(--soft)}
h1{font:600 1.9rem/1.1 var(--serif);margin:2px 0 6px}.muted{color:var(--muted)}.stars{color:var(--star);white-space:nowrap}
.card{padding:0}
.note+.note{border-top:1px solid var(--line);margin-top:16px;padding-top:16px}.who{font-weight:600}
.house{margin-top:18px;color:var(--accent);font-weight:600}
h2{font:600 1.4rem/1.2 var(--serif);border-top:1px solid var(--line);margin:26px 0 12px;padding-top:22px}
.facts{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0}.facts dt{color:var(--muted)}.facts dd{margin:0}
.desc{margin:12px 0 0;font-size:.92rem;color:var(--muted)}
.when{font-weight:400;color:var(--muted);font-size:.85rem}
.sec{margin:8px 0 0}.sec b{color:var(--accent)}
p{margin:6px 0}a.btn{display:inline-block;margin-top:24px;background:#6a0d1d;color:#fff;font-weight:600;padding:12px 18px;border-radius:10px;text-decoration:none}
@media (prefers-color-scheme:dark){a.btn{background:#8e2636}}
</style>
</head>
<body><header class="top"><div>Wijnproefnotities</div></header><main>
${bigImg ? `<img class="hero" src="${escapeHtml(bigImg)}" alt="Foto van de fles">` : ""}
${w.back_photo_url ? `<img class="hero" style="margin-top:10px" src="${escapeHtml(url.origin + w.back_photo_url)}" alt="Achteretiket">` : ""}
${w.producer ? `<div class="house">${escapeHtml(w.producer)}</div>` : ""}
<h1>${escapeHtml([w.name || w.producer || "Wijn", w.vintage].filter(Boolean).join(" "))}</h1>
<div class="muted">${escapeHtml([w.wine_type, origin].filter(Boolean).join(" · "))}</div>
${avg != null ? `<div class="stars" style="margin-top:6px;font-size:1.1rem">${stars(avg)} <span class="muted" style="font-size:.85rem">(${rated.length}× beoordeeld)</span></div>` : ""}
${wineFacts ? `<h2>De wijn</h2><div class="card">${wineFacts}${w.description ? `<p class="desc">${escapeHtml(w.description)}</p>` : ""}</div>` : ""}
${notesHtml ? `<h2>Proefnotities (${notes.length})</h2><div class="card">${notesHtml}</div>` : ""}
${acqFacts ? `<h2>Herkomst</h2><div class="card">${acqFacts}</div>` : ""}
${appLink ? `<a class="btn" href="${escapeHtml(appLink)}">Open in de wijnapp</a>` : ""}
</main></body></html>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "content-security-policy": CSP_SHARE },
  });
}

/** Eén proefnotitie, per sectie van de gebruikte methode samengevat. */
function noteHtml(n: Record<string, any>, nameOf: (id: string) => string): string {
  const method = methodOf(n);
  const sections = TASTING[method].map((sec) => {
    const parts: string[] = [];
    for (const f of sec.fields) {
      const v = n[f.key];
      if (f.kind === "aromas") {
        if (Array.isArray(v) && v.length) parts.push(`${escapeHtml(f.label.toLowerCase())}: ${v.map((a: string) => escapeHtml(a)).join(", ")}`);
      } else if (v) {
        parts.push(`${escapeHtml(f.label.toLowerCase())}: ${escapeHtml(v)}`);
      }
    }
    if (n[sec.note]) parts.push(escapeHtml(n[sec.note]).replace(/\n/g, "<br>"));
    return parts.length ? `<p class="sec"><b>${sec.label}</b> · ${parts.join(" · ")}</p>` : "";
  }).join("");
  const extra = [["Past bij", n.food_pairing]].filter(([, v]) => v).map(([k, v]) => `<p><b>${k}:</b> ${escapeHtml(v)}</p>`).join("");
  const again = n.buy_again === 1 ? "<p>✓ Zou deze wijn nog eens kopen</p>" : n.buy_again === 0 ? "<p>✗ Zou deze wijn niet nog eens kopen</p>" : "";
  const who = [n.user_id, ...((n.co_tasters as string[]) ?? [])].map(nameOf);
  const guests = (n.guests as string[]) ?? [];
  const whoText = (who.length > 1 ? `${who.slice(0, -1).join(", ")} & ${who[who.length - 1]}` : who[0]) + (guests.length ? ` + ${guests.join(", ")}` : "");
  return `<div class="note"><div class="who">${escapeHtml(whoText)}${n.rating != null ? ` <span class="stars">${stars(n.rating)}</span>` : ""}${n.tasted_on ? ` <span class="when">· geproefd ${escapeHtml(fmtDate(n.tasted_on))}</span>` : ""} <span class="when">· ${METHOD_LABEL[method]}</span></div>
${sections}${extra}
${n.text ? `<p>${escapeHtml(n.text).replace(/\n/g, "<br>")}</p>` : ""}${again}</div>`;
}
