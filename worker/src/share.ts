import { getWine } from "./wines";
import { TASTING } from "./tasting";
import { CSP_SHARE, Env, escapeHtml } from "./util";

const USERS: Record<string, string> = { angela: "Angela", dorien: "Dorien", tije: "Tije" };

function stars(r: number | null | undefined): string {
  if (r == null) return "";
  const full = Math.floor(r);
  const half = r - full >= 0.25 && r - full < 0.75;
  const shown = r - full >= 0.75 ? full + 1 : full;
  return "★".repeat(shown) + (half ? "½" : "") + ` ${String(r).replace(".", ",")}/5`;
}

export function wineTitle(w: { producer?: unknown; name?: unknown; vintage?: unknown }): string {
  const base = [w.producer, w.name].filter(Boolean).join(" – ") || "Wijn";
  return [base, w.vintage].filter(Boolean).join(" ");
}

/** Openbare alleen-lezen pagina voor één wijn, met Open Graph-tags voor de WhatsApp-preview. */
export async function sharePage(env: Env, url: URL, id: string): Promise<Response> {
  const wine = await getWine(env, id);
  if (!wine) return new Response("Wijn niet gevonden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const w = wine as Record<string, any>;
  const title = wineTitle(w);
  const notes = (w.notes as Record<string, any>[]) ?? [];
  const rated = notes.filter((n) => n.rating != null);
  const avg = rated.length ? Math.round((rated.reduce((s, n) => s + n.rating, 0) / rated.length) * 10) / 10 : null;
  const origin = [...new Set([w.appellation, w.region, w.country].filter(Boolean))].join(", ");
  const grapes = (w.grapes as string[]).join(", ");
  const firstText = notes.find((n) => n.text)?.text ?? notes.find((n) => n.conclusion_note)?.conclusion_note ?? "";
  const descParts = [origin, grapes, avg != null ? `${stars(avg)}` : "", firstText].filter(Boolean);
  const description = descParts.join(" · ").slice(0, 280);
  const img = w.thumb_url ? `${url.origin}${w.thumb_url}` : "";
  const bigImg = w.photo_url ? `${url.origin}${w.photo_url}` : img;
  const appLink = env.APP_URL ? `${env.APP_URL.replace(/#.*$/, "")}#/wijn/${encodeURIComponent(id)}` : "";

  let acquisition = "";
  if (w.acquisition === "gekocht" || w.acquisition === "restaurant") {
    const price = w.price != null ? ` · € ${Number(w.price).toFixed(2).replace(".", ",")}${w.price_unit === "glas" ? " per glas" : ""}` : "";
    acquisition = `${w.acquisition === "restaurant" ? "Gedronken bij" : "Gekocht bij"} ${escapeHtml(w.source || "—")}${price}`;
  } else if (w.acquisition === "gekregen") {
    acquisition = "Gekregen";
  }

  const notesHtml = notes.map(noteHtml).join("");

  const html = `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Wijnnotities</title>
<meta name="description" content="${escapeHtml(description)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Wijnnotities">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(url.href)}">
${img ? `<meta property="og:image" content="${escapeHtml(img)}">\n<meta property="og:image:type" content="image/jpeg">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<style>
:root{--bg:#faf7f5;--fg:#2a1f22;--muted:#7a6a6e;--card:#fff;--accent:#7b1e3a;--line:#eadfe2}
@media (prefers-color-scheme:dark){:root{--bg:#171214;--fg:#f3ecee;--muted:#b3a4a8;--card:#221a1d;--accent:#e07a98;--line:#3a2d31}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--fg)}
main{max-width:560px;margin:0 auto;padding:16px}
img.hero{width:100%;max-height:70vh;object-fit:contain;border-radius:14px;background:var(--card)}
h1{font-size:1.4rem;margin:16px 0 4px}.muted{color:var(--muted)}.stars{color:#c9932b;white-space:nowrap}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-top:12px}
.note+.note{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}.who{font-weight:600}
.sec{margin:8px 0 0}.sec b{color:var(--accent)}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.tags span{background:var(--line);border-radius:99px;padding:2px 10px;font-size:.85rem}
p{margin:6px 0}a.btn{display:inline-block;margin-top:16px;background:var(--accent);color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none}
</style>
</head>
<body><main>
${bigImg ? `<img class="hero" src="${escapeHtml(bigImg)}" alt="Foto van de fles">` : ""}
${w.back_photo_url ? `<img class="hero" style="margin-top:10px" src="${escapeHtml(url.origin + w.back_photo_url)}" alt="Achteretiket">` : ""}
<h1>${escapeHtml(title)}</h1>
<div class="muted">${escapeHtml([w.wine_type, origin].filter(Boolean).join(" · "))}</div>
${grapes ? `<div class="muted">${escapeHtml(grapes)}</div>` : ""}
${avg != null ? `<div class="stars" style="margin-top:6px;font-size:1.1rem">${stars(avg)}</div>` : ""}
${acquisition ? `<div class="muted" style="margin-top:6px">${acquisition}</div>` : ""}
${notesHtml ? `<div class="card">${notesHtml}</div>` : ""}
${appLink ? `<a class="btn" href="${escapeHtml(appLink)}">Open in de wijnapp</a>` : ""}
</main></body></html>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "content-security-policy": CSP_SHARE },
  });
}

/** Eén proefnotitie, per sectie van het proefformulier samengevat. */
function noteHtml(n: Record<string, any>): string {
  const sections = TASTING.map((sec) => {
    const parts: string[] = [];
    for (const f of sec.fields) {
      const v = n[f.key];
      if (f.kind === "aromas") {
        if (Array.isArray(v) && v.length) parts.push(`aroma's: ${v.map((a: string) => escapeHtml(a)).join(", ")}`);
      } else if (v) {
        parts.push(`${escapeHtml(f.label.toLowerCase())}: ${escapeHtml(v)}`);
      }
    }
    if (n[sec.note]) parts.push(escapeHtml(n[sec.note]).replace(/\n/g, "<br>"));
    return parts.length ? `<p class="sec"><b>${sec.label}</b> · ${parts.join(" · ")}</p>` : "";
  }).join("");
  const extra = [["Past bij", n.food_pairing]].filter(([, v]) => v).map(([k, v]) => `<p><b>${k}:</b> ${escapeHtml(v)}</p>`).join("");
  return `<div class="note"><div class="who">${escapeHtml(USERS[n.user_id] ?? n.user_id)}${n.rating != null ? ` <span class="stars">${stars(n.rating)}</span>` : ""}</div>
${sections}${extra}
${n.text ? `<p>${escapeHtml(n.text).replace(/\n/g, "<br>")}</p>` : ""}</div>`;
}
