// Wijnproefnotities – mobiele webapp (vanilla JS, geen build-stap nodig)
import { AROMA_GROUPS, aromasIn, METHOD_LABEL, TASTING, WINE_COLORS, WSET_AROMA_GROUPS, WSET_COLORS } from "./tasting.js";
import { canCreateHere, createPasskey, deviceName, passkeysSupported, usePasskey } from "./passkeys.js";

// Leeg = zelfde adres als de app (productie op Cloudflare Pages); anders een apart API-adres (lokaal ontwikkelen).
const API = String(window.WIJN_CONFIG?.apiUrl || "").replace(/\/+$/, "");
const COPYRIGHT = "© 2026 Tije Rotman. Alle rechten voorbehouden.";
const copyrightLine = () => `<p class="small muted copyright">${esc(COPYRIGHT)}</p>`;

// De oorspronkelijke accounts hebben vaste kleuren; alle namen komen van de server (iedereen met wie je een omgeving deelt).
const LEGACY_NAMES = { angela: "Angela", dorien: "Dorien", tije: "Tije" };
const userName = (id) => state?.user?.people?.[id] ?? LEGACY_NAMES[id] ?? "Onbekend";
/** Iedereen met wie ik een omgeving deel, inclusief mijzelf. */
const knownPeople = () => Object.entries(state.user?.people || {}).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "nl"));
/** Proevers van een notitie: de maker plus de mede-proevers (app-gebruikers). */
const noteMembers = (n) => [n.user_id, ...(n.co_tasters || [])];
const isMember = (n, u) => noteMembers(n).includes(u);
const myNote = (w, me) => w.notes.find((n) => isMember(n, me));
/** "Tije & Dorien + Piet" */
function namesText(n) {
  const who = noteMembers(n).map(userName);
  const base = who.length > 1 ? `${who.slice(0, -1).join(", ")} & ${who[who.length - 1]}` : who[0];
  return base + (n.guests?.length ? ` + ${n.guests.join(", ")}` : "");
}

const TYPES = ["rood", "wit", "rosé", "mousserend", "oranje", "dessert", "versterkt"];
const ACQ = { gekocht: "Gekocht", gekregen: "Gekregen", restaurant: "Restaurant / bar", proeverij: "Proeverij / beurs", anders: "Anders" };
const SOURCE_LABEL = { gekocht: "Waar gekocht?", gekregen: "Van wie gekregen?", restaurant: "Welk restaurant of bar?", proeverij: "Welke proeverij of beurs?", anders: "Toelichting" };
const COMMON_GRAPES = [
  "Cabernet Sauvignon", "Merlot", "Pinot Noir", "Syrah", "Grenache", "Tempranillo", "Sangiovese", "Nebbiolo",
  "Malbec", "Zinfandel", "Primitivo", "Gamay", "Cabernet Franc", "Mourvèdre", "Carignan", "Barbera", "Corvina",
  "Montepulciano", "Touriga Nacional", "Pinotage", "Blaufränkisch", "Zweigelt", "Chardonnay", "Sauvignon Blanc",
  "Riesling", "Chenin Blanc", "Pinot Grigio", "Pinot Blanc", "Grüner Veltliner", "Gewürztraminer", "Viognier",
  "Albariño", "Verdejo", "Vermentino", "Sémillon", "Muscat", "Marsanne", "Roussanne", "Garganega", "Glera",
  "Trebbiano", "Assyrtiko", "Furmint", "Macabeo", "Xarel·lo", "Parellada",
];
const COUNTRIES = [
  "Frankrijk", "Italië", "Spanje", "Portugal", "Duitsland", "Oostenrijk", "Griekenland", "Hongarije", "Zuid-Afrika",
  "Verenigde Staten", "Chili", "Argentinië", "Australië", "Nieuw-Zeeland", "Nederland", "België", "Slovenië", "Georgië",
];
const SORTS = {
  new: "Nieuwst toegevoegd",
  old: "Oudst toegevoegd",
  rating: "Hoogste score",
  vintage_desc: "Jaartal (nieuw → oud)",
  vintage_asc: "Jaartal (oud → nieuw)",
  price_asc: "Prijs (laag → hoog)",
  price_desc: "Prijs (hoog → laag)",
  name: "Naam (A → Z)",
};
const EMPTY_FILTERS = {
  q: "", users: [], types: [], country: "", region: "", grape: "", vintageFrom: "", vintageTo: "",
  minRating: 0, acquisition: "", priceMax: "", buyAgain: false, inStock: false, privateOnly: false, space: "", sort: "new",
};

// ---------- opslag (per apparaat) ----------
/** Demobezoek (zie Demo onderaan): geldt alleen in dit tabblad en laat de eigen login en filters op dit apparaat staan. */
const DEMO = (() => { try { return sessionStorage.getItem("wijn_demo") === "1"; } catch { return false; } })();
const DEMO_READ_ONLY = "Dit is een demo: je kunt alles bekijken, maar niets wijzigen.";
const storage = () => (DEMO ? sessionStorage : localStorage);
const store = {
  get(k) { try { return storage().getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? storage().removeItem(k) : storage().setItem(k, v); } catch { /* privé-modus */ } },
};
function loadJson(k, fallback) { try { return JSON.parse(store.get(k) || "null") ?? fallback; } catch { return fallback; } }

const state = {
  token: store.get("wijn_token"),
  user: loadJson("wijn_user", null),
  meLoaded: false, // /api/me opnieuw geladen in deze sessie
  askPasskey: false, // de eenmalige vraag om een passkey in te stellen moet nog worden getoond
  wines: null,
  filters: { ...EMPTY_FILTERS, ...loadJson("wijn_filters", {}) },
  draft: null,
  photoFiles: new Map(),
  justAdded: null,
  listScroll: 0,
  cellar: null, // status van de wijnkelderkoppeling
  cellarFlow: null, // net gekozen kelderwijn: na de notitie vragen of de fles naar de historie moet
  pendingConsume: null,
  cellarLinkResult: null,
  cellarImportMsg: null,
  cellarSyncing: false,
};

// ---------- hulpfuncties ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
const norm = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const fmtRating = (r) => String(r).replace(".", ",");
const fmtPrice = (p) => `€ ${Number(p).toFixed(2).replace(".", ",")}`;
function fmtDate(v) {
  if (!v) return "";
  const d = typeof v === "number" ? new Date(v) : new Date(`${v}T12:00:00`);
  return isNaN(d) ? String(v) : d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" });
}
const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD in lokale tijd
const wineTitle = (w) => [w.producer, w.name].filter(Boolean).join(" – ") || "Onbekende wijn";
const wineTitleFull = (w) => [wineTitle(w), w.vintage].filter(Boolean).join(" ");
const originLine = (w) => [w.appellation && w.appellation !== w.region ? w.appellation : null, w.region, w.country].filter(Boolean).join(", ");
function avgRating(w) {
  const r = w.notes.filter((n) => n.rating != null).map((n) => n.rating);
  return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10 : null;
}
const photoSrc = (path) => (path ? API + path : "");
const shareUrl = (w) => `${API || location.origin}/s/${w.id}`;

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
}

const icons = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8c.5 4 .6 7.5-1.2 9.8A4.3 4.3 0 0 1 12 14.5a4.3 4.3 0 0 1-2.8-1.7C7.4 10.5 7.5 7 8 3z"/><path d="M12 14.5V20M8.5 21h7"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.3-4L3 10M3 4v6h6"/><path d="M4 13a8 8 0 0 0 14.3 4l2.7-3M21 20v-6h-6"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-9 9"/></svg>',
  bottle: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M10 2h4v5c2 1 3 3 3 5v9a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-9c0-2 1-4 3-5z"/><path d="M7 13h10v5H7z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const STAR = "M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.2l-5.8 3.2 1.2-6.5L2.6 9.4l6.5-.8z";
function starSvg(fill) {
  const f = Math.max(0, Math.min(1, fill));
  const clip = f >= 1 ? "none" : `inset(0 ${Math.round((1 - f) * 100)}% 0 0)`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR}" fill="var(--line)"/><path d="${STAR}" fill="var(--star)" style="clip-path:${clip}"/></svg>`;
}
function starsHtml(r, { showVal = true, size = 16 } = {}) {
  if (r == null) return "";
  const stars = [1, 2, 3, 4, 5].map((i) => `<span style="display:inline-block;width:${size}px;height:${size}px">${starSvg(Math.max(0, Math.min(1, r - i + 1)))}</span>`).join("");
  return `<span class="stars" role="img" aria-label="${fmtRating(r)} van 5 sterren">${stars}${showVal ? `<span class="val">${fmtRating(r)}</span>` : ""}</span>`;
}
const guestAvatar = (name) => `<span class="avatar guest" title="${esc(name)} (gast)">${esc(String(name).trim()[0]?.toUpperCase() || "?")}</span>`;
const colorFor = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 42% 34%)`; };
/** Avatar als de naam al bekend is (beheer, uitgenodigde leden). */
const avatarNamed = (id, name, cls = "") => `<span class="avatar u-${esc(id)} ${cls}"${LEGACY_NAMES[id] ? "" : ` style="--c:${colorFor(id)}"`} title="${esc(name)}">${esc(String(name || "?")[0].toUpperCase())}</span>`;
const avatar = (id, cls = "") => `<span class="avatar u-${esc(id)} ${cls}"${LEGACY_NAMES[id] ? "" : ` style="--c:${colorFor(id)}"`} title="${esc(userName(id))}">${esc(userName(id)[0] || "?")}</span>`;

// ---------- API ----------
async function api(path, { method = "GET", body, form } = {}) {
  // De server weigert in de demo elke wijziging; foto's en wachtwoorden gaan er niet eens naartoe.
  if (DEMO && (form || path.startsWith("/api/account/"))) throw new Error(DEMO_READ_ONLY);
  const headers = {};
  if (state.token) headers.authorization = `Bearer ${state.token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: payload });
  } catch {
    throw new Error("Geen verbinding met de server");
  }
  let data = null;
  try { data = await res.json(); } catch { /* geen JSON */ }
  if (res.status === 401 && !["/api/account/password"].includes(path) && !path.startsWith("/api/auth/")) {
    logout();
    throw new Error(data?.error || "Log opnieuw in");
  }
  if (res.status === 403 && data?.code === "upgrade_required" && state.user) {
    state.user.account = { ...(state.user.account || {}), needs_upgrade: true };
    state.user.mail_ready = true;
    route();
  }
  if (!res.ok) throw Object.assign(new Error(data?.error || `Fout ${res.status}`), { code: data?.code, status: res.status });
  return data;
}

function setSession(token, user) {
  state.token = token;
  if (user) { state.user = { ...(state.user || {}), ...user }; state.meLoaded = false; }
  store.set("wijn_token", token);
  store.set("wijn_user", JSON.stringify(state.user));
}
function logout({ quiet = false } = {}) {
  if (DEMO) return leaveDemo();
  state.token = null;
  state.user = null;
  state.wines = null;
  state.draft = null;
  state.cellar = null;
  state.cellarFlow = null;
  state.meLoaded = false;
  state.askPasskey = false;
  store.set("wijn_token", null);
  store.set("wijn_user", null);
  if (/^#\/uitnodiging\//.test(location.hash)) return route(); // sessie verlopen: de uitnodiging blijft in beeld
  if (quiet) { history.replaceState(null, "", "#/"); return; } // zonder opnieuw te routeren (de aanroeper toont zelf een scherm)
  if (location.hash && location.hash !== "#/") location.hash = "#/";
  else route();
}

function upsertLocal(wine) {
  if (!state.wines || !wine) return;
  const i = state.wines.findIndex((w) => w.id === wine.id);
  if (i >= 0) state.wines[i] = wine;
  else state.wines.unshift(wine);
}

// ---------- foto's ----------
function loadImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Deze foto kan niet worden gelezen. Probeer een JPEG of PNG."));
    };
    img.src = url;
  });
}
function toJpeg(img, max, quality) {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Foto verwerken mislukt"))), "image/jpeg", quality));
}
async function processPhoto(file) {
  const { img, url } = await loadImg(file);
  try {
    // Grote foto voor detail + AI; kleine (<300 kB) voor overzicht en WhatsApp-preview.
    return { photo: await toJpeg(img, 1600, 0.85), thumb: await toJpeg(img, 640, 0.78) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
/**
 * Flessen uit de wijnkelder komen binnen met alleen de grote foto. Maak voor je eigen flessen op de achtergrond een kleine
 * voor de lijst; een paar per keer, de rest volgt bij een volgend bezoek. Lukt het niet, dan blijft de grote foto staan.
 */
const thumbsTried = new Set();
let thumbsBusy = false;
async function addMissingThumbs(max = 10) {
  if (DEMO || thumbsBusy || !state.wines) return;
  const todo = state.wines.filter((w) => w.created_by === state.user?.id && w.photo_url && w.thumb_url === w.photo_url && !thumbsTried.has(w.photo_url)).slice(0, max);
  thumbsBusy = true;
  try {
    for (const w of todo) {
      thumbsTried.add(w.photo_url);
      const res = await fetch(photoSrc(w.photo_url));
      if (!res.ok) continue;
      const { img, url } = await loadImg(await res.blob());
      const form = new FormData();
      try { form.append("thumb", await toJpeg(img, 640, 0.78), "thumb.jpg"); } finally { URL.revokeObjectURL(url); }
      form.append("for", w.photo_url);
      upsertLocal(await api(`/api/wines/${encodeURIComponent(w.id)}/thumb`, { method: "POST", form }));
    }
  } catch { /* volgende keer opnieuw */ } finally { thumbsBusy = false; }
}
const photoFileName = (w) => `${norm(wineTitleFull(w)).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "wijn"}.jpg`;
async function prefetchPhoto(w) {
  if (DEMO || !w.photo_url || state.photoFiles.has(w.id)) return;
  try {
    const urls = [[w.photo_url, ""], [w.back_photo_url, "-achterkant"]].filter(([u]) => u);
    const files = [];
    for (const [url, suffix] of urls) {
      const res = await fetch(photoSrc(url));
      if (!res.ok) continue;
      const blob = await res.blob();
      files.push(new File([blob], photoFileName(w).replace(/\.jpg$/, `${suffix}.jpg`), { type: blob.type || "image/jpeg" }));
    }
    if (files.length) state.photoFiles.set(w.id, files);
  } catch { /* delen valt terug op link */ }
}

// ---------- delen ----------
function shareText(w, withUrl = true) {
  const lines = [`🍷 ${wineTitleFull(w)}`];
  const origin = originLine(w);
  if (origin) lines.push(origin);
  if (w.grapes?.length) lines.push(w.grapes.join(", "));
  const shared = w.notes.filter((n) => n.is_private !== 1);
  for (const n of shared) {
    if (n.rating == null && !n.quality) continue;
    lines.push(`${n.rating != null ? `⭐ ${fmtRating(n.rating)}/5` : "🍷"}${n.quality ? ` (${n.quality})` : ""} – ${namesText(n)}`);
  }
  const aromas = [...new Set(shared.flatMap((n) => [...(n.nose_aromas || []), ...(n.palate_aromas || [])]))].slice(0, 8);
  if (aromas.length) lines.push(`👃 ${aromas.join(", ")}`);
  const t = shared.find((n) => n.text)?.text;
  if (t) lines.push(`“${t.length > 220 ? `${t.slice(0, 217)}…` : t}”`);
  if (withUrl) lines.push(shareUrl(w));
  return lines.join("\n");
}
const whatsappHref = (w) => `https://wa.me/?text=${encodeURIComponent(shareText(w))}`;
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
async function nativeShare(w) {
  const all = state.photoFiles.get(w.id) || [];
  // Sommige apps accepteren maar één bestand: dan alleen de voorkant.
  const files = navigator.canShare?.({ files: all }) ? all : all.slice(0, 1);
  try {
    if (files.length && navigator.canShare?.({ files })) {
      await navigator.share({ files, title: wineTitleFull(w), text: shareText(w) });
    } else if (navigator.share) {
      await navigator.share({ title: wineTitleFull(w), text: shareText(w, false), url: shareUrl(w) });
    } else {
      toast((await copyText(shareText(w))) ? "Tekst en link gekopieerd" : "Delen wordt niet ondersteund in deze browser");
    }
  } catch (e) {
    if (e?.name !== "AbortError") toast(`Delen mislukt: ${e.message}`);
  }
}
function shareButtons(w) {
  return `<div class="btn-row">
    <button class="btn primary" data-act="share">${icons.share} Deel met foto</button>
    <a class="btn whatsapp" href="${esc(whatsappHref(w))}" target="_blank" rel="noopener">${icons.whatsapp} WhatsApp</a>
  </div>
  <button class="linkbtn small" data-act="copy" style="margin-top:10px">${"Kopieer link naar openbare pagina"}</button>`;
}
function bindShare(root, w) {
  $$('[data-act="share"]', root).forEach((b) => b.addEventListener("click", () => nativeShare(w)));
  $$('[data-act="copy"]', root).forEach((b) =>
    b.addEventListener("click", async () => toast((await copyText(shareUrl(w))) ? "Link gekopieerd" : shareUrl(w))),
  );
}

// ---------- layout ----------
/** Hoofdschermen (menu, geen terugknop) tonen het logo met daaronder de titel; `band` staat naast die titel. `sub`: wel het menu, maar de gewone titelbalk. */
function shell({ title, back, actions = "", body, nav = true, active = "", band = "", wide = false, sub = false }) {
  const main = nav && !back && !sub;
  const cls = wide ? " wide" : "";
  const links = `
    <a href="#/" class="${active === "list" ? "active" : ""}">${icons.list}<span>Wijnen</span></a>
    <a href="#/toevoegen" class="${active === "add" ? "active" : ""}">${icons.plus}<span>Toevoegen</span></a>
    <a href="#/profiel" class="${active === "profile" ? "active" : ""}">${icons.user}<span>Profiel</span></a>`;
  return `
  <header class="topbar${cls}"><div class="topbar-inner">
    ${back ? `<a class="icon-btn" href="${esc(back)}" aria-label="Terug">${icons.back}</a>` : ""}
    ${main ? '<a class="brand" href="#/"><i class="logo" aria-hidden="true"></i><span>Wijnproefnotities</span></a>' : `<h1>${esc(title)}</h1>`}
    ${nav ? `<nav class="topnav" aria-label="Hoofdmenu">${links}</nav>` : ""}${actions}
  </div></header>
  ${DEMO ? `<div class="demo-banner" role="note"><span>Demo met verzonnen wijnen. Je kijkt mee als ${esc(state.user?.name || "bezoeker")}; wijzigen kan niet.</span><button type="button" data-demo-leave aria-label="Demo verlaten">Verlaten</button></div>` : ""}
  ${main ? `<div class="band${cls}"><div class="band-inner"><h1>${esc(title)}</h1>${band}</div></div>` : ""}
  <main class="page${cls}">${body}</main>
  ${nav ? `<nav class="bottomnav" aria-label="Hoofdmenu"><div class="bottomnav-inner">${links}</div></nav>` : ""}`;
}
function render(html) {
  $("#app").innerHTML = html;
}

// ---------- router ----------
let routeSeq = 0;
/** Voor schermen die eerst iets laden: geeft een functie die zegt of dit scherm nog actueel is. */
const routeGuard = () => { const mine = routeSeq; return () => mine === routeSeq; };
function route() {
  routeSeq++;
  // Weg uit "Wijn toevoegen" (bijv. via het menu): wat al is ingevuld blijft in het concept staan.
  state.draft?.keep?.();
  closeSheet();
  closePicker();
  const rawHash = location.hash.replace(/^#\/?/, "");
  // Een link voor een echt account, geopend in het tabblad van de demo: eerst de demo uit.
  if (DEMO && /^(bevestig|herstel|overstap|registreren|vergeten|uitnodiging|wijnkelder-koppeling)\b/.test(rawHash)) return leaveDemo(location.hash);
  if (rawHash.startsWith("wijnkelder-koppeling")) return renderCellarReturn(rawHash);
  const p0 = rawHash.split("/").filter(Boolean);
  if (p0[0] === "demo") return DEMO ? location.replace("#/") : renderDemoLogin();
  // Links uit e-mails werken ook zonder ingelogd te zijn.
  if (p0[0] === "bevestig" && p0[1]) return renderVerifyEmail(p0[1]);
  if (p0[0] === "herstel" && p0[1]) return renderResetPassword(p0[1]);
  if (p0[0] === "overstap" && p0[1]) return renderUpgradeLink(p0[1]);
  if (p0[0] === "privacy") return renderPrivacy();
  if (!state.token) {
    if (p0[0] === "registreren") return renderRegister(p0[1]);
    if (p0[0] === "vergeten") return renderForgot();
    if (p0[0] === "uitnodiging" && p0[1]) {
      if (p0[2] === "inloggen") return renderLogin();
      return p0[2] === "registreren" ? renderRegister(null, p0[1]) : renderInviteLink(p0[1]);
    }
    return renderLogin();
  }
  if (!state.meLoaded) {
    render('<div class="loading" style="min-height:100dvh;align-items:center"><div class="spinner dark"></div></div>');
    loadMe().then(checkPasskeyQuestion).then(() => route()).catch(() => {});
    return;
  }
  // Nog niet overgestapt (sessie van vóór het afschaffen van de pincode): eerst overstappen.
  if (state.user.account?.needs_upgrade && state.user.mail_ready) return renderUpgrade();
  if (state.askPasskey) return renderPasskeyQuestion();
  const hash = location.hash.replace(/^#\/?/, "");
  const parts = hash.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "registreren" && parts[1]) {
    return messageScreen("Je hebt al een account", `Je bent ingelogd als ${state.user.name}. Een aanvraag vanuit de wijnkelder is alleen voor een nieuw account.`, "#/", "Naar mijn proefnotities");
  }
  if (parts[0] === "nieuw") return renderAdd();
  if (parts[0] === "toevoegen") return renderAddChoice();
  if (parts[0] === "kies-fles") return renderPickWine();
  if (parts[0] === "wijnkelder") return parts[1] ? renderCellarSelect(parts[1]) : renderCellarList();
  if (parts[0] === "wijn" && parts[1]) {
    if (parts[2] === "bewerk") return renderEditWine(parts[1]);
    if (parts[2] === "notitie") return renderEditNote(parts[1]);
    return renderDetail(parts[1]);
  }
  if (parts[0] === "profiel") return renderProfile();
  if (parts[0] === "groepen") return renderGroups();
  if (parts[0] === "uitnodiging" && parts[1]) return renderInviteLink(parts[1]);
  if (parts[0] === "beheer") return renderAdmin();
  return renderList();
}
window.addEventListener("hashchange", () => {
  window.scrollTo(0, 0);
  route();
});

// ---------- overzicht ----------
function saveFilters() {
  store.set("wijn_filters", JSON.stringify(state.filters));
}
function activeFilterCount(f = state.filters) {
  return (f.users.length ? 1 : 0) + (f.types.length ? 1 : 0) + ["country", "region", "grape", "acquisition", "priceMax"].filter((k) => f[k]).length +
    (f.vintageFrom || f.vintageTo ? 1 : 0) + (f.minRating ? 1 : 0) + (f.buyAgain ? 1 : 0) + (f.inStock ? 1 : 0) + (f.privateOnly ? 1 : 0);
}
function searchText(w) {
  return [w.producer, w.name, w.vintage, w.country, w.region, w.appellation, w.classification, w.source, w.description, ...(w.grapes || []),
    ...w.notes.flatMap((n) => [...(n.guests || []), n.text, n.color_hue, n.color_note, n.nose_note, n.palate_note, n.conclusion_note, n.quality, n.food_pairing, n.occasion,
      ...(n.nose_aromas || []), ...(n.palate_aromas || [])])].join(" ");
}
function applyFilters(wines, f) {
  const q = norm(f.q);
  const list = wines.filter((w) => {
    if (f.users.length && !f.users.some((u) => w.created_by === u || w.notes.some((n) => isMember(n, u)))) return false;
    if (f.types.length && !f.types.includes(w.wine_type)) return false;
    if (f.country && norm(w.country) !== norm(f.country)) return false;
    if (f.region && norm(w.region) !== norm(f.region)) return false;
    if (f.grape && !(w.grapes || []).some((g) => norm(g) === norm(f.grape))) return false;
    if (f.vintageFrom && !(w.vintage >= Number(f.vintageFrom))) return false;
    if (f.vintageTo && !(w.vintage && w.vintage <= Number(f.vintageTo))) return false;
    if (f.minRating && !(avgRating(w) >= f.minRating)) return false;
    if (f.acquisition && w.acquisition !== f.acquisition) return false;
    if (f.priceMax && !(w.price != null && w.price <= Number(String(f.priceMax).replace(",", ".")))) return false;
    if (f.buyAgain && !w.notes.some((n) => n.buy_again === 1)) return false;
    if (f.inStock && !(w.stock > 0)) return false;
    if (f.privateOnly && !(w.is_private === 1 || w.notes.some((n) => n.is_private === 1))) return false;
    if (f.space && w.space_id !== f.space) return false;
    if (q && !q.split(/\s+/).every((part) => norm(searchText(w)).includes(part))) return false;
    return true;
  });
  const nullsLast = (a, b, dir) => (a == null && b == null ? 0 : a == null ? 1 : b == null ? -1 : dir * (a - b));
  const sorters = {
    new: (a, b) => b.created_at - a.created_at,
    old: (a, b) => a.created_at - b.created_at,
    rating: (a, b) => nullsLast(avgRating(a), avgRating(b), -1) || b.created_at - a.created_at,
    vintage_desc: (a, b) => nullsLast(a.vintage, b.vintage, -1),
    vintage_asc: (a, b) => nullsLast(a.vintage, b.vintage, 1),
    price_asc: (a, b) => nullsLast(a.price, b.price, 1),
    price_desc: (a, b) => nullsLast(a.price, b.price, -1),
    name: (a, b) => wineTitle(a).localeCompare(wineTitle(b), "nl"),
  };
  return list.sort(sorters[f.sort] || sorters.new);
}
/** Unieke waarden (hoofdletterongevoelig), met de meest gebruikte schrijfwijze. */
function distinct(values) {
  const map = new Map();
  for (const v of values) {
    if (!v) continue;
    const k = norm(v);
    const e = map.get(k) || { counts: new Map(), total: 0 };
    e.counts.set(v, (e.counts.get(v) || 0) + 1);
    e.total++;
    map.set(k, e);
  }
  return [...map.values()]
    .map((e) => [...e.counts.entries()].sort((a, b) => b[1] - a[1])[0][0])
    .sort((a, b) => a.localeCompare(b, "nl"));
}

function wineCard(w) {
  const avg = avgRating(w);
  // Alle proevers: makers en mede-proevers van de notities, plus gasten zonder account.
  const tasters = [...new Set(w.notes.flatMap(noteMembers))];
  const guests = [...new Set(w.notes.flatMap((n) => n.guests || []))];
  const people = [...(tasters.length ? tasters : [w.created_by]).map((u) => avatar(u)), ...guests.map(guestAvatar)];
  const sub = [w.vintage, originLine(w)].filter(Boolean).join(" · ");
  const spaceTag = mySpaceList().length > 1 && !state.filters.space ? `<span class="space-tag">${esc(spaceLabel(spaceById(w.space_id)))}</span>` : "";
  return `<a class="card winecard" href="#/wijn/${esc(w.id)}">
    ${w.thumb_url ? `<img class="thumb" loading="lazy" src="${esc(photoSrc(w.thumb_url))}" alt="">` : `<div class="thumb placeholder"><i class="fles t-${esc(w.wine_type || "none")}"></i></div>`}
    <div class="info">
      <div class="title"><span class="typedot t-${esc(w.wine_type || "none")}" title="${esc(w.wine_type || "")}"></span>${w.is_private === 1 ? '<span title="Privé" aria-label="Privé">🔒 </span>' : ""}${esc(wineTitle(w))}</div>${spaceTag}
      ${sub ? `<div class="sub">${esc(sub)}</div>` : ""}
      ${w.grapes?.length ? `<div class="sub">${esc(w.grapes.join(", "))}</div>` : ""}
      <div class="bottom">
        ${avg != null ? starsHtml(avg) : '<span class="muted small">Nog geen score</span>'}
        <span class="people">${w.price != null ? `<span class="small muted">${fmtPrice(w.price)}</span>` : ""}<span class="avatars">${people.slice(0, 5).join("")}${people.length > 5 ? `<span class="avatar more" title="${people.length - 5} meer">+${people.length - 5}</span>` : ""}</span></span>
      </div>
    </div>
  </a>`;
}

async function renderList() {
  render(shell({
    title: "Wijnen",
    active: "list",
    actions: `<a class="icon-btn" href="#/profiel" aria-label="Profiel">${avatar(state.user?.id || "")}</a>`,
    band: spaceChips(),
    wide: true,
    body: `<div class="searchrow">
        <label class="search">${icons.search}<input id="q" type="search" placeholder="Zoek op naam, druif, aroma…" value="${esc(state.filters.q)}" autocomplete="off"></label>
        <button class="btn filter-btn" id="openfilters" aria-label="Filters">${icons.filter}<span class="count hidden" id="fcount"></span></button>
      </div>
      <div id="moved"></div>
      <div id="cellarsync"></div>
      <div class="active-filters" id="chips"></div>
      <div class="listmeta"><span class="muted small" id="count"></span>
        <select id="sort" aria-label="Sorteren">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${state.filters.sort === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
      <div id="results">${state.wines ? "" : '<div class="loading"><div class="spinner dark"></div></div>'}</div>`,
  }));
  $("#q").addEventListener("input", (e) => {
    state.filters.q = e.target.value;
    saveFilters();
    updateResults();
  });
  $("#sort").addEventListener("change", (e) => {
    state.filters.sort = e.target.value;
    saveFilters();
    updateResults();
  });
  $("#openfilters").addEventListener("click", openFilterSheet);
  drawSyncButton();
  passkeyPlace().then(({ here, origin }) => { if (!here && origin && isInstalled() && $("#moved")) showMoved($("#moved"), origin); });
  $$("[data-space]").forEach((b) => b.addEventListener("click", () => {
    state.filters.space = b.dataset.space;
    saveFilters();
    $$("[data-space]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    updateResults();
  }));
  if (state.wines) {
    updateResults();
    window.scrollTo(0, state.listScroll);
  }
  try {
    state.wines = await api("/api/wines");
    if ($("#results")) updateResults();
    addMissingThumbs();
  } catch (e) {
    if ($("#results") && !state.wines) $("#results").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    else toast(e.message);
  }
}

function filterChipsData() {
  const f = state.filters;
  const chips = [];
  if (f.users.length) chips.push(["users", `Proever: ${f.users.map(userName).join(", ")}`]);
  if (f.types.length) chips.push(["types", f.types.join(", ")]);
  if (f.country) chips.push(["country", f.country]);
  if (f.region) chips.push(["region", f.region]);
  if (f.grape) chips.push(["grape", f.grape]);
  if (f.vintageFrom || f.vintageTo) chips.push(["vintage", `Jaartal ${f.vintageFrom || "…"}–${f.vintageTo || "…"}`]);
  if (f.minRating) chips.push(["minRating", `≥ ${fmtRating(f.minRating)} ★`]);
  if (f.acquisition) chips.push(["acquisition", ACQ[f.acquisition]]);
  if (f.priceMax) chips.push(["priceMax", `≤ € ${f.priceMax}`]);
  if (f.buyAgain) chips.push(["buyAgain", "Nog eens kopen"]);
  if (f.inStock) chips.push(["inStock", "Op voorraad"]);
  if (f.privateOnly) chips.push(["privateOnly", "🔒 Privé"]);
  return chips;
}
function clearFilter(key) {
  const f = state.filters;
  if (key === "vintage") { f.vintageFrom = ""; f.vintageTo = ""; }
  else if (key === "country") { f.country = ""; f.region = ""; }
  else f[key] = EMPTY_FILTERS[key];
  saveFilters();
}

function updateResults() {
  const results = $("#results");
  if (!results || !state.wines) return;
  const list = applyFilters(state.wines, state.filters);
  const n = activeFilterCount();
  $("#fcount").textContent = n;
  $("#fcount").classList.toggle("hidden", !n);
  $("#chips").innerHTML = filterChipsData().map(([k, label]) => `<button type="button" data-k="${k}">${esc(label)} ✕</button>`).join("");
  $$("#chips button").forEach((b) => b.addEventListener("click", () => { clearFilter(b.dataset.k); updateResults(); }));
  const total = state.wines.length;
  $("#count").textContent = list.length === total ? `${total} ${total === 1 ? "wijn" : "wijnen"}` : `${list.length} van ${total} wijnen`;
  if (!total) {
    results.innerHTML = `<div class="empty">${icons.bottle}<p>Nog geen wijnen.<br>Tik op <b>+</b> om je eerste fles toe te voegen.</p></div>`;
  } else if (!list.length) {
    results.innerHTML = `<div class="empty"><p>Geen wijnen gevonden met deze filters.</p><button class="btn" id="resetf">Filters wissen</button></div>`;
    $("#resetf").addEventListener("click", () => {
      state.filters = { ...EMPTY_FILTERS, sort: state.filters.sort };
      saveFilters();
      $("#q").value = "";
      updateResults();
    });
  } else {
    results.innerHTML = `<div class="winelist">${list.map(wineCard).join("")}</div>`;
    $$(".winecard", results).forEach((a) => a.addEventListener("click", () => { state.listScroll = window.scrollY; }));
  }
}

let sheetEl = null;
function closeSheet() {
  sheetEl?.remove();
  sheetEl = null;
  document.body.style.overflow = "";
}
function openFilterSheet() {
  const wines = state.wines || [];
  const f = state.filters;
  const countries = distinct(wines.map((w) => w.country));
  const regions = distinct(wines.filter((w) => !f.country || norm(w.country) === norm(f.country)).map((w) => w.region));
  const grapes = distinct(wines.flatMap((w) => w.grapes || []));
  const vintages = [...new Set(wines.map((w) => w.vintage).filter(Boolean))].sort((a, b) => b - a);
  const opt = (vals, cur, empty = "Alle") => `<option value="">${empty}</option>${vals.map((v) => `<option ${norm(v) === norm(cur) ? "selected" : ""}>${esc(v)}</option>`).join("")}`;
  const toggle = (group, val, on, label) => `<button type="button" class="chip-btn" data-group="${group}" data-v="${esc(val)}" aria-pressed="${on}">${label}</button>`;

  closeSheet();
  sheetEl = document.createElement("div");
  sheetEl.innerHTML = `<div class="sheet-backdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Filters"><div class="sheet-inner">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><h2>Filters</h2><button class="linkbtn" id="fclear">Alles wissen</button></div>
    <div class="section-title">Proever</div>
    <div class="chips">${knownPeople().map((u) => toggle("users", u.id, f.users.includes(u.id), `${avatar(u.id)} ${esc(u.name)}`)).join("")}</div>
    <div class="section-title">Type</div>
    <div class="chips">${TYPES.map((t) => toggle("types", t, f.types.includes(t), `<span class="typedot t-${t}"></span>${t}`)).join("")}</div>
    <div class="section-title">Herkomst van de wijn</div>
    <div class="stack">
      <label class="field"><span class="label">Land</span><select data-f="country">${opt(countries, f.country)}</select></label>
      <label class="field"><span class="label">Regio</span><select data-f="region">${opt(regions, f.region)}</select></label>
      <label class="field"><span class="label">Druif</span><select data-f="grape">${opt(grapes, f.grape)}</select></label>
      <div class="grid2">
        <label class="field"><span class="label">Jaartal vanaf</span><select data-f="vintageFrom">${opt(vintages.map(String), f.vintageFrom, "—")}</select></label>
        <label class="field"><span class="label">Jaartal t/m</span><select data-f="vintageTo">${opt(vintages.map(String), f.vintageTo, "—")}</select></label>
      </div>
    </div>
    <div class="section-title">Minimale score</div>
    <div class="chips">${[0, 3, 3.5, 4, 4.5].map((r) => toggle("minRating", r, f.minRating === r, r ? `≥ ${fmtRating(r)} ★` : "Alle")).join("")}</div>
    <div class="section-title">Gekocht of gekregen</div>
    <div class="chips">${toggle("acquisition", "", !f.acquisition, "Alle")}${Object.entries(ACQ).map(([k, v]) => toggle("acquisition", k, f.acquisition === k, v)).join("")}</div>
    <div class="section-title">Overig</div>
    <div class="stack">
      <label class="field"><span class="label">Maximale prijs (€)</span><input type="text" inputmode="decimal" data-f="priceMax" value="${esc(f.priceMax)}" placeholder="bv. 20"></label>
      <label class="check"><input type="checkbox" data-f="buyAgain" ${f.buyAgain ? "checked" : ""}> Alleen wijnen die iemand nog eens wil kopen</label>
      <label class="check"><input type="checkbox" data-f="inStock" ${f.inStock ? "checked" : ""}> Alleen wijnen op voorraad</label>
      <label class="check"><input type="checkbox" data-f="privateOnly" ${f.privateOnly ? "checked" : ""}> Alleen mijn privé-wijnen en -notities</label>
    </div>
    <div class="sheet-foot"><button class="btn primary" id="fdone"></button></div>
  </div></div>`;
  document.body.appendChild(sheetEl);
  document.body.style.overflow = "hidden";

  const refresh = () => {
    saveFilters();
    updateResults();
    const n = applyFilters(state.wines || [], state.filters).length;
    $("#fdone", sheetEl).textContent = `Toon ${n} ${n === 1 ? "wijn" : "wijnen"}`;
  };
  $$(".chip-btn", sheetEl).forEach((b) =>
    b.addEventListener("click", () => {
      const g = b.dataset.group;
      const v = b.dataset.v;
      if (g === "users" || g === "types") {
        f[g] = f[g].includes(v) ? f[g].filter((x) => x !== v) : [...f[g], v];
        b.setAttribute("aria-pressed", String(f[g].includes(v)));
      } else {
        f[g] = g === "minRating" ? Number(v) : v;
        $$(`[data-group="${g}"]`, sheetEl).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      }
      refresh();
    }),
  );
  $$("[data-f]", sheetEl).forEach((el) =>
    el.addEventListener(el.tagName === "INPUT" && el.type === "text" ? "input" : "change", () => {
      f[el.dataset.f] = el.type === "checkbox" ? el.checked : el.value;
      if (el.dataset.f === "country") {
        f.region = "";
        openFilterSheet(); // regio-lijst opnieuw opbouwen
        return;
      }
      refresh();
    }),
  );
  $("#fclear", sheetEl).addEventListener("click", () => {
    state.filters = { ...EMPTY_FILTERS, q: state.filters.q, sort: state.filters.sort };
    saveFilters();
    updateResults();
    openFilterSheet();
  });
  $(".sheet-backdrop", sheetEl).addEventListener("click", closeSheet);
  $("#fdone", sheetEl).addEventListener("click", closeSheet);
  refresh();
}

// ---------- formulier-widgets ----------
function field(label, inner, hint = "") {
  return `<label class="field"><span class="label">${label}</span>${inner}${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
}
function textInput(name, value, attrs = "") {
  return `<input type="text" name="${name}" value="${esc(value ?? "")}" ${attrs}>`;
}
function datalist(id, values) {
  return `<datalist id="${id}">${values.map((v) => `<option value="${esc(v)}">`).join("")}</datalist>`;
}
function chipRadios(name, options, value, { allowNone = true } = {}) {
  return `<div class="chips" data-radio="${name}" ${allowNone ? 'data-allow-none="1"' : ""}>${options
    .map(([v, label]) => `<label class="chip"><input type="radio" name="${name}" value="${esc(v)}" ${String(value ?? "") === String(v) ? "checked" : ""}><span>${label}</span></label>`)
    .join("")}</div>`;
}
function tagField(name, values = [], { suggestions = [], quick = [], placeholder = "Typ en druk op Enter" } = {}) {
  return `<div class="tagfield" data-name="${name}">
    <input type="hidden" name="${name}" value="${esc(JSON.stringify(values))}">
    <div class="taginput"><span class="tagitems" style="display:contents"></span><input type="text" list="dl-${name}" placeholder="${esc(placeholder)}" enterkeyhint="done" autocapitalize="off"></div>
    ${datalist(`dl-${name}`, suggestions)}
    ${quick.length ? `<div class="chips ${quick.length > 16 ? "collapsed" : ""}" style="margin-top:8px">${quick.map((q) => `<button type="button" class="chip-btn" data-q="${esc(q)}" aria-pressed="false">${esc(q)}</button>`).join("")}${quick.length > 16 ? '<button type="button" class="linkbtn small" data-more>Meer…</button>' : ""}</div>` : ""}
  </div>`;
}
function starInput(name, value) {
  return `<div class="starinput" data-name="${name}" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="5" aria-label="Score">
    <input type="hidden" name="${name}" value="${esc(value ?? "")}">
    ${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-i="${i}" tabindex="-1" aria-label="${i} sterren"></button>`).join("")}
    <span class="val"></span><button type="button" class="linkbtn small" data-clear>wis</button>
  </div>`;
}

function initWidgets(root) {
  initTastingWidgets(root);
  bindTasters(root);
  // tag-invoer
  $$(".tagfield", root).forEach((tf) => {
    const hidden = $('input[type="hidden"]', tf);
    const input = $('input[type="text"]', tf);
    let values = JSON.parse(hidden.value || "[]");
    const draw = () => {
      hidden.value = JSON.stringify(values);
      $(".tagitems", tf).innerHTML = values.map((v, i) => `<span class="tag">${esc(v)}<button type="button" data-i="${i}" aria-label="Verwijder ${esc(v)}">×</button></span>`).join("");
      $$(".tagitems button", tf).forEach((b) => b.addEventListener("click", () => { values.splice(Number(b.dataset.i), 1); draw(); }));
      $$("[data-q]", tf).forEach((b) => b.setAttribute("aria-pressed", String(values.some((v) => norm(v) === norm(b.dataset.q)))));
    };
    const add = (raw) => {
      for (const part of String(raw).split(",")) {
        const v = part.trim();
        if (v && !values.some((x) => norm(x) === norm(v))) values.push(v);
      }
      input.value = "";
      draw();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(input.value); }
      else if (e.key === "Backspace" && !input.value && values.length) { values.pop(); draw(); }
    });
    input.addEventListener("change", () => add(input.value));
    $("[data-more]", tf)?.addEventListener("click", (e) => { e.target.parentElement.classList.remove("collapsed"); e.target.remove(); });
    input.addEventListener("blur", () => add(input.value));
    $$("[data-q]", tf).forEach((b) =>
      b.addEventListener("click", () => {
        const q = b.dataset.q;
        const i = values.findIndex((v) => norm(v) === norm(q));
        if (i >= 0) values.splice(i, 1);
        else values.push(q);
        draw();
      }),
    );
    draw();
  });
  // sterren (halve sterren: tik op de linkerhelft)
  $$(".starinput", root).forEach((si) => {
    const hidden = $('input[type="hidden"]', si);
    const draw = () => {
      const v = hidden.value === "" ? null : Number(hidden.value);
      $$("button[data-i]", si).forEach((b) => { b.innerHTML = starSvg(v == null ? 0 : Math.max(0, Math.min(1, v - Number(b.dataset.i) + 1))); });
      $(".val", si).textContent = v == null ? "" : fmtRating(v);
      $("[data-clear]", si).classList.toggle("hidden", v == null);
      si.setAttribute("aria-valuenow", v ?? 0);
    };
    $$("button[data-i]", si).forEach((b) =>
      b.addEventListener("click", (e) => {
        const rect = b.getBoundingClientRect();
        const half = e.detail > 0 && e.clientX - rect.left < rect.width / 2;
        hidden.value = String(Number(b.dataset.i) - (half ? 0.5 : 0));
        draw();
      }),
    );
    $("[data-clear]", si).addEventListener("click", () => { hidden.value = ""; draw(); });
    si.addEventListener("keydown", (e) => {
      const v = hidden.value === "" ? 0 : Number(hidden.value);
      if (e.key === "ArrowRight" || e.key === "ArrowUp") { hidden.value = String(Math.min(5, v + 0.5)); draw(); e.preventDefault(); }
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") { hidden.value = v <= 0.5 ? "" : String(v - 0.5); draw(); e.preventDefault(); }
    });
    draw();
  });
  // schalen 1–5 (nogmaals tikken = wissen)
  $$(".scale", root).forEach((sc) => {
    const hidden = $('input[type="hidden"]', sc);
    $$("button", sc).forEach((b) =>
      b.addEventListener("click", () => {
        hidden.value = hidden.value === b.dataset.v ? "" : b.dataset.v;
        $$("button", sc).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === hidden.value)));
      }),
    );
  });
  // keuzechips die je ook weer kunt uitzetten
  $$("[data-radio][data-allow-none] input", root).forEach((input) => {
    input.addEventListener("click", () => {
      if (input.dataset.was === "1") {
        input.checked = false;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      $$(`input[name="${input.name}"]`, root).forEach((x) => { x.dataset.was = x.checked ? "1" : ""; });
    });
    input.dataset.was = input.checked ? "1" : "";
  });
}

function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === "radio") {
      if (!(el.name in out)) out[el.name] = null;
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === "checkbox") out[el.name] = el.checked;
    else if (el.type === "hidden" && (el.closest(".tagfield") || el.dataset.json)) out[el.name] = JSON.parse(el.value || "[]");
    else out[el.name] = el.value.trim();
  }
  return out;
}

function suggestionLists() {
  const wines = state.wines || [];
  return {
    producers: distinct(wines.map((w) => w.producer)),
    countries: distinct([...COUNTRIES, ...wines.map((w) => w.country)]),
    regions: distinct(wines.map((w) => w.region)),
    appellations: distinct(wines.map((w) => w.appellation)),
    grapes: distinct([...COMMON_GRAPES, ...wines.flatMap((w) => w.grapes || [])]),
    sources: distinct(wines.map((w) => w.source)),
  };
}

function wineFields(w = {}) {
  const s = suggestionLists();
  return `<div class="stack">
    ${field("Producent / domein", textInput("producer", w.producer, 'list="dl-producers" autocapitalize="words"'))}
    ${field("Naam / cuvée", textInput("name", w.name, 'autocapitalize="words"'))}
    <div class="grid2">
      ${field("Jaartal", textInput("vintage", w.vintage, 'inputmode="numeric" maxlength="4" placeholder="leeg = NV"'))}
      ${field("Alcohol %", textInput("alcohol", w.alcohol != null ? String(w.alcohol).replace(".", ",") : "", 'inputmode="decimal" placeholder="bv. 13,5"'))}
    </div>
    <div class="field"><span class="label">Type</span>${chipRadios("wine_type", TYPES.map((t) => [t, `<span class="typedot t-${t}"></span>${t}`]), w.wine_type)}</div>
    <div class="grid2">
      ${field("Land", textInput("country", w.country, 'list="dl-countries" autocapitalize="words"'))}
      ${field("Regio", textInput("region", w.region, 'list="dl-regions" autocapitalize="words"'))}
    </div>
    <div class="grid2">
      ${field("Appellation", textInput("appellation", w.appellation, 'list="dl-appellations" autocapitalize="words"'))}
      ${field("Classificatie", textInput("classification", w.classification, 'placeholder="bv. Grand Cru"'))}
    </div>
    <div class="field"><span class="label">Druif / druiven</span>${tagField("grapes", w.grapes || [], { suggestions: s.grapes, placeholder: "Typ een druif…" })}</div>
    <div class="grid3">
      ${field("Fles", `<select name="bottle_ml">${[["", "—"], [187, "18,7 cl"], [375, "37,5 cl"], [500, "50 cl"], [750, "75 cl"], [1500, "1,5 l (magnum)"], [3000, "3 l"]]
        .map(([v, l]) => `<option value="${v}" ${String(w.bottle_ml ?? "") === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`)}
      ${field("Drinken vanaf", textInput("drink_from", w.drink_from, 'inputmode="numeric" maxlength="4"'))}
      ${field("Drinken tot", textInput("drink_until", w.drink_until, 'inputmode="numeric" maxlength="4"'))}
    </div>
    ${field("Achtergrond", `<textarea name="description" rows="3">${esc(w.description ?? "")}</textarea>`)}
    ${datalist("dl-producers", s.producers)}${datalist("dl-countries", s.countries)}${datalist("dl-regions", s.regions)}${datalist("dl-appellations", s.appellations)}
  </div>`;
}

function acquisitionFields(w = {}) {
  const s = suggestionLists();
  const acq = w.acquisition || "gekocht";
  return `<div class="stack">
    <div class="field"><span class="label">Hoe kom je aan deze wijn?</span>${chipRadios("acquisition", Object.entries(ACQ), acq, { allowNone: false })}</div>
    ${field(`<span id="sourcelabel">${SOURCE_LABEL[acq]}</span>`, textInput("source", w.source, 'list="dl-sources" autocapitalize="sentences"'))}
    <div class="grid2">
      ${field("Prijs (€)", textInput("price", w.price != null ? String(w.price).replace(".", ",") : "", 'inputmode="decimal" placeholder="bv. 14,95"'))}
      <div class="field"><span class="label">Per</span>${chipRadios("price_unit", [["fles", "fles"], ["glas", "glas"]], w.price_unit || "fles", { allowNone: false })}</div>
    </div>
    <div class="grid2">
      ${field("Datum", `<input type="date" name="acquired_on" value="${esc(w.acquired_on ?? "")}">`)}
      ${field("Op voorraad", textInput("stock", w.stock, 'inputmode="numeric" placeholder="aantal flessen"'))}
    </div>
    ${datalist("dl-sources", s.sources)}
  </div>`;
}
function bindAcquisition(root) {
  $$('input[name="acquisition"]', root).forEach((r) =>
    r.addEventListener("change", () => { if (r.checked) $("#sourcelabel", root).textContent = SOURCE_LABEL[r.value]; }),
  );
}

const colorHex = (name) => {
  const k = norm(name);
  for (const g of [...WINE_COLORS, ...WSET_COLORS]) for (const [c, hex] of g.colors) if (norm(c) === k) return hex;
  return null;
};

/**
 * privacy: "wine" = eigen fles zonder notities van anderen (privé geldt voor fles én notitie),
 *          "note" = alleen deze notitie.
 */
function privacyField(n, privacy) {
  const label = privacy === "wine" ? "🔒 Alleen voor mij: deze fles en notitie zijn niet zichtbaar voor anderen" : "🔒 Alleen voor mij: deze notitie is niet zichtbaar voor anderen";
  return `<div class="privacy-box">
    <label class="check"><input type="checkbox" name="is_private" ${n.is_private ? "checked" : ""}> <span>${label}</span></label>
    <p class="small muted" style="margin:6px 0 0">Standaard is je proefnotitie zichtbaar voor alle gebruikers. Mede-proevers zien een privé-notitie ook. Privé-notities staan nooit op een openbare deelpagina.</p>
  </div>`;
}

/**
 * "Geproefd door": de maker plus mede-proevers (app-gebruikers) en gasten zonder account.
 * tasters = { author, editable, blocked: [ids die al een eigen notitie bij deze fles hebben] }
 */
function tastersField(n, tasters) {
  const author = tasters.author;
  const others = (tasters.candidates || []).filter((u) => u.id !== author);
  const chosen = n.co_tasters || [];
  if (!tasters.editable) {
    return `<div class="tasters-box"><div class="label">Geproefd door</div>
      <p style="margin:4px 0 0">${esc(namesText(n))}</p>
      <p class="small muted" style="margin:6px 0 0">Dit is een gezamenlijke notitie die ${esc(userName(author))} heeft aangemaakt. Je kunt de inhoud mee bewerken; alleen ${esc(userName(author))} past aan wie er bij horen en of de notitie privé is.</p></div>`;
  }
  return `<div class="tasters-box">
    <div class="label">Geproefd door</div>
    <div class="chips" style="margin-top:6px">
      <span class="chip-btn" aria-pressed="true" aria-disabled="true">${avatar(author)} ${esc(author === state.user.id ? "Jij" : userName(author))}</span>
      ${others.map((u) => {
        const blocked = tasters.blocked.includes(u.id) && !chosen.includes(u.id);
        return `<button type="button" class="chip-btn taster-chip" data-u="${u.id}" aria-pressed="${chosen.includes(u.id)}" ${blocked ? 'disabled title="Heeft al een eigen notitie bij deze fles"' : ""}>${avatar(u.id)} ${esc(u.name)}${blocked ? " <i>(eigen notitie)</i>" : ""}</button>`;
      }).join("")}
    </div>
    <input type="hidden" name="co_tasters" data-json="1" value="${esc(JSON.stringify(chosen.filter((c) => others.some((o) => o.id === c))))}">
    <p class="small muted" style="margin:6px 0 10px">${others.length
      ? "Samen geproefd? Tik de anderen aan: dan is dit één notitie voor jullie allemaal en hoeft niet iedereen een eigen notitie in te vullen."
      : "Mede-proevers kies je uit de leden van een groep. In je privé-omgeving kun je wel namen van anderen toevoegen."}</p>
    <div class="field"><span class="label">Andere personen <i class="muted">(zonder account)</i></span>${tagField("guests", n.guests || [], { placeholder: "Naam en Enter…" })}</div>
  </div>`;
}

function bindTasters(root) {
  $$(".taster-chip", root).forEach((b) => b.addEventListener("click", () => {
    const hidden = root.querySelector('input[name="co_tasters"]');
    let list = JSON.parse(hidden.value || "[]");
    list = list.includes(b.dataset.u) ? list.filter((x) => x !== b.dataset.u) : [...list, b.dataset.u];
    hidden.value = JSON.stringify(list);
    b.setAttribute("aria-pressed", String(list.includes(b.dataset.u)));
  }));
}

/** Methode van een notitie; notities van vóór de keuze zijn SDEN. */
const methodOf = (n) => (n?.method === "wset" ? "wset" : "sden");

/** Eerste stap van elke nieuwe proefnotitie: volgens welke methode? */
function methodChoice() {
  const option = (method, icon, text) => `<button type="button" class="card choice" data-method="${method}"><span class="choice-icon">${icon}</span><span><b>${METHOD_LABEL[method]}</b><br><span class="small muted">${text}</span></span></button>`;
  return `<h2>Welke methode gebruik je?</h2>
    <div class="stack" style="margin-top:8px">
      ${option("sden", icons.list, "Het vertrouwde proefformulier: kleur, geur, smaak en oordeel, met het aromawiel.")}
      ${option("wset", icons.bottle, "Niveau 3: uiterlijk, geur, smaak en conclusie, met een schaal van vijf stappen, primaire, secundaire en tertiaire aroma's en drinkrijpheid.")}
    </div>
    <p class="small muted">WSET is een merk van de Wine & Spirit Education Trust. Deze app is niet aan WSET verbonden.</p>`;
}

/** Wat al is ingevuld meenemen naar de gekozen methode; keuzes die daar niet bestaan vervallen. */
function withMethod(note, method) {
  const out = { ...note, method };
  // Terug naar SDEN: de drie WSET-lijsten vormen samen de aroma's.
  if (method === "sden") for (const part of ["nose", "palate"]) {
    const all = ["primary", "secondary", "tertiary"].flatMap((k) => note[`${part}_${k}`] || []);
    out[`${part}_aromas`] = [...new Set([...(note[`${part}_aromas`] || []), ...all])];
  }
  for (const f of TASTING[method].flatMap((sec) => sec.fields)) if (f.options && !f.options.includes(out[f.key])) out[f.key] = null;
  return out;
}

/** Proefnotitie volgens SDEN of WSET, plus persoonlijke velden. */
function noteFields(n = {}, wineType = "", privacy = "note", tasters = null, isNew = false) {
  const method = methodOf(n);
  const sectionHtml = (sec) => `
    <section class="tsec" id="sec-${sec.key}">
      <h3 class="tsec-head">${sec.label}</h3>
      ${sec.fields.map((f) => {
        const label = `<span class="label">${f.label}${f.sub ? ` <i class="muted">(${f.sub})</i>` : ""}</span>`;
        if (f.kind === "aromas") return `<div class="field">${label}${aromaField(f.key, n[f.key] || [])}</div>`;
        if (f.kind === "color") return `<div class="field">${label}${colorField(f.key, n[f.key], wineType, method)}</div>`;
        const opts = f.options.map((o) => [o, f.hint?.[o] ? `${o} <i>(${f.hint[o]})</i>` : o]);
        return `<div class="field">${label}${chipRadios(f.key, opts, n[f.key])}</div>`;
      }).join("")}
      ${sec.key === "oordeel" ? `<div class="field"><span class="label">Persoonlijke score</span>${starInput("rating", n.rating)}<span class="hint">Tik op de linkerhelft van een ster voor een halve ster.</span></div>` : ""}
      ${field(`Toelichting ${sec.label.toLowerCase()} <i class="muted">(vrije tekst)</i>`, `<textarea name="${sec.note}" rows="2">${esc(n[sec.note] ?? "")}</textarea>`)}
    </section>`;
  return `<div class="stack">
    <input type="hidden" name="method" value="${method}">
    <div class="method-row"><span>Methode: <b>${METHOD_LABEL[method]}</b></span>${isNew ? '<button type="button" class="linkbtn small" data-switch-method>Andere methode</button>' : ""}</div>
    <nav class="tnav" aria-label="Onderdelen">${TASTING[method].map((s2) => `<button type="button" data-jump="sec-${s2.key}">${s2.label}</button>`).join("")}</nav>
    ${tasters ? tastersField(n, tasters) : ""}
    ${privacy === "none" || (tasters && !tasters.editable) ? "" : privacyField(n, privacy)}
    ${field("Geproefd op", `<input type="date" name="tasted_on" value="${esc(n.tasted_on ?? today())}">`)}
    ${TASTING[method].map(sectionHtml).join("")}
    <section class="tsec">
      <h3 class="tsec-head">Overig</h3>
      ${field("Past bij (eten)", textInput("food_pairing", n.food_pairing, 'placeholder="bv. lamsrack, oude kaas"'))}
      ${field("Gelegenheid / met wie", textInput("occasion", n.occasion, 'placeholder="bv. verjaardag Dorien"'))}
      ${field("Algemene indruk <i class=\"muted\">(vrije tekst)</i>", `<textarea name="text" rows="4" placeholder="Je proefnotitie in eigen woorden">${esc(n.text ?? "")}</textarea>`)}
      <div class="field"><span class="label">Zou je deze wijn nog eens kopen?</span>${chipRadios("buy_again", [["1", "Ja"], ["0", "Nee"]], n.buy_again == null ? "" : String(n.buy_again))}</div>
    </section>
  </div>`;
}

function aromaField(name, values) {
  return `<div class="aromafield" data-name="${name}">
    <input type="hidden" name="${name}" data-json="1" value="${esc(JSON.stringify(values))}">
    <div class="tags aroma-tags"></div>
    <div class="btn-row" style="margin-top:8px">
      <button type="button" class="btn" data-open-aromas>${name.endsWith("_aromas") ? "🎡 Aromawiel" : "Kies aroma's"}</button>
      ${name.startsWith("palate_") ? '<button type="button" class="btn" data-copy-nose>Zelfde als geur</button>' : ""}
    </div>
  </div>`;
}

function colorField(name, value, wineType, method) {
  return `<div class="colorfield" data-type="${esc(wineType || "")}" data-method="${method}">
    <div class="colorrow"><span class="swatch" aria-hidden="true"></span>
      <input type="text" name="${name}" value="${esc(value ?? "")}" placeholder="bv. robijnrood" autocapitalize="off">
      <button type="button" class="btn" data-open-colors>Kleurenkaart</button></div>
  </div>`;
}

function initTastingWidgets(root) {
  $$("[data-jump]", root).forEach((b) => b.addEventListener("click", () => document.getElementById(b.dataset.jump)?.scrollIntoView({ behavior: "smooth", block: "start" })));
  $$(".aromafield", root).forEach((af) => {
    const hidden = $('input[type="hidden"]', af);
    const get = () => JSON.parse(hidden.value || "[]");
    const draw = () => {
      const vals = get();
      $(".aroma-tags", af).innerHTML = vals.length
        ? vals.map((v, i) => `<span class="tag aroma-tag" style="--c:${aromaColor(v)}">${esc(v)}<button type="button" data-i="${i}" aria-label="Verwijder ${esc(v)}">×</button></span>`).join("")
        : '<span class="muted small">Nog geen aroma\'s gekozen</span>';
      $$(".aroma-tags button", af).forEach((b) => b.addEventListener("click", () => {
        const v = get();
        v.splice(Number(b.dataset.i), 1);
        hidden.value = JSON.stringify(v);
        draw();
      }));
    };
    $("[data-open-aromas]", af).addEventListener("click", () =>
      openAromaPicker(get(), aromaTitle(af.dataset.name), WSET_AROMA_GROUPS[af.dataset.name.split("_")[1]] || AROMA_GROUPS, (list) => { hidden.value = JSON.stringify(list); draw(); }));
    $("[data-copy-nose]", af)?.addEventListener("click", () => {
      const nose = root.querySelector(`input[name="${af.dataset.name.replace("palate_", "nose_")}"]`);
      const list = JSON.parse(nose?.value || "[]");
      if (!list.length) return toast("Bij geur zijn nog geen aroma's gekozen");
      hidden.value = JSON.stringify([...new Set([...get(), ...list])]);
      draw();
    });
    draw();
  });
  $$(".colorfield", root).forEach((cf) => {
    const input = $("input", cf);
    const sw = $(".swatch", cf);
    const draw = () => {
      const hex = colorHex(input.value);
      sw.style.background = hex || "transparent";
      sw.classList.toggle("empty", !hex);
    };
    input.addEventListener("input", draw);
    $("[data-open-colors]", cf).addEventListener("click", () => openColorPicker(cf.dataset.method === "wset" ? WSET_COLORS : WINE_COLORS, cf.dataset.type, input.value, (name) => { input.value = name; draw(); }));
    draw();
  });
}

const aromaColor = (name) => {
  const k = norm(name);
  for (const g of [...AROMA_GROUPS, ...Object.values(WSET_AROMA_GROUPS).flat()]) for (const [, list] of g.subs) if (list.some((a) => norm(a) === k)) return g.color;
  return "#888";
};

const aromaTitle = (name) => {
  const kind = { primary: "Primaire", secondary: "Secundaire", tertiary: "Tertiaire" }[name.split("_")[1]];
  if (kind) return `${kind} ${name.startsWith("palate_") ? "smaken" : "aroma's"}`;
  return name.startsWith("palate_") ? "Aroma's bij smaak" : "Aroma's bij geur";
};

let pickerEl = null;
function closePicker() {
  pickerEl?.remove();
  pickerEl = null;
  document.body.style.overflow = "";
}

/** Aroma's kiezen (SDEN: aromawiel, WSET: per herkomst) als scherm-popup: categorie → subgroep → aroma's aantikken, plus zoeken en eigen aroma's. */
function openAromaPicker(selected, title, groups, onDone) {
  let sel = [...selected];
  let active = 0;
  let q = "";
  closePicker();
  pickerEl = document.createElement("div");
  pickerEl.className = "picker";
  pickerEl.innerHTML = `<div class="sheet-backdrop"></div>
  <div class="picker-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="picker-head"><button type="button" class="icon-btn" data-cancel aria-label="Annuleren">${icons.close}</button>
      <h2>${esc(title)}</h2><button type="button" class="btn primary" data-done>Klaar</button></div>
    <div class="picker-selected"></div>
    <label class="search" style="margin:8px 0">${icons.search}<input type="search" placeholder="Zoek een aroma…" data-q autocomplete="off"></label>
    <div class="wheel-cats" role="tablist">${groups.map((g, i) => `<button type="button" role="tab" data-cat="${i}" style="--c:${g.color}">${g.name}</button>`).join("")}</div>
    <div class="picker-body"></div>
    <form class="picker-custom" data-custom><input type="text" placeholder="Eigen aroma toevoegen…" autocapitalize="off"><button class="btn" type="submit">Toevoegen</button></form>
  </div>`;
  document.body.appendChild(pickerEl);
  document.body.style.overflow = "hidden";
  const has = (a) => sel.some((x) => norm(x) === norm(a));
  const toggle = (a) => { sel = has(a) ? sel.filter((x) => norm(x) !== norm(a)) : [...sel, a]; draw(); };
  const chip = (a, color) => `<button type="button" class="aroma-chip" data-a="${esc(a)}" style="--c:${color}" aria-pressed="${has(a)}">${esc(a)}</button>`;
  const draw = () => {
    $(".picker-selected", pickerEl).innerHTML = sel.length
      ? sel.map((a) => `<span class="tag aroma-tag" style="--c:${aromaColor(a)}">${esc(a)}<button type="button" data-rm="${esc(a)}" aria-label="Verwijder ${esc(a)}">×</button></span>`).join("")
      : '<span class="muted small">Tik op aroma\'s om ze te kiezen.</span>';
    $$(".wheel-cats button", pickerEl).forEach((b) => b.setAttribute("aria-selected", String(!q && Number(b.dataset.cat) === active)));
    const body = $(".picker-body", pickerEl);
    if (q) {
      const hits = aromasIn(groups).filter((a) => norm(a).includes(norm(q)));
      body.innerHTML = hits.length ? `<div class="aroma-grid">${hits.map((a) => chip(a, aromaColor(a))).join("")}</div>`
        : `<p class="muted small">Niets gevonden. Voeg "${esc(q)}" hieronder toe als eigen aroma.</p>`;
    } else {
      const g = groups[active];
      body.innerHTML = g.subs.map(([sub, list]) => `<div class="aroma-sub"><div class="aroma-subhead" style="--c:${g.color}">${esc(sub)}</div>
        <div class="aroma-grid">${list.map((a) => chip(a, g.color)).join("")}</div></div>`).join("");
    }
    $$("[data-a]", body).forEach((b) => b.addEventListener("click", () => toggle(b.dataset.a)));
    $$("[data-rm]", pickerEl).forEach((b) => b.addEventListener("click", () => toggle(b.dataset.rm)));
  };
  $$(".wheel-cats button", pickerEl).forEach((b) => b.addEventListener("click", () => {
    active = Number(b.dataset.cat);
    q = "";
    $("[data-q]", pickerEl).value = "";
    draw();
    $(".picker-body", pickerEl).scrollTop = 0;
  }));
  $("[data-q]", pickerEl).addEventListener("input", (e) => { q = e.target.value.trim(); draw(); });
  $("[data-custom]", pickerEl).addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("input", e.target);
    const v = input.value.trim().slice(0, 60);
    if (v && !has(v)) sel.push(v);
    input.value = "";
    draw();
  });
  $("[data-done]", pickerEl).addEventListener("click", () => { onDone(sel); closePicker(); });
  $("[data-cancel]", pickerEl).addEventListener("click", closePicker);
  $(".sheet-backdrop", pickerEl).addEventListener("click", closePicker);
  draw();
}

/** Kleurenkaart: tinten per wijntype; de groep die bij het type van de wijn past staat bovenaan. */
function openColorPicker(colors, wineType, current, onPick) {
  const groups = [...colors].sort((a, b) => (b.types.includes(wineType) ? 1 : 0) - (a.types.includes(wineType) ? 1 : 0));
  closePicker();
  pickerEl = document.createElement("div");
  pickerEl.className = "picker";
  pickerEl.innerHTML = `<div class="sheet-backdrop"></div>
  <div class="picker-sheet" role="dialog" aria-modal="true" aria-label="Kleurenkaart">
    <div class="picker-head"><button type="button" class="icon-btn" data-cancel aria-label="Sluiten">${icons.close}</button><h2>Kleurenkaart</h2><span></span></div>
    <p class="small muted" style="margin:4px 0 10px">Kies de tint die het best past. De kleuren zijn een benadering. Je kunt de naam daarna nog aanpassen.</p>
    <div class="picker-body">${groups.map((g) => `<div class="aroma-sub"><div class="aroma-subhead">${g.group}</div>
      <div class="swatches">${g.colors.map(([name, hex]) => `<button type="button" class="swatch-btn" data-c="${esc(name)}" aria-pressed="${norm(name) === norm(current)}">
        <span class="swatch big" style="background:${hex}"></span><span>${esc(name)}</span></button>`).join("")}</div></div>`).join("")}</div>
  </div>`;
  document.body.appendChild(pickerEl);
  document.body.style.overflow = "hidden";
  $$("[data-c]", pickerEl).forEach((b) => b.addEventListener("click", () => { onPick(b.dataset.c); closePicker(); }));
  $("[data-cancel]", pickerEl).addEventListener("click", closePicker);
  $(".sheet-backdrop", pickerEl).addEventListener("click", closePicker);
}

// ---------- detail ----------
function factsHtml(w) {
  const rows = [
    ["Type", w.wine_type ? `<span class="typedot t-${esc(w.wine_type)}"></span>${esc(w.wine_type)}` : ""],
    ["Jaartal", esc(w.vintage ?? "")],
    ["Land", esc(w.country ?? "")],
    ["Regio", esc(w.region ?? "")],
    ["Appellation", esc(w.appellation ?? "")],
    ["Classificatie", esc(w.classification ?? "")],
    ["Druiven", esc((w.grapes || []).join(", "))],
    ["Alcohol", w.alcohol != null ? `${fmtRating(w.alcohol)}%` : ""],
    ["Fles", w.bottle_ml ? `${String(w.bottle_ml / 10).replace(".", ",")} cl` : ""],
    ["Drinkvenster", w.drink_from || w.drink_until ? `${w.drink_from ?? "…"} – ${w.drink_until ?? "…"}` : ""],
  ].filter(([, v]) => v);
  return rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : '<p class="muted">Geen gegevens.</p>';
}
function acquisitionHtml(w) {
  const rows = [["Toegevoegd door", `${esc(userName(w.created_by))}, ${esc(fmtDate(w.created_at))}`]];
  if (w.acquisition) rows.push([esc(ACQ[w.acquisition] || w.acquisition), esc(w.source || "—")]);
  if (w.price != null) rows.push(["Prijs", `${fmtPrice(w.price)} per ${esc(w.price_unit || "fles")}`]);
  if (w.acquired_on) rows.push(["Datum", esc(fmtDate(w.acquired_on))]);
  if (w.stock != null) rows.push(["Op voorraad", `${w.stock} ${w.stock === 1 ? "fles" : "flessen"}`]);
  return `<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
}
function noteHtml(n) {
  const method = methodOf(n);
  const sections = TASTING[method].map((sec) => {
    const rows = [];
    for (const f of sec.fields) {
      const v = n[f.key];
      if (f.kind === "aromas") {
        if (v?.length) rows.push(`<div class="trow"><span class="muted">${f.label}${f.key === "palate_aromas" ? " (smaak)" : ""}</span><span class="tags" style="margin:0">${v.map((a) => `<span class="tag aroma-tag" style="--c:${aromaColor(a)}">${esc(a)}</span>`).join("")}</span></div>`);
      } else if (v) {
        const hex = f.kind === "color" ? colorHex(v) : null;
        rows.push(`<div class="trow"><span class="muted">${f.label}</span><span>${hex ? `<span class="swatch" style="background:${hex}"></span> ` : ""}${esc(v)}</span></div>`);
      }
    }
    if (n[sec.note]) rows.push(`<p class="tnote">${esc(n[sec.note])}</p>`);
    return rows.length ? `<div class="tblock"><div class="tblock-head">${sec.label}</div>${rows.join("")}</div>` : "";
  }).join("");
  const extra = [["Past bij", n.food_pairing], ["Gelegenheid", n.occasion]].filter(([, v]) => v);
  return `<div class="card note">
    <div class="note-head"><span class="avatars">${noteMembers(n).map((u) => avatar(u)).join("")}</span><div class="who"><b>${esc(namesText(n))}</b>${noteMembers(n).length + (n.guests?.length || 0) > 1 ? ' <span class="lock-badge">👥 samen</span>' : ""}${n.is_private === 1 ? ' <span class="lock-badge">🔒 privé</span>' : ""}<div class="small muted">${n.tasted_on ? `Geproefd ${esc(fmtDate(n.tasted_on))} · ` : ""}${METHOD_LABEL[method]}</div></div>${starsHtml(n.rating)}</div>
    ${sections}
    ${extra.map(([k, v]) => `<p><b>${k}:</b> ${esc(v)}</p>`).join("")}
    ${n.text ? `<p>${esc(n.text)}</p>` : ""}
    ${n.buy_again != null ? `<p class="small" style="color:${n.buy_again ? "var(--ok)" : "var(--muted)"}">${n.buy_again ? "✓ Zou ik nog eens kopen" : "✗ Zou ik niet nog eens kopen"}</p>` : ""}
  </div>`;
}

async function getWineCached(id) {
  const cached = state.wines?.find((w) => w.id === id);
  if (cached) return cached;
  const w = await api(`/api/wines/${encodeURIComponent(id)}`);
  upsertLocal(w);
  return w;
}

async function renderDetail(id) {
  render(shell({ title: "Wijn", back: "#/", body: '<div class="loading"><div class="spinner dark"></div></div>' }));
  let w;
  try {
    w = await getWineCached(id);
  } catch (e) {
    render(shell({ title: "Wijn", back: "#/", body: `<div class="empty">${esc(e.message)}</div>` }));
    return;
  }
  drawDetail(w);
  // ververs op de achtergrond (notities van anderen)
  api(`/api/wines/${encodeURIComponent(id)}`)
    .then((fresh) => {
      upsertLocal(fresh);
      if (location.hash === `#/wijn/${id}` && JSON.stringify(fresh) !== JSON.stringify(w)) drawDetail(fresh);
    })
    .catch(() => {});
}

function drawDetail(w) {
  const me = state.user.id;
  const mine = myNote(w, me);
  const isOwner = w.created_by === me;
  const avg = avgRating(w);
  const isNew = state.justAdded === w.id;
  const privateWine = w.is_private === 1;
  const sharedNotes = w.notes.filter((n) => n.is_private !== 1).length;
  const space = spaceById(w.space_id);
  const shareable = !privateWine && w.public_share === 1;
  const shareBlock = privateWine
    ? '<div class="notice">🔒 <b>Privé fles</b>: alleen jij ziet deze fles en je notitie. Delen is uitgeschakeld. Zet je notitie op gedeeld om de fles met de anderen in de groep te delen.</div>'
    : !shareable
      ? isOwner
        ? `<div class="notice"><b>Delen buiten de app?</b> Deze fles heeft nog geen openbare link.${space?.kind === "personal" ? " Zonder link ziet alleen jij deze fles." : " Met een link ziet iedereen die hem krijgt de fles en de gedeelde notities van de proevers (privé-notities niet)."}
          <button class="btn block" style="margin-top:10px" id="shareon">${icons.share} Openbare deellink aanzetten</button></div>`
        : `<div class="notice small">Deze fles heeft geen openbare deellink. Alleen ${esc(userName(w.created_by))}, die de fles heeft toegevoegd, kan die aanzetten.</div>`
      : `${shareButtons(w)}${mine?.is_private === 1 ? '<p class="small muted" style="margin:8px 0 0">🔒 Je eigen notitie is privé en staat niet op de deelpagina.</p>' : ""}
          <button class="linkbtn small" id="shareoff" style="margin-top:6px">Openbare deellink uitzetten</button>`;
  render(shell({
    title: wineTitle(w),
    back: "#/",
    wide: true,
    actions: shareable ? `<button class="icon-btn" data-act="share" aria-label="Delen">${icons.share}</button>` : "",
    body: `<div class="detail"><div class="detail-photo">
    ${w.photo_url
      ? `<div class="hero ${w.back_photo_url ? "gallery" : ""}">
          <img data-zoom src="${esc(photoSrc(w.photo_url))}" alt="Voorkant van de fles">
          ${w.back_photo_url ? `<img data-zoom src="${esc(photoSrc(w.back_photo_url))}" alt="Achteretiket">` : ""}
        </div>${w.back_photo_url ? '<div class="gallery-hint small muted">Voorkant · Achterkant — veeg opzij</div>' : ""}`
      : `<div class="hero noimg"><i class="fles t-${esc(w.wine_type || "none")}"></i></div>`}
    </div><div class="detail-body">
    ${isNew && shareable ? `<div class="notice" style="margin-top:14px"><b>Opgeslagen!</b> Deel deze wijn meteen:</div>` : ""}
    ${isNew && !shareable && !privateWine ? `<div class="notice" style="margin-top:14px"><b>Opgeslagen</b> in ${esc(spaceLabel(space))}.</div>` : ""}
    ${isNew && privateWine ? `<div class="notice" style="margin-top:14px"><b>Opgeslagen</b> als privé fles.</div>` : ""}
    <div class="wine-head">
      <h1>${esc(wineTitleFull(w))}</h1>
      <div class="sub">${esc([w.wine_type, originLine(w)].filter(Boolean).join(" · "))}</div>
      ${mySpaceList().length > 1 ? `<div class="small muted" style="margin-top:4px">In: ${esc(spaceLabel(space))}</div>` : ""}
      ${avg != null ? `<div style="margin-top:8px">${starsHtml(avg, { size: 20 })} <span class="small muted">(${w.notes.filter((n) => n.rating != null).length}×)</span></div>` : ""}
    </div>
    <div style="margin-top:14px">${shareBlock}</div>
    <a class="btn block ${mine ? "" : "primary"}" style="margin-top:14px" href="#/wijn/${esc(w.id)}/notitie">${icons.edit} ${mine ? "Mijn proefnotitie bewerken" : "Mijn proefnotitie toevoegen"}</a>
    ${w.cellar_wine_id ? '<div id="cellarbox" style="margin-top:10px"></div>' : ""}

    <div class="section-title">Proefnotities (${w.notes.length})${!privateWine && sharedNotes !== w.notes.length ? ` · ${sharedNotes} gedeeld` : ""}</div>
    ${w.notes.length ? `<div class="stack">${w.notes.map(noteHtml).join("")}</div>` : '<p class="muted">Nog geen proefnotities.</p>'}

    <div class="section-title">De wijn</div>
    <div class="card">${factsHtml(w)}
      ${w.description ? `<p class="small" style="margin:12px 0 0"><span class="ai-badge">AI</span> ${esc(w.description)}</p>` : ""}</div>

    <div class="section-title">Herkomst</div>
    <div class="card">${acquisitionHtml(w)}</div>

    ${isOwner ? `<div class="section-title">Beheer</div>
      <div class="btn-row">
        <a class="btn" href="#/wijn/${esc(w.id)}/bewerk">${icons.edit} Bewerken</a>
        <label class="btn">${icons.camera} Voorkant<input type="file" accept="image/*" id="replacephoto" hidden></label>
        <label class="btn">${icons.camera} Achterkant<input type="file" accept="image/*" id="replaceback" hidden></label>
      </div>
      ${w.back_photo_url ? '<button class="linkbtn small" id="removeback" style="margin-top:10px">Foto achterkant verwijderen</button>' : ""}
      ${mySpaceList().length > 1 ? `<div class="field" style="margin-top:12px"><span class="label">Verplaatsen naar</span>
        <div class="colorrow"><select id="movesel">${mySpaceList().map((s2) => `<option value="${esc(s2.id)}" ${s2.id === w.space_id ? "selected" : ""}>${esc(spaceLabel(s2))}</option>`).join("")}</select>
        <button class="btn" type="button" id="movebtn">Verplaats</button></div></div>` : ""}
      <button class="btn danger block" style="margin-top:10px" id="delwine">Wijn verwijderen</button>` : ""}
    </div></div>`,
  }));
  bindShare($("#app"), w);
  prefetchPhoto(w);
  const shareToggle = async (on) => {
    if (on && !confirm("Met een openbare link kan iedereen die de link heeft deze fles en de gedeelde proefnotities zien, zonder in te loggen. Privé-notities blijven privé. Link aanzetten?")) return;
    try {
      const fresh = await api(`/api/wines/${encodeURIComponent(w.id)}/share`, { method: "POST", body: { on } });
      upsertLocal(fresh);
      drawDetail(fresh);
      toast(on ? "Openbare deellink staat aan" : "Openbare deellink staat uit");
    } catch (err) { toast(err.message); }
  };
  $("#shareon")?.addEventListener("click", () => shareToggle(true));
  $("#shareoff")?.addEventListener("click", () => shareToggle(false));
  $("#movebtn")?.addEventListener("click", async () => {
    const target = $("#movesel").value;
    if (target === w.space_id) return;
    if (!confirm(`Deze fles verplaatsen naar ${spaceLabel(spaceById(target))}?`)) return;
    try {
      const fresh = await api(`/api/wines/${encodeURIComponent(w.id)}/move`, { method: "POST", body: { space_id: target } });
      upsertLocal(fresh);
      drawDetail(fresh);
      toast("Verplaatst");
    } catch (err) { toast(err.message); }
  });
  if (w.cellar_wine_id) {
    const pc = state.pendingConsume;
    if (pc?.wineId === w.id) { state.pendingConsume = null; openConsumeSheet(w, pc); }
    cellarStatus().then((st) => {
      const box = $("#cellarbox");
      if (!box || !st.linked) return;
      box.innerHTML = `<button class="btn block" type="button" id="cconsume">🗄️ Fles uit de wijnkelder naar de historie</button>
        <p class="small muted" style="margin:6px 0 0">Je proefnotitie bij deze fles komt vanzelf ook in de wijnkelder (historie en smaakprofiel), behalve als hij privé is.</p>`;
      $("#cconsume").addEventListener("click", () => openConsumeSheet(w, { cellarId: w.cellar_wine_id }));
    });
  }
  $$("[data-zoom]").forEach((img) => img.addEventListener("click", () => openLightbox(img.src)));
  $("#delwine")?.addEventListener("click", async () => {
    if (!confirm(`“${wineTitleFull(w)}” en alle proefnotities verwijderen? Dit kan niet ongedaan worden gemaakt.`)) return;
    try {
      await api(`/api/wines/${encodeURIComponent(w.id)}`, { method: "DELETE" });
      state.wines = state.wines?.filter((x) => x.id !== w.id) ?? null;
      toast("Wijn verwijderd");
      location.hash = "#/";
    } catch (e) {
      toast(e.message);
    }
  });
  const uploadPhotos = async (form, msg) => {
    try {
      toast("Foto uploaden…");
      const fresh = await api(`/api/wines/${encodeURIComponent(w.id)}/photo`, { method: "POST", form });
      state.photoFiles.delete(w.id);
      upsertLocal(fresh);
      drawDetail(fresh);
      toast(msg);
    } catch (err) {
      toast(err.message);
    }
  };
  $("#replacephoto")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { photo, thumb } = await processPhoto(file);
      const form = new FormData();
      form.append("photo", photo, "photo.jpg");
      form.append("thumb", thumb, "thumb.jpg");
      await uploadPhotos(form, "Voorkant vervangen");
    } catch (err) { toast(err.message); }
  });
  $("#replaceback")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { photo } = await processPhoto(file);
      const form = new FormData();
      form.append("back_photo", photo, "back.jpg");
      await uploadPhotos(form, w.back_photo_url ? "Achterkant vervangen" : "Achterkant toegevoegd");
    } catch (err) { toast(err.message); }
  });
  $("#removeback")?.addEventListener("click", async () => {
    if (!confirm("Foto van de achterkant verwijderen?")) return;
    const form = new FormData();
    form.append("remove_back", "1");
    await uploadPhotos(form, "Achterkant verwijderd");
  });
}

function openLightbox(src) {
  const el = document.createElement("div");
  el.className = "lightbox";
  el.innerHTML = `<img src="${esc(src)}" alt="Foto van de fles"><button class="icon-btn" aria-label="Sluiten">${icons.close}</button>`;
  el.addEventListener("click", () => el.remove());
  document.body.appendChild(el);
}

// ---------- toevoegen: nieuwe fles of notitie bij bestaande fles ----------
async function renderAddChoice() {
  render(shell({
    title: "Toevoegen", back: "#/", active: "add",
    body: `<div class="stack" style="margin-top:8px" id="addchoices">
      <a class="card choice" href="#/nieuw"><span class="choice-icon">${icons.camera}</span><span><b>Nieuwe fles</b><br><span class="small muted">Foto maken, de AI herkent de wijn, daarna je proefnotitie.</span></span></a>
      <a class="card choice" href="#/kies-fles"><span class="choice-icon">${icons.list}</span><span><b>Proefnotitie bij een fles uit de lijst</b><br><span class="small muted">Een fles die iemand al heeft toegevoegd; jij voegt je eigen notitie toe.</span></span></a>
    </div>`,
  }));
  const st = await cellarStatus();
  if (st.allowed && location.hash === "#/toevoegen") {
    $("#addchoices")?.insertAdjacentHTML("beforeend", `<a class="card choice" href="#/wijnkelder"><span class="choice-icon">${icons.bottle}</span><span><b>Fles uit de wijnkelder</b><br><span class="small muted">Kies een wijn uit jullie kelder; gegevens en foto komen mee. Na je notitie kun je de fles naar de historie verplaatsen.</span></span></a>`);
  }
}

async function renderPickWine() {
  const current = routeGuard();
  render(shell({
    title: "Kies een fles", back: "#/toevoegen", active: "add", wide: true,
    body: `<label class="search" style="display:block;margin-bottom:12px">${icons.search}<input id="pickq" type="search" placeholder="Zoek op naam, producent, jaartal…" autocomplete="off"></label>
      <div id="picklist"><div class="loading"><div class="spinner dark"></div></div></div>`,
  }));
  if (!state.wines) {
    try { state.wines = await api("/api/wines"); } catch (e) { toast(e.message); return; }
    if (!current()) return;
  }
  const me = state.user.id;
  const draw = () => {
    const q = norm($("#pickq")?.value || "");
    const list = state.wines.filter((w) => !q || q.split(/\s+/).every((part) => norm(searchText(w)).includes(part)));
    const el = $("#picklist");
    if (!el) return;
    el.innerHTML = list.length ? `<div class="winelist">${list.map((w) => {
      const mine = w.notes.some((n) => isMember(n, me));
      return wineCard(w).replace(`href="#/wijn/${esc(w.id)}"`, `href="#/wijn/${esc(w.id)}/notitie"`)
        .replace('<div class="info">', `<div class="info">${mine ? '<span class="pill-mine">Jouw notitie staat er al – bewerken</span>' : ""}`);
    }).join("")}</div>` : '<div class="empty">Geen fles gevonden.</div>';
  };
  $("#pickq").addEventListener("input", draw);
  draw();
}

// ---------- wijn toevoegen ----------
function findDuplicate(wine) {
  if (!state.wines || (!wine.producer && !wine.name)) return null;
  const key = (w) => `${norm(w.producer)}|${norm(w.name)}|${w.vintage ?? ""}`;
  const k = key(wine);
  return state.wines.find((w) => key(w) === k) || null;
}

function aiToWine(ai) {
  if (!ai || ai.is_wine === false) return {};
  const pick = ["producer", "name", "vintage", "wine_type", "country", "region", "appellation", "classification", "grapes", "alcohol", "bottle_ml", "drink_from", "drink_until", "description"];
  const w = {};
  for (const k of pick) if (ai[k] != null && ai[k] !== "") w[k] = ai[k];
  return w;
}

function renderAdd() {
  if (!state.draft) state.draft = { spaceId: spaceById(state.filters.space) ? state.filters.space : personalSpaceId(), step: 1, photo: null, thumb: null, preview: null, back: null, backPreview: null, ai: null, aiError: null, recognizing: false, wine: {}, note: {} };
  const d = state.draft;
  d.keep = null;
  if (!state.wines) api("/api/wines").then((w) => { state.wines = w; }).catch(() => {});
  const steps = `<div class="steps">${[1, 2, 3].map((i) => `<i class="${i <= d.step ? "on" : ""}"></i>`).join("")}</div>`;
  const cancel = `<button class="icon-btn" id="cancel" aria-label="Annuleren">${icons.close}</button>`;
  const pickButtons = (which, primaryLabel) => `
    <label class="btn ${which === "front" ? "primary" : ""} block">${icons.camera} ${primaryLabel}<input type="file" accept="image/*" capture="environment" data-photo="${which}" hidden></label>
    <label class="btn block">${icons.image} Kies uit galerij<input type="file" accept="image/*" data-photo="${which}" hidden></label>`;

  if (d.step === 1) {
    let body;
    if (!d.photo) {
      body = `<h2>Voorkant van de fles</h2>
        <p class="muted" style="margin-top:4px">Fotografeer het etiket recht van voren. Daarna kun je ook het achteretiket toevoegen.</p>
        <div class="photo-pick">${pickButtons("front", "Foto maken")}
          <button class="linkbtn" id="nophoto" style="margin-top:6px">Zonder foto verder (handmatig invullen)</button></div>`;
    } else {
      const slot = (src, label, which) => `<div class="slot">
          <div class="photo-preview"><img src="${esc(src)}" alt="${label}">${d.recognizing ? '<div class="scanning"><div class="spinner"></div></div>' : ""}</div>
          <div class="slot-foot"><span class="small"><b>${label}</b></span>
          ${d.recognizing ? "" : `<label class="linkbtn small">Vervang<input type="file" accept="image/*" data-photo="${which}" hidden></label>
            ${which === "back" ? '<button type="button" class="linkbtn small" id="removeback" style="color:var(--danger)">Verwijder</button>' : ""}`}</div></div>`;
      body = `<h2>${d.recognizing ? "Wijn herkennen…" : "Foto's van de fles"}</h2>
        <div class="slots">
          ${slot(d.preview, "Voorkant", "front")}
          ${d.backPreview ? slot(d.backPreview, "Achterkant", "back") : d.recognizing ? "" : `<div class="slot empty">
            <p class="small muted" style="margin:0 0 8px">Achteretiket <span class="muted">(optioneel)</span> — helpt bij druiven, alcohol en producent.</p>
            <label class="btn block">${icons.camera} Foto<input type="file" accept="image/*" capture="environment" data-photo="back" hidden></label>
            <label class="btn block" style="margin-top:8px">${icons.image} Galerij<input type="file" accept="image/*" data-photo="back" hidden></label></div>`}
        </div>
        ${d.recognizing ? "" : `<button class="btn primary block" id="recognize" style="margin-top:16px">Herken wijn${d.back ? " (2 foto's)" : ""}</button>
          <button class="linkbtn" id="nophoto" style="margin-top:12px">Overslaan en zelf invullen</button>`}`;
    }
    render(shell({ title: "Wijn toevoegen", sub: true, active: "add", actions: cancel, body: `${steps}${body}` }));
    $$("[data-photo]").forEach((inp) => inp.addEventListener("change", () => onPhotoChosen(inp.files?.[0], inp.dataset.photo)));
    $("#nophoto")?.addEventListener("click", () => { d.step = 2; renderAdd(); });
    $("#recognize")?.addEventListener("click", () => recognizeDraft());
    $("#removeback")?.addEventListener("click", () => {
      if (d.backPreview) URL.revokeObjectURL(d.backPreview);
      Object.assign(d, { back: null, backPreview: null });
      renderAdd();
    });
  } else if (d.step === 2) {
    const ai = d.ai;
    const dup = findDuplicate(d.wine);
    let aiBox = "";
    if (d.aiError) aiBox = `<div class="notice warn">${esc(d.aiError)} Vul de gegevens zelf in.</div>`;
    else if (ai && ai.is_wine === false) aiBox = `<div class="notice warn">De AI ziet geen wijnetiket op deze foto. Maak een nieuwe foto of vul de gegevens zelf in.</div>`;
    else if (ai) {
      const conf = { hoog: "zeker", middel: "redelijk zeker", laag: "onzeker" }[ai.confidence] || "";
      aiBox = `<div class="notice"><span class="ai-badge">AI</span> Herkend (${conf}). Controleer en corrigeer waar nodig.${ai.grapes_on_label === false && ai.grapes?.length ? "<br><span class=\"small\">Druiven staan niet op het etiket; afgeleid uit de herkomst.</span>" : ""}${ai.remarks ? `<br><span class="small">${esc(ai.remarks)}</span>` : ""}</div>`;
    }
    render(shell({
      title: "Klopt dit?", sub: true, active: "add", actions: cancel,
      body: `${steps}
      ${d.preview ? `<div style="display:flex;gap:12px;align-items:flex-start;margin-bottom:12px"><div style="display:flex;flex-direction:column;gap:6px">${[d.preview, d.backPreview].filter(Boolean).map((src) => `<img src="${esc(src)}" alt="" style="width:72px;height:96px;object-fit:cover;border-radius:10px">`).join("")}</div><div style="flex:1">${aiBox}</div></div>` : aiBox ? `<div style="margin-bottom:12px">${aiBox}</div>` : ""}
      <div id="dupbox"></div>
      <form id="wineform">${wineFields(d.wine)}
        <div class="btn-row" style="margin-top:18px">
          <button type="button" class="btn" id="back1">Andere foto</button>
          <button type="submit" class="btn primary">Klopt, verder</button>
        </div>
      </form>`,
    }));
    const form = $("#wineform");
    initWidgets(form);
    d.keep = () => { d.wine = { ...d.wine, ...readForm(form) }; d.keep = null; };
    const showDup = () => {
      const cur = readForm(form);
      const dupNow = findDuplicate({ ...cur, vintage: cur.vintage ? Number(cur.vintage) : null });
      $("#dupbox").innerHTML = dupNow
        ? `<div class="notice warn" style="margin-bottom:12px">Deze wijn staat al in de lijst (toegevoegd door ${esc(userName(dupNow.created_by))}). <a href="#/wijn/${esc(dupNow.id)}/notitie" id="dupgo">Voeg je notitie daar toe</a> of ga door om een nieuwe fles vast te leggen.</div>`
        : "";
      $("#dupgo")?.addEventListener("click", () => { state.draft = null; });
    };
    if (dup) showDup();
    $$('input[name="producer"], input[name="name"], input[name="vintage"]', form).forEach((i) => i.addEventListener("change", showDup));
    $("#back1").addEventListener("click", () => { d.wine = readForm(form); d.step = 1; renderAdd(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const wine = readForm(form);
      if (!wine.producer && !wine.name) return toast("Vul minimaal producent of naam in");
      if (wine.vintage && !/^\d{4}$/.test(wine.vintage)) return toast("Jaartal moet 4 cijfers zijn");
      d.wine = { ...d.wine, ...wine };
      d.step = 3;
      renderAdd();
      window.scrollTo(0, 0);
    });
  } else if (!d.note.method) {
    render(shell({
      title: "Proefnotitie", sub: true, active: "add", actions: cancel,
      body: `${steps}<p class="muted" style="margin-top:0">${esc(wineTitleFull(d.wine))}</p>${methodChoice()}
        <button type="button" class="btn block" id="back2" style="margin-top:16px">Vorige</button>`,
    }));
    $$("[data-method]").forEach((b) => b.addEventListener("click", () => { d.note = withMethod(d.note, b.dataset.method); renderAdd(); window.scrollTo(0, 0); }));
    $("#back2").addEventListener("click", () => { d.step = 2; renderAdd(); });
  } else {
    render(shell({
      title: "Proefnotitie", sub: true, active: "add", actions: cancel,
      body: `${steps}<p class="muted" style="margin-top:0">${esc(wineTitleFull(d.wine))}</p>
      <form id="noteform">
        ${spacePicker(d.spaceId)}
        ${noteFields(d.note, d.wine.wine_type, spaceById(d.spaceId)?.kind === "personal" ? "none" : "wine", { author: state.user.id, editable: true, blocked: [], candidates: spaceMembers(d.spaceId) }, true)}
        <div class="section-title">Gekocht of gekregen</div>
        ${acquisitionFields(d.wine)}
        <div class="btn-row" style="margin-top:20px">
          <button type="button" class="btn" id="back2">Vorige</button>
          <button type="submit" class="btn primary" id="save">Opslaan</button>
        </div>
      </form>`,
    }));
    const form = $("#noteform");
    initWidgets(form);
    bindAcquisition(form);
    $("#spacepick")?.addEventListener("change", (e) => { split(); d.spaceId = e.target.value; renderAdd(); });
    const split = () => {
      const all = readForm(form);
      const acqKeys = ["acquisition", "source", "price", "price_unit", "acquired_on", "stock"];
      const note = {};
      for (const [k, v] of Object.entries(all)) if (acqKeys.includes(k)) d.wine[k] = v; else if (k !== "space") note[k] = v;
      d.note = note;
    };
    d.keep = () => { split(); d.keep = null; };
    $("[data-switch-method]", form).addEventListener("click", () => { const before = d.note; split(); d.note = { ...before, ...d.note, method: null }; renderAdd(); window.scrollTo(0, 0); });
    $("#back2").addEventListener("click", () => { split(); d.step = 2; renderAdd(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      split();
      const btn = $("#save");
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner" style="width:18px;height:18px;border-width:2px"></span> Opslaan…';
      try {
        const fd = new FormData();
        fd.append("data", JSON.stringify({ wine: d.wine, note: d.note, ai: d.ai, space_id: d.spaceId }));
        if (d.photo) fd.append("photo", d.photo, "photo.jpg");
        if (d.thumb) fd.append("thumb", d.thumb, "thumb.jpg");
        if (d.photo && d.back) fd.append("back_photo", d.back, "back.jpg");
        const wine = await api("/api/wines", { method: "POST", form: fd });
        if (d.photo) {
          const files = [new File([d.photo], photoFileName(wine), { type: "image/jpeg" })];
          if (d.back) files.push(new File([d.back], photoFileName(wine).replace(/\.jpg$/, "-achterkant.jpg"), { type: "image/jpeg" }));
          state.photoFiles.set(wine.id, files);
        }
        upsertLocal(wine);
        if (d.preview) URL.revokeObjectURL(d.preview);
        if (d.backPreview) URL.revokeObjectURL(d.backPreview);
        state.draft = null;
        state.justAdded = wine.id;
        location.hash = `#/wijn/${wine.id}`;
      } catch (err) {
        toast(err.message);
        btn.disabled = false;
        btn.textContent = "Opslaan";
      }
    });
  }
  $("#cancel")?.addEventListener("click", () => {
    if (d.step > 1 && !confirm("Toevoegen annuleren? Ingevulde gegevens gaan verloren.")) return;
    if (d.preview) URL.revokeObjectURL(d.preview);
    if (d.backPreview) URL.revokeObjectURL(d.backPreview);
    state.draft = null;
    history.length > 1 ? history.back() : (location.hash = "#/");
  });
}

async function onPhotoChosen(file, which = "front") {
  const d = state.draft;
  if (!file || !d) return;
  try {
    const { photo, thumb } = await processPhoto(file);
    if (which === "back") {
      if (d.backPreview) URL.revokeObjectURL(d.backPreview);
      Object.assign(d, { back: photo, backPreview: URL.createObjectURL(photo) });
    } else {
      if (d.preview) URL.revokeObjectURL(d.preview);
      Object.assign(d, { photo, thumb, preview: URL.createObjectURL(photo) });
    }
    Object.assign(d, { ai: null, aiError: null });
    renderAdd();
  } catch (e) {
    toast(e.message);
  }
}

async function recognizeDraft() {
  const d = state.draft;
  if (!d?.photo) return;
  d.recognizing = true;
  renderAdd();
  try {
    const images = DEMO ? [] : [{ data: await blobToBase64(d.photo), media_type: "image/jpeg" }];
    if (d.back && !DEMO) images.push({ data: await blobToBase64(d.back), media_type: "image/jpeg" });
    const ai = await api("/api/recognize", { method: "POST", body: { images } });
    d.ai = ai;
    d.wine = { ...aiToWine(ai) };
  } catch (e) {
    d.aiError = `Herkennen lukte niet: ${e.message}.`;
  }
  d.recognizing = false;
  if (state.draft !== d) return;
  d.step = 2;
  if (location.hash === "#/nieuw") renderAdd();
}

// ---------- bewerken ----------
async function renderEditWine(id) {
  let w;
  try { w = await getWineCached(id); } catch (e) { return toast(e.message); }
  if (w.created_by !== state.user.id) { toast("Alleen degene die de wijn toevoegde kan hem bewerken"); location.hash = `#/wijn/${id}`; return; }
  render(shell({
    title: "Wijn bewerken", back: `#/wijn/${id}`, nav: false,
    body: `<form id="ef">${wineFields(w)}<div class="section-title">Gekocht of gekregen</div>${acquisitionFields(w)}
      <button class="btn primary block" style="margin-top:20px" type="submit">Opslaan</button></form>`,
  }));
  const form = $("#ef");
  initWidgets(form);
  bindAcquisition(form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = readForm(form);
    if (!data.producer && !data.name) return toast("Vul minimaal producent of naam in");
    if (data.vintage && !/^\d{4}$/.test(data.vintage)) return toast("Jaartal moet 4 cijfers zijn");
    try {
      const fresh = await api(`/api/wines/${encodeURIComponent(id)}`, { method: "PUT", body: data });
      upsertLocal(fresh);
      toast("Opgeslagen");
      location.hash = `#/wijn/${id}`;
    } catch (err) { toast(err.message); }
  });
}

/** Notitie bewerken, of een nieuwe maken; `draft` = wat al is ingevuld voor een nieuwe notitie (zonder methode: eerst kiezen). */
async function renderEditNote(id, draft = {}) {
  let w;
  try { w = await getWineCached(id); } catch (e) { return toast(e.message); }
  const me = state.user.id;
  const mine = myNote(w, me);
  if (!mine && !draft.method) {
    render(shell({ title: "Proefnotitie", back: `#/wijn/${id}`, nav: false, body: `<p class="muted" style="margin-top:0">${esc(wineTitleFull(w))}</p>${methodChoice()}` }));
    $$("[data-method]").forEach((b) => b.addEventListener("click", () => { renderEditNote(id, withMethod(draft, b.dataset.method)); window.scrollTo(0, 0); }));
    return;
  }
  const author = mine?.user_id ?? me;
  const iAmAuthor = author === me;
  const blocked = w.notes.filter((x) => x !== mine).flatMap(noteMembers);
  const privacy = spaceById(w.space_id)?.kind === "personal" ? "none" : w.created_by === author && w.notes.every((x) => x.user_id === author) ? "wine" : "note";
  const delLabel = !mine ? "" : iAmAuthor ? ((mine.co_tasters?.length || mine.guests?.length) ? "Notitie verwijderen (voor iedereen)" : "Mijn notitie verwijderen") : "Mij uit deze notitie halen";
  render(shell({
    title: mine ? "Notitie bewerken" : "Proefnotitie", back: `#/wijn/${id}`, nav: false,
    body: `<p class="muted" style="margin-top:0">${esc(wineTitleFull(w))}</p>
    <form id="nf"><div id="note-conflict" class="notice warn" role="alert" hidden></div>${noteFields(mine || draft, w.wine_type, privacy, { author, editable: iAmAuthor, blocked, candidates: spaceMembers(w.space_id) }, !mine)}
      <button class="btn primary block" style="margin-top:20px" type="submit">Opslaan</button>
      ${mine ? `<button class="btn danger block" style="margin-top:10px" type="button" id="delnote">${delLabel}</button>` : ""}
    </form>`,
  }));
  const form = $("#nf");
  initWidgets(form);
  const version = mine ? `${mine.id}:${mine.updated_at}` : null;
  async function handleConflict(err) {
    if (err.code !== "note_conflict") return toast(err.message);
    const box = $("#note-conflict", form);
    box.hidden = false;
    box.textContent = "Niet opgeslagen. Je invoer blijft hieronder staan. Kopieer wat je wilt behouden voordat je de laatste versie opent.";
    box.scrollIntoView({ block: "center" });
    try {
      const fresh = await api(`/api/wines/${encodeURIComponent(id)}`);
      const latest = myNote(fresh, me);
      box.insertAdjacentHTML("beforeend", latest
        ? `<details><summary>Opgeslagen versie vergelijken</summary>${noteHtml(latest)}</details>`
        : "<p>Je hebt geen notitie meer bij deze wijn.</p>");
      const reload = document.createElement("button");
      reload.type = "button";
      reload.className = "btn block";
      reload.textContent = "Laatste versie openen";
      reload.onclick = () => {
        if (!confirm("Je eigen, niet-opgeslagen invoer laten vervallen?")) return;
        upsertLocal(fresh);
        renderEditNote(id);
      };
      box.append(reload);
    } catch (e) { toast(e.message); }
  }
  $("[data-switch-method]", form)?.addEventListener("click", () => { renderEditNote(id, { ...draft, ...readForm(form), method: null }); window.scrollTo(0, 0); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const data = readForm(form);
      const fresh = await api(`/api/wines/${encodeURIComponent(id)}/note`, { method: "PUT", body: { ...data, version } });
      upsertLocal(fresh);
      toast("Notitie opgeslagen");
      if (state.cellarFlow?.wineId === id) {
        if (state.cellarFlow.bottles > 0) state.pendingConsume = { wineId: id, cellarId: state.cellarFlow.cellarId, date: data.tasted_on || today() };
        state.cellarFlow = null;
      }
      location.hash = `#/wijn/${id}`;
    } catch (err) { await handleConflict(err); }
  });
  $("#delnote")?.addEventListener("click", async () => {
    if (!confirm(iAmAuthor ? "Deze proefnotitie verwijderen?" : "Jezelf uit deze gezamenlijke notitie halen?")) return;
    try {
      const fresh = await api(`/api/wines/${encodeURIComponent(id)}/note`, { method: "DELETE", body: { version } });
      if (!fresh) {
        // de fles was privé en is nu niet meer zichtbaar voor jou
        state.wines = state.wines?.filter((x) => x.id !== id) ?? null;
        location.hash = "#/";
        return;
      }
      upsertLocal(fresh);
      location.hash = `#/wijn/${id}`;
    } catch (err) { await handleConflict(err); }
  });
}

// ---------- wijnkelder (alleen voor wie toegang heeft: Angela en Tije) ----------
async function cellarStatus(force = false) {
  if (!force && state.cellar) return state.cellar;
  try { state.cellar = await api("/api/cellar"); } catch { state.cellar = { allowed: false, linked: false }; }
  return state.cellar;
}

async function startCellarLink(btn) {
  if (btn) btn.disabled = true;
  try {
    const { url } = await api("/api/cellar/link", { method: "POST" });
    state.cellar = null;
    location.href = url;
  } catch (e) {
    toast(e.message);
    if (btn) btn.disabled = false;
  }
}

function cellarLinkPrompt(text) {
  return `<div class="card stack"><p style="margin:0">${esc(text)}</p>
    <p class="small muted" style="margin:0">Je gaat naar de wijnkelder, logt daar in met je eigen passkey en geeft toestemming. Daarna kom je hier terug.</p>
    <button class="btn primary" type="button" data-act="cellar-link">Koppel met wijnkelder</button></div>`;
}

function bindCellarLink(root) {
  $$('[data-act="cellar-link"]', root).forEach((b) => b.addEventListener("click", () => startCellarLink(b)));
}

/** Terugkomst uit de wijnkelder (#/wijnkelder-koppeling?code=…&state=…). Werkt ook zonder ingelogde sessie. */
async function renderCellarReturn(rawHash) {
  const q = new URLSearchParams(rawHash.split("?")[1] || "");
  // Code direct uit de adresbalk en de geschiedenis halen.
  history.replaceState(null, "", `${location.pathname}${location.search}#/wijnkelder-koppeling`);
  const next = state.token ? '<a class="btn primary block" href="#/profiel">Naar je profiel</a>' : '<p class="small muted">Je kunt dit venster sluiten en teruggaan naar Wijnproefnotities.</p>';
  if (!q.get("code") || !q.get("state")) {
    if (state.cellarLinkResult) return render(shell({ title: "Wijnkelder", nav: false, body: `${state.cellarLinkResult}${next}` }));
    return render(shell({ title: "Wijnkelder", nav: false, body: `<div class="empty">Geen koppelgegevens ontvangen. Start opnieuw via Profiel.</div>${next}` }));
  }
  render(shell({ title: "Wijnkelder", nav: false, body: '<div class="loading"><div class="spinner dark"></div></div><p class="center muted">Koppeling afronden…</p>' }));
  try {
    const r = await api("/api/cellar/link/finish", { method: "POST", body: { code: q.get("code"), state: q.get("state") } });
    state.cellar = null;
    state.cellarLinkResult = `<div class="notice"><b>Gekoppeld!</b> ${esc(r.user_name)} is nu gekoppeld met de wijnkelder (account ${esc(r.cellar_user_name)}). In Profiel kun je je oude proefnotities uit de wijnkelder overzetten.</div>`;
  } catch (e) {
    state.cellarLinkResult = `<div class="notice warn">${esc(e.message)}</div>`;
  }
  render(shell({ title: "Wijnkelder", nav: false, body: `${state.cellarLinkResult}<div style="margin-top:14px">${next}</div>` }));
}

function cellarWineTitle(c) {
  return [[c.producer, c.name].filter(Boolean).join(" – "), c.vintage].filter(Boolean).join(" ");
}

async function renderCellarList() {
  render(shell({
    title: "Uit de wijnkelder", back: "#/toevoegen", active: "add",
    body: `<div id="cellarbody"><div class="loading"><div class="spinner dark"></div></div></div>`,
  }));
  const st = await cellarStatus(true);
  const box = $("#cellarbody");
  if (!box) return;
  if (!st.allowed) { box.innerHTML = '<div class="empty">Je hebt geen toegang tot de wijnkelder.</div>'; return; }
  if (!st.linked) { box.innerHTML = cellarLinkPrompt("Koppel eerst Wijnproefnotities met de wijnkelder."); bindCellarLink(box); return; }
  let wines;
  try { ({ wines } = await api("/api/cellar/wines")); } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  box.innerHTML = `<label class="search" style="display:block;margin-bottom:12px">${icons.search}<input id="cellarq" type="search" placeholder="Zoek in de kelder op naam, wijnhuis, jaartal…" autocomplete="off"></label>
    <p class="small muted" style="margin-top:0">${wines.length} wijnen in de kelder. Kies de wijn die je proeft; de gegevens en de etiketfoto komen mee.</p>
    <div id="cellarlist"></div>`;
  const draw = () => {
    const q = norm($("#cellarq")?.value || "");
    const list = wines.filter((c) => !q || q.split(/\s+/).every((part) => norm([c.producer, c.name, c.vintage, c.region, c.country, ...(c.grapes || [])].join(" ")).includes(part)));
    const el = $("#cellarlist");
    if (!el) return;
    el.innerHTML = list.length ? `<div class="winelist rows">${list.map((c) => `<a class="card winecard" href="#/wijnkelder/${esc(c.id)}">
      <div class="thumb placeholder"><i class="fles t-${esc(c.type === "rose" ? "rosé" : c.type || "none")}"></i></div>
      <div class="info">
        <div class="title"><span class="typedot t-${esc(c.type === "rose" ? "rosé" : c.type || "none")}"></span>${esc(cellarWineTitle(c))}</div>
        <div class="sub">${esc([c.type === "rose" ? "rosé" : c.type, [c.region, c.country].filter(Boolean).join(", ")].filter(Boolean).join(" · "))}</div>
        ${c.grapes?.length ? `<div class="sub">${esc(c.grapes.join(", "))}</div>` : ""}
        <div class="bottom"><span class="small">${c.bottles_in_cellar} ${c.bottles_in_cellar === 1 ? "fles" : "flessen"} in de kelder${c.photo ? " · 📷" : ""}</span>
          ${c.my_note ? '<span class="pill-mine">Al geproefd – nieuwe fles</span>' : ""}</div>
      </div></a>`).join("")}</div>` : '<div class="empty">Geen wijn gevonden.</div>';
  };
  $("#cellarq").addEventListener("input", draw);
  draw();
}

/** Kelderwijn kiezen → fles in Wijnproefnotities (bestaand of nieuw, met foto) → proefnotitie. */
async function renderCellarSelect(cellarId) {
  const current = routeGuard();
  render(shell({ title: "Uit de wijnkelder", back: "#/wijnkelder", active: "add", body: '<div class="loading"><div class="spinner dark"></div></div><p class="center muted">Wijn en foto ophalen uit de wijnkelder…</p>' }));
  const st = await cellarStatus(true);
  if (!current()) return;
  const fail = (html) => render(shell({ title: "Uit de wijnkelder", back: "#/", active: "add", body: html }));
  if (!st.allowed) return fail('<div class="empty">Je hebt geen toegang tot de wijnkelder.</div>');
  if (!st.linked) { fail(cellarLinkPrompt("Koppel eerst Wijnproefnotities met de wijnkelder; daarna kun je deze wijn proeven.")); bindCellarLink($("#app")); return; }
  try {
    const r = await api(`/api/cellar/wines/${encodeURIComponent(cellarId)}/select`, { method: "POST" });
    if (state.wines && !state.wines.some((w) => w.id === r.wine.id)) state.wines.unshift(r.wine);
    else upsertLocal(r.wine);
    if (!current()) return; // intussen via het menu weggegaan
    state.cellarFlow = { wineId: r.wine.id, cellarId, bottles: r.bottles_in_cellar };
    if (r.photo_skipped) toast("De etiketfoto kon niet worden overgenomen (onbekend formaat, bijv. HEIC).");
    location.replace(`#/wijn/${encodeURIComponent(r.wine.id)}/notitie`);
  } catch (e) {
    if (!current()) return;
    fail(`<div class="empty">${esc(e.message)}</div><a class="btn block" href="#/wijnkelder">Terug naar de kelderlijst</a>`);
  }
}

const sizeLabel = (ml) => (!ml || ml === 750 ? "" : ml >= 1000 ? `${String(ml / 1000).replace(".", ",")} l` : `${ml} ml`);

/** Vraag na het proeven: fles(sen) van deze kelderwijn naar de historie in de wijnkelder verplaatsen? */
async function openConsumeSheet(w, { cellarId, date }) {
  closeSheet();
  sheetEl = document.createElement("div");
  sheetEl.innerHTML = `<div class="sheet-backdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Naar de historie in de wijnkelder"><div class="sheet-inner">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><h2>Naar de historie?</h2></div>
    <p class="small" style="margin-top:0">Wil je <b>${esc(wineTitleFull(w))}</b> in de wijnkelder naar de historie verplaatsen? Kies welke fles(sen) jullie hebben gedronken.</p>
    <div id="cbottles"><div class="loading"><div class="spinner dark"></div></div></div>
    <div class="stack" style="margin-top:14px" id="cactions"></div>
  </div></div>`;
  document.body.appendChild(sheetEl);
  document.body.style.overflow = "hidden";
  $(".sheet-backdrop", sheetEl).addEventListener("click", closeSheet);
  const box = $("#cbottles", sheetEl);
  const actions = $("#cactions", sheetEl);
  let bottles;
  try { ({ bottles } = await api(`/api/cellar/wines/${encodeURIComponent(cellarId)}/bottles`)); } catch (e) {
    box.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`;
    actions.innerHTML = '<button class="btn block" type="button" data-close>Sluiten</button>';
    $("[data-close]", actions).addEventListener("click", closeSheet);
    return;
  }
  if (!bottles.length) {
    box.innerHTML = '<p class="muted">Er liggen geen flessen van deze wijn (meer) in de kelder.</p>';
    actions.innerHTML = '<button class="btn block" type="button" data-close>Sluiten</button>';
    $("[data-close]", actions).addEventListener("click", closeSheet);
    return;
  }
  box.innerHTML = `<div class="small muted" style="margin-bottom:6px">${bottles.length} ${bottles.length === 1 ? "fles" : "flessen"} in de kelder</div>
    <div class="stack">${bottles.map((b, i) => `<label class="card" style="display:flex;gap:10px;align-items:center;padding:10px 12px">
      <input type="checkbox" name="cb" value="${esc(b.id)}" ${i === 0 ? "checked" : ""}>
      <span>Fles ${i + 1}${sizeLabel(b.size_ml) ? ` · ${esc(sizeLabel(b.size_ml))}` : ""}${b.gifted ? " · 🎁 gekregen" : ""}<br>
        <span class="small muted">${esc([b.location ? `📍 ${b.location}` : null, b.purchase_date ? `gekocht ${fmtDate(b.purchase_date)}` : null].filter(Boolean).join(" · ") || "Geen plek vastgelegd")}</span></span>
    </label>`).join("")}</div>
    ${field("Gedronken op", `<input type="date" id="cdate" value="${esc(date || today())}" max="${esc(today())}">`)}`;
  actions.innerHTML = `<button class="btn primary block" type="button" id="cgo"></button>
    <button class="btn block" type="button" id="cno">Nee, in de kelder laten</button>`;
  const go = $("#cgo", sheetEl);
  const selected = () => $$('input[name="cb"]:checked', sheetEl).map((x) => x.value);
  const label = () => {
    const n = selected().length;
    go.textContent = n ? `${n} ${n === 1 ? "fles" : "flessen"} naar de historie` : "Kies een fles";
    go.disabled = !n;
  };
  $$('input[name="cb"]', sheetEl).forEach((x) => x.addEventListener("change", label));
  label();
  $("#cno", sheetEl).addEventListener("click", closeSheet);
  go.addEventListener("click", async () => {
    go.disabled = true;
    try {
      const r = await api(`/api/cellar/wines/${encodeURIComponent(cellarId)}/consume`, { method: "POST", body: { bottle_ids: selected(), date: $("#cdate", sheetEl).value } });
      closeSheet();
      toast(`${r.moved} ${r.moved === 1 ? "fles" : "flessen"} naar de historie · nog ${r.bottles_in_cellar} in de kelder`);
    } catch (e) {
      toast(e.message);
      label();
    }
  });
}

/** Knop boven de wijnlijst; alleen voor wie ook een gekoppelde wijnkelder heeft (de server controleert dat ook). */
async function drawSyncButton() {
  const st = await cellarStatus();
  const box = $("#cellarsync");
  if (!box || !st.allowed || !st.linked) return;
  box.innerHTML = `<button class="btn block" type="button" id="csync">${icons.sync} Synchroniseer met wijnkelder</button>`;
  $("#csync").addEventListener("click", openSyncSheet);
}

/** Kelderwijnen in de lijst bijwerken vanuit de wijnkelder: uitleg, voortgang en resultaat. */
function openSyncSheet() {
  if (state.cellarSyncing) return toast("De synchronisatie loopt nog");
  closeSheet();
  sheetEl = document.createElement("div");
  sheetEl.innerHTML = `<div class="sheet-backdrop"></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Synchroniseren met de wijnkelder"><div class="sheet-inner">
    <div class="sheet-handle"></div>
    <div class="sheet-head"><h2>Synchroniseren</h2></div>
    <p class="small" style="margin-top:0">Werkt de wijnen uit de wijnkelder bij die al in deze lijst staan: voorraad, ontbrekende gegevens en etiketfoto's. Je proefnotities blijven zoals ze zijn.</p>
    <p class="small muted">Er komen geen wijnen bij. Een nog niet geproefde wijn kies je via <a href="#/wijnkelder">Fles uit de wijnkelder</a>.</p>
    <p class="small" id="csyncinfo" role="status" style="margin:0 0 12px"></p>
    <div class="stack"><button class="btn primary block" type="button" id="csyncgo">Synchroniseer</button>
      <button class="btn block" type="button" id="csyncclose">Sluiten</button></div>
  </div></div>`;
  document.body.appendChild(sheetEl);
  document.body.style.overflow = "hidden";
  const el = sheetEl;
  $(".sheet-backdrop", el).addEventListener("click", closeSheet);
  $("#csyncclose", el).addEventListener("click", closeSheet);
  $("#csyncgo", el).addEventListener("click", async () => {
    const go = $("#csyncgo", el);
    const info = $("#csyncinfo", el);
    const user = state.user?.id;
    go.disabled = true;
    state.cellarSyncing = true;
    info.textContent = "Gegevens ophalen uit de wijnkelder…";
    const sum = { updated: 0, gone: 0, photos: 0 };
    let after = "";
    let failed = null;
    try {
      for (;;) {
        const r = await api("/api/cellar/sync", { method: "POST", body: { after } });
        sum.updated += r.updated;
        sum.gone += r.gone;
        sum.photos += r.photos_skipped;
        info.textContent = `${r.processed} van ${r.total} wijnen verwerkt…`;
        if (r.done) break;
        if (!(r.next > after)) throw new Error("De synchronisatie kwam niet verder");
        after = r.next;
      }
    } catch (e) { failed = e; }
    state.cellarSyncing = false;
    if (!state.token || state.user?.id !== user) return; // intussen uitgelogd
    const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
    const changes = [
      sum.updated ? `${n(sum.updated, "wijn", "wijnen")} bijgewerkt` : "",
      sum.gone ? `${n(sum.gone, "wijn", "wijnen")} niet meer in de kelder (voorraad 0)` : "",
    ].filter(Boolean).join(", ");
    const photoText = sum.photos ? ` ${n(sum.photos, "etiketfoto kon", "etiketfoto's konden")} niet worden overgenomen.` : "";
    info.textContent = failed
      ? `${changes ? `${changes}. Daarna ging` : "Er ging"} iets mis: ${failed.message}. Probeer het opnieuw; wat al klaar is, blijft staan.`
      : `${changes ? `Klaar: ${changes}.` : "Alles was al bijgewerkt."}${photoText}`;
    if (failed) go.disabled = false; else go.remove();
    if (!el.isConnected) toast(failed ? `Synchroniseren mislukt: ${failed.message}` : "Synchronisatie klaar");
    try {
      state.wines = await api("/api/wines");
      if ($("#results")) updateResults();
    } catch { /* de lijst laadt bij het volgende bezoek opnieuw */ }
    if (failed && [403, 409].includes(failed.status)) state.cellar = null; // koppeling weg: status opnieuw ophalen
  });
}

/** Profiel: koppeling beheren en oude proefnotities overzetten. */
async function drawCellarProfile() {
  const box = $("#cellarsection");
  if (!box) return;
  const st = await cellarStatus(true);
  if (!$("#cellarsection")) return;
  if (!st.allowed) { box.remove(); return; }
  const importMsg = state.cellarImportMsg;
  state.cellarImportMsg = null;
  if (!st.linked) {
    box.innerHTML = `<div class="section-title">Wijnkelder</div>${cellarLinkPrompt("Koppel Wijnproefnotities met de wijnkelder om wijnen uit de kelder te proeven en je oude proefnotities over te zetten.")}`;
    bindCellarLink(box);
    return;
  }
  box.innerHTML = `<div class="section-title">Wijnkelder</div>
    <div class="card stack">
      <p style="margin:0">Gekoppeld met de wijnkelder als <b>${esc(st.cellar_user_name)}</b>.</p>
      <p class="small muted" style="margin:0">Proefnotities bij flessen uit de wijnkelder gaan automatisch naar de wijnkelder: in de historie bij de gedronken fles en in het smaakprofiel. Wijzigen of verwijderen hier gaat daar mee. Privé-notities blijven alleen hier.</p>
      <button class="btn primary" type="button" id="csyncprofile">${icons.sync} Synchroniseer met wijnkelder</button>
      <button class="btn" type="button" id="cimport">${st.imported_at ? "Opnieuw controleren op proefnotities uit de wijnkelder" : "Proefnotities uit de wijnkelder overzetten"}</button>
      <p class="small muted" style="margin:0" id="cimportinfo">${importMsg ? esc(importMsg) : st.imported_at ? `Overgezet op ${esc(fmtDate(st.imported_at))}. Al overgezette notities worden overgeslagen.` : "Je eigen proefnotities uit de wijnkelder komen hier, met de etiketfoto. Scores worden omgerekend naar sterren (bijv. 90 punten = 4,5 sterren). De notities zijn zichtbaar voor alle gebruikers."}</p>
      <button class="btn danger" type="button" id="cunlink">Ontkoppelen</button>
    </div>`;
  $("#csyncprofile").addEventListener("click", openSyncSheet);
  $("#cimport").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const info = $("#cimportinfo");
    btn.disabled = true;
    let total = 0;
    let skipped = 0;
    try {
      for (let round = 0; round < 100; round++) {
        const r = await api("/api/cellar/import", { method: "POST" });
        total += r.imported;
        skipped += r.photos_skipped;
        info.textContent = `${total} overgezet${r.remaining ? `, nog ${r.remaining} te gaan…` : ""}`;
        if (r.done || !r.imported) break;
      }
      state.wines = null;
      state.cellar = null;
      state.cellarImportMsg = `${total} ${total === 1 ? "proefnotitie" : "proefnotities"} overgezet.${skipped ? ` ${skipped} etiketfoto's konden niet worden overgenomen (onbekend formaat, bijv. HEIC).` : ""}`;
      toast("Overzetten klaar");
      return renderProfile(); // statistieken bijwerken
    } catch (err) {
      toast(err.message);
      info.textContent = `${total} overgezet; daarna ging er iets mis: ${err.message}. Probeer het opnieuw: al overgezette notities worden overgeslagen.`;
    }
    btn.disabled = false;
  });
  $("#cunlink").addEventListener("click", async () => {
    if (!confirm("Ontkoppelen van de wijnkelder? Overgezette notities blijven bewaard.")) return;
    try {
      await api("/api/cellar/link", { method: "DELETE" });
      toast("Ontkoppeld");
      drawCellarProfile();
    } catch (err) { toast(err.message); }
  });
}

// Terug in de app na koppelen in de wijnkelder (bijv. vanuit Safari op de iPhone): status verversen.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !state.token) return;
  state.cellar = null;
  if (location.hash === "#/profiel") drawCellarProfile();
  if (location.hash === "#/wijnkelder") route();
});

// ---------- profiel ----------
/** Kolommen van beide methoden: de gedeelde velden één keer, daarna wat alleen WSET heeft. */
function tastingColumns() {
  const cols = TASTING.sden.flatMap((sec) => [...sec.fields.map((f) => ({ ...f, title: `${sec.label}: ${f.label}` })), { key: sec.note, title: `${sec.label}: toelichting` }]);
  for (const sec of TASTING.wset) for (const f of sec.fields) if (!cols.some((c) => c.key === f.key)) cols.push({ ...f, title: `WSET ${sec.label}: ${f.label}` });
  return cols;
}

function csvExport() {
  const tcols = tastingColumns();
  const wines = state.wines || [];
  const cols = ["Producent", "Naam", "Jaartal", "Type", "Land", "Regio", "Appellation", "Druiven", "Alcohol", "Herkomst", "Waar/van wie", "Prijs", "Per", "Datum", "Voorraad",
    "Proever", "Geproefd op", "Score", "Methode", ...tcols.map((c) => c.title),
    "Past bij", "Gelegenheid", "Algemene indruk", "Nog eens kopen", "Privé", "Toegevoegd door", "Link"];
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
    const tail = [userName(w.created_by), shareUrl(w)];
    const notes = w.notes.length ? w.notes : [null];
    for (const n of notes) {
      const tasting = [n ? METHOD_LABEL[methodOf(n)] : "", ...tcols.map((c) => (c.kind === "aromas" ? (n?.[c.key] || []).join(", ") : n?.[c.key]))];
      rows.push([...base, n ? namesText(n) : "", n?.tasted_on, n?.rating != null ? fmtRating(n.rating) : "", ...tasting,
        n?.food_pairing, n?.occasion, n?.text, n?.buy_again == null ? "" : n.buy_again ? "ja" : "nee", n?.is_private === 1 || w.is_private === 1 ? "ja" : "", ...tail]);
    }
  }
  const csv = "﻿" + [cols, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `wijnproefnotities-${today()}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function renderProfile() {
  const current = routeGuard();
  if (!state.wines) {
    try { state.wines = await api("/api/wines"); } catch (e) { toast(e.message); }
  }
  try { await loadMe(); } catch { /* niet kritiek */ }
  const canUsePasskeys = (await passkeyPlace()).here;
  const wines = state.wines || [];
  const me = state.user;
  if (!current()) return;
  const failedToday = state.user.failed_logins_today || 0;
  const acc = state.user.account || {};
  const usage = state.user.usage;
  const pinUser = state.user.legacy && !acc.has_password;
  const statsFor = (id) => {
    const notes = wines.flatMap((w) => w.notes.filter((n) => isMember(n, id)));
    const rated = notes.filter((n) => n.rating != null);
    return {
      added: wines.filter((w) => w.created_by === id).length,
      notes: notes.length,
      avg: rated.length ? Math.round((rated.reduce((s, n) => s + n.rating, 0) / rated.length) * 10) / 10 : null,
    };
  };
  render(shell({
    title: "Profiel", active: "profile",
    body: `<div class="card" style="display:flex;align-items:center;gap:14px">${avatar(me.id, "lg")}<div><h2>${esc(me.name)}</h2><div class="muted small">${DEMO ? "Bezoeker van de demo, alleen kijken" : "Ingelogd op dit apparaat"}</div></div></div>
    ${failedToday ? `<div class="notice warn" style="margin-top:12px">Er ${failedToday === 1 ? "is vandaag 1 mislukte inlogpoging" : `zijn vandaag ${failedToday} mislukte inlogpogingen`} op jouw account gedaan. ${pinUser ? "Inloggen met een pincode kan niet meer; vraag de beheerder om een overstaplink." : "Zonder je tweede stap (2FA) komt niemand binnen, maar was jij dat niet? Kies dan voor de zekerheid hieronder een nieuw wachtwoord."}</div>` : ""}
    ${state.user.invites?.length ? `<a class="notice" style="display:block;margin-top:12px;text-decoration:none;color:inherit" href="#/groepen">📩 Je hebt ${state.user.invites.length === 1 ? "een uitnodiging" : `${state.user.invites.length} uitnodigingen`} voor een groep. Bekijken →</a>` : ""}
    <div class="stack" style="margin-top:12px">
      <a class="btn block" href="#/groepen">👥 Groepen${mySpaceList().filter((s2) => s2.kind === "group").length ? ` (${mySpaceList().filter((s2) => s2.kind === "group").length})` : ""}</a>
      ${state.user.role === "admin" ? '<a class="btn block" href="#/beheer">🛡️ Beheer: gebruikers en demo</a>' : ""}
    </div>
    ${usage ? `<div class="section-title">Gebruik</div><div class="card small">Proefnotities vandaag: ${usedOf(usage.today, usage.day_limit)} · afgelopen 7 dagen: ${usedOf(usage.week, usage.week_limit)}<br>Etiketherkenning met AI: maximaal ${state.user.ai_daily_limit} per dag</div>` : ""}
    <div class="section-title">Statistieken</div>
    <div class="card"><dl class="facts">${knownPeople().map((u) => { const s = statsFor(u.id); return `<dt>${avatar(u.id)} ${esc(u.name)}</dt><dd>${s.added} toegevoegd · ${s.notes} notities${s.avg != null ? ` · gem. ${fmtRating(s.avg)} ★` : ""}</dd>`; }).join("")}</dl></div>
    <div id="cellarsection"></div>
    ${pinUser ? `<div class="section-title">Account</div>
    <div class="notice">Inloggen met een pincode kan niet meer. Vraag de beheerder om een overstaplink: daarmee stel je je e-mailadres, wachtwoord en 2FA in.</div>` : `<div class="section-title">Account</div>
    <div class="card small">${esc(acc.email || "")}<br>Tweestapsverificatie: ${MFA_NL[acc.mfa_method] || "uit"}${acc.mfa_method === "totp" || acc.mfa_method === "passkey" ? ` · herstelcodes over: ${acc.recovery_codes_left ?? 0}` : ""}
      ${acc.mfa_method === "passkey" ? `<p class="small muted" style="margin:8px 0 0">Je logt in zonder wachtwoord. Je wachtwoord heb je nog nodig voor wijzigingen hieronder, en samen met een herstelcode als je apparaat kwijt is.</p>
      ${(acc.passkeys || []).map((k) => `<div class="passkey-row"><div><b>${esc(k.label)}</b><div class="muted">Aangemaakt ${esc(fmtDate(k.created_at))}${k.last_used_at ? ` · laatst gebruikt ${esc(fmtDate(k.last_used_at))}` : ""}<br>${k.backed_up ? "Gesynchroniseerd met je andere apparaten" : "Alleen op dit apparaat of deze sleutel"}</div></div>
        ${acc.passkeys.length > 1 ? `<button type="button" class="linkbtn small" data-passkeydel="${esc(k.id)}" data-name="${esc(k.label)}">Verwijderen</button>` : ""}</div>`).join("")}` : ""}
      ${canUsePasskeys ? `<div style="margin-top:10px"><button type="button" class="btn" data-mfaswitch="passkey">${acc.mfa_method === "passkey" ? "Nog een passkey toevoegen" : "Overstappen op een passkey"}</button></div>` : ""}
      ${acc.mfa_method === "email" || acc.mfa_method === "passkey" ? '<div style="margin-top:10px"><button type="button" class="btn" data-mfaswitch="totp">Overstappen op authenticator-app</button></div>' : ""}
      ${(acc.mfa_method === "totp" || acc.mfa_method === "passkey") && acc.email_mfa_allowed ? '<div style="margin-top:10px"><button type="button" class="btn" data-mfaswitch="email">Overstappen op code per e-mail</button></div>' : ""}
      <form class="stack hidden" id="mfaswitch" style="margin-top:10px">
        <p class="small" style="margin:0" id="mfaswitchtext"></p>
        ${field("Wachtwoord", '<input type="password" name="password" autocomplete="current-password" required>')}
        <button class="btn primary" type="submit">Verder</button>
      </form></div>
    <div class="section-title">Wachtwoord wijzigen</div>
    <form class="card stack" id="pwform">
      ${field("Huidig wachtwoord", '<input type="password" name="current" autocomplete="current-password" required>')}
      ${field("Nieuw wachtwoord", '<input type="password" name="next" minlength="12" autocomplete="new-password" required>', "Minimaal 12 tekens.")}
      ${field("Herhaal nieuw wachtwoord", '<input type="password" name="again" autocomplete="new-password" required>')}
      <button class="btn primary" type="submit">Wachtwoord wijzigen</button>
      <p class="small muted" style="margin:0">Na wijzigen word je op je andere apparaten uitgelogd.${acc.mfa_method === "passkey" ? " Je passkeys blijven werken: verwijder hierboven elke passkey die je niet kent." : ""}</p>
    </form>`}
    <div class="section-title">Gegevens</div>
    <div class="stack">
      <button class="btn block" id="csv">Exporteer alles naar CSV (Excel)</button>
      <button class="btn danger block" id="logout">${DEMO ? "Demo verlaten" : "Uitloggen"}</button>
      <button class="btn danger block" id="logoutall">Uitloggen op alle apparaten</button>
      <p class="small muted" style="margin:0">Gebruik dit als je een telefoon kwijt bent: alle apparaten waarop je bent ingelogd, ook dit apparaat, worden uitgelogd.</p>
      <a class="btn block" href="#/privacy">Privacy: wat we met je gegevens doen</a>
    </div>
    ${state.user.role === "admin" || pinUser ? "" : `<div class="section-title">Account verwijderen</div>
    <div class="card stack">
      <p class="small" style="margin:0">Je account en je gegevens worden definitief verwijderd: je privé-omgeving met alle flessen, notities en foto's, en je notities in groepen. Flessen die je in een groep toevoegde en waar anderen ook een notitie bij hebben, blijven voor hen bestaan. Groepen die je maakte gaan over naar een ander lid. Exporteer eerst naar CSV als je iets wilt bewaren.</p>
      <button class="btn danger block" id="delopen">Account verwijderen…</button>
      <form class="stack hidden" id="delform">
        ${field("Bevestig met je wachtwoord", '<input type="password" name="password" autocomplete="current-password" required>')}
        <button class="btn danger block" type="submit">Mijn account definitief verwijderen</button>
      </form>
    </div>`}
    <p class="small muted" style="margin-top:20px">Tip: zet de app op je beginscherm. iPhone: Safari → Deel-knop → “Zet op beginscherm”. Android: Chrome-menu → “Toevoegen aan startscherm”.</p>
    ${copyrightLine()}`,
  }));
  $("#delopen")?.addEventListener("click", () => { $("#delform").classList.remove("hidden"); $("#delopen").classList.add("hidden"); $("#delform input").focus(); });
  $("#delform")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!confirm("Weet je het zeker? Dit kan niet ongedaan worden gemaakt.")) return;
    const btn = e.target.querySelector("button[type=submit]");
    busyButton(btn, true);
    try {
      await api("/api/account/delete", { method: "POST", body: { password: String(new FormData(e.target).get("password")) } });
      logout({ quiet: true });
      messageScreen("Account verwijderd", "Je account en je gegevens zijn verwijderd. Je krijgt hierover nog een bevestiging per mail.");
    } catch (err) { toast(err.message); busyButton(btn, false); }
  });
  const removePasskey = async (id, password, btn) => {
    busyButton(btn, true);
    try {
      await api("/api/account/passkeys/delete", { method: "POST", body: { id, password } });
      toast("Passkey verwijderd");
      renderProfile();
    } catch (err) { toast(err.message); busyButton(btn, false); }
  };
  $$("[data-passkeydel]").forEach((b) => b.addEventListener("click", () => {
    if (!confirm(`De passkey "${b.dataset.name}" verwijderen? Je kunt er dan niet meer mee inloggen. Is het apparaat kwijt, kies dan daarna ook "Uitloggen op alle apparaten".`)) return;
    if (justLoggedIn()) return removePasskey(b.dataset.passkeydel, undefined, b);
    const f = $("#mfaswitch");
    f.dataset.target = "passkeydel";
    f.dataset.passkey = b.dataset.passkeydel;
    $("#mfaswitchtext").textContent = `Bevestig met je wachtwoord. Daarna wordt de passkey "${b.dataset.name}" verwijderd.`;
    f.classList.remove("hidden");
    f.querySelector("input").focus();
  }));
  const toPasskey = async (password, btn) => {
    busyButton(btn, true);
    try {
      const r = await addPasskey("/api/account/passkeys", { password });
      if (r.stage === "added") { toast("Passkey toegevoegd"); renderProfile(); return; }
      passkeyDone(r, "#/profiel");
    } catch (err) { toast(err.message); busyButton(btn, false); }
  };
  $$("[data-mfaswitch]").forEach((b) => b.addEventListener("click", () => {
    const f = $("#mfaswitch");
    const target = b.dataset.mfaswitch;
    if (target === "passkey" && justLoggedIn()) return toPasskey(undefined, b);
    f.dataset.target = target;
    const lost = acc.mfa_method === "passkey" ? "je passkeys en herstelcodes vervallen" : "je herstelcodes vervallen";
    $("#mfaswitchtext").textContent = target === "email"
      ? `Bevestig met je wachtwoord. Daarna log je in met je wachtwoord en een code per e-mail; ${lost}.`
      : target === "passkey" ? "Bevestig met je wachtwoord. Daarna maak je de passkey aan."
        : `Bevestig met je wachtwoord. Daarna stel je de authenticator-app in${acc.mfa_method === "passkey" ? "; je passkeys vervallen" : ""}.`;
    f.classList.remove("hidden");
    f.querySelector("input").focus();
  }));
  $("#mfaswitch")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const password = String(new FormData(f).get("password"));
    if (f.dataset.target === "passkeydel") return removePasskey(f.dataset.passkey, password, f.querySelector("button[type=submit]"));
    if (f.dataset.target === "passkey") return toPasskey(password, f.querySelector("button[type=submit]"));
    if (f.dataset.target === "email") {
      try {
        const r = await api("/api/account/2fa/email", { method: "POST", body: { password } });
        setSession(r.token);
        toast("Je gebruikt nu een code per e-mail. Op je andere apparaten ben je uitgelogd.");
        renderProfile();
      } catch (err) { toast(err.message); }
      return;
    }
    renderTotpSetup({
      inShell: true,
      intro: "Stel de authenticator-app in. Daarna vraagt Wijnproefnotities bij inloggen om je wachtwoord en een code uit die app.",
      setup: () => api("/api/account/2fa/setup", { method: "POST", body: {} }),
      enable: (code) => api("/api/account/2fa/enable", { method: "POST", body: { code, password } }),
      onDone: (r) => showRecoveryCodes(r.recovery_codes, "De authenticator-app staat aan. Op je andere apparaten ben je uitgelogd.", () => {
        setSession(r.token);
        location.hash = "#/profiel";
        route();
      }),
    });
  });
  $("#pwform")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (d.next !== d.again) return toast("De nieuwe wachtwoorden zijn niet gelijk");
    try {
      const res = await api("/api/account/password", { method: "POST", body: { current: d.current, next: d.next } });
      setSession(res.token);
      e.target.reset();
      toast("Wachtwoord gewijzigd");
    } catch (err) { toast(err.message); }
  });
  drawCellarProfile();
  $("#csv").addEventListener("click", csvExport);
  $("#logout").addEventListener("click", () => { if (DEMO || confirm("Uitloggen op dit apparaat?")) logout(); });
  $("#logoutall").addEventListener("click", async () => {
    if (!confirm("Op alle apparaten uitloggen, ook op dit apparaat?")) return;
    try {
      await api("/api/logout-all", { method: "POST" });
      toast("Overal uitgelogd");
      logout();
    } catch (err) { toast(err.message); }
  });
}

// ---------- accounts: inloggen, registreren, 2FA, overstappen ----------
async function loadMe() {
  const me = await api("/api/me");
  state.user = me;
  state.meLoaded = true;
  store.set("wijn_user", JSON.stringify(me));
  return me;
}
/** Omgevingen waar ik actief lid van ben. */
const mySpaceList = () => state.user?.spaces || [];
const spaceById = (id) => mySpaceList().find((s) => s.id === id);
const spaceLabel = (s) => (s?.kind === "personal" ? "🔒 Privé" : s?.name || "Onbekende omgeving");
const personalSpaceId = () => mySpaceList().find((s) => s.kind === "personal")?.id || `p_${state.user?.id}`;
/** Actieve leden van een omgeving (voor mede-proevers). */
const spaceMembers = (spaceId) => (spaceById(spaceId)?.members || []).filter((m) => m.status === "active").map((m) => ({ id: m.id, name: m.name }));

const MFA_NL = { passkey: "passkey", totp: "authenticator-app", email: "code per e-mail" };
const ENTRY_DEFAULTS = { day: 15, week: 30 }; // gelijk aan NEW_USER_DAY_LIMIT / NEW_USER_WEEK_LIMIT op de server
/** "3 van 15", of "3 (onbeperkt)" als er geen limiet is. */
const usedOf = (n, limit) => (limit == null ? `${n} (onbeperkt)` : `${n} van ${limit}`);

function authShell(inner) {
  return `<div class="login auth">
    <header class="auth-head"><i class="logo" aria-hidden="true"></i><h1>Wijnproefnotities</h1></header>
    <div class="auth-card card">${inner}</div>
    ${copyrightLine()}
  </div>`;
}
const authError = () => '<p id="autherr" class="small" role="alert" style="color:var(--danger);margin:0;min-height:1.2em"></p>';
function showAuthError(msg) {
  const el = $("#autherr");
  if (el) el.textContent = msg;
  else toast(msg);
}
function busyButton(btn, busy, label) {
  if (!btn) return;
  btn.disabled = busy;
  if (busy) { btn.dataset.label = btn.textContent; btn.textContent = "Even geduld…"; }
  else btn.textContent = label || btn.dataset.label || btn.textContent;
}
function messageScreen(title, text, linkHref = "#/", linkLabel = "Naar inloggen") {
  render(authShell(`<h2>${esc(title)}</h2><p>${esc(text)}</p><a class="btn primary block" id="msglink" href="${esc(linkHref)}">${esc(linkLabel)}</a>`));
  // Staat het adres al op de bestemming, dan verandert er niets aan de hash: dan zelf opnieuw routeren.
  $("#msglink").addEventListener("click", (ev) => {
    if ((location.hash || "#/") === linkHref) { ev.preventDefault(); route(); }
  });
}

/** Inloggen vanaf een uitnodigingslink (#/uitnodiging/<code>/inloggen): daarna terug naar die uitnodiging. */
const inviteHash = () => location.hash.match(/^#\/uitnodiging\/\w+/)?.[0] || null;

// ---------- passkeys ----------
/** Een passkey hoort bij één adres. here = dit is dat adres en deze browser kan ermee overweg. */
let passkeyPlacePromise = null;
function passkeyPlace() {
  if (DEMO || !passkeysSupported()) return Promise.resolve({ here: false, origin: null });
  passkeyPlacePromise ??= api("/api/auth/config")
    .then(({ passkey_origin: origin }) => ({ here: origin === location.origin, origin: origin || null }))
    .catch(() => { passkeyPlacePromise = null; return { here: false, origin: null }; });
  return passkeyPlacePromise;
}

/**
 * App op het beginscherm vanaf het oude adres. Een link naar het nieuwe adres opent dan een browservenster binnen de app;
 * alleen opnieuw op het beginscherm zetten helpt. Daarom uitleg met een kopieerknop in plaats van een link.
 */
const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function showMoved(box, origin) {
  const host = origin.replace(/^https?:\/\//, "");
  box.innerHTML = `<div class="notice small" style="margin-bottom:14px"><b>Zet de app opnieuw op je beginscherm</b>
    <p style="margin:6px 0">Deze app gebruikt nog het oude adres. Inloggen met een passkey werkt alleen op ${esc(host)}.</p>
    <ol style="margin:0 0 10px;padding-left:20px"><li>Kopieer het adres en open het in Safari (iPhone) of Chrome (Android).</li>
      <li>iPhone: Deel-knop → “Zet op beginscherm”. Android: menu → “Toevoegen aan startscherm”.</li>
      <li>Verwijder deze oude app en log in de nieuwe in. Je wijnen en notities staan er gewoon.</li></ol>
    <button type="button" class="btn">Adres kopiëren</button></div>`;
  box.querySelector("button").addEventListener("click", async () => toast((await copyText(origin)) ? "Adres gekopieerd" : origin));
}

/** Zo kort na het inloggen vraagt de server je wachtwoord niet nog eens (RECENT_LOGIN_MS, met een minuut marge). */
const justLoggedIn = () => Date.now() - (state.user?.auth_at || 0) < 9 * 60_000;

/** Passkey aanmaken op dit apparaat en opslaan bij het account. */
async function addPasskey(path, extra = {}) {
  const { challenge_id, options } = await api(`${path}/options`, { method: "POST", body: extra });
  const response = await createPasskey(options);
  return api(path, { method: "POST", body: { challenge: extra.challenge, challenge_id, response, label: deviceName() } });
}

/** Overgestapt op een passkey: sessie bijwerken, herstelcodes tonen en verder naar het gevraagde scherm. */
function passkeyDone(r, hash) {
  if (r.token) setSession(r.token, r.user);
  state.askPasskey = false;
  showRecoveryCodes(r.recovery_codes, r.token ? "Je passkey staat aan. Op je andere apparaten ben je uitgelogd." : r.message, () => {
    if (!r.token) return messageScreen("Bijna klaar", r.message);
    if (hash) history.replaceState(null, "", hash);
    route();
  });
}

/** Ingelogd: naar waar je was (bijv. Beheer na opnieuw inloggen), anders het overzicht. */
function afterLogin(res) {
  setSession(res.token, res.user);
  const next = store.get("wijn_after_login");
  store.set("wijn_after_login", null);
  location.hash = inviteHash() || (next === "#/beheer" ? next : "#/");
  route();
}

/** Knop om met een passkey in te loggen. Op een ander adres dan waar de passkeys bij horen: een verwijzing daarheen. */
function passkeyLoginBlock() {
  return passkeysSupported() ? '<div id="passkeylogin"><button type="button" class="btn block">🔑 Inloggen met een passkey</button><p class="small" role="alert" style="color:var(--danger);margin:6px 0 0"></p></div>' : "";
}
function bindPasskeyLogin() {
  const box = $("#passkeylogin");
  if (!box) return;
  const btn = box.querySelector("button");
  const error = box.querySelector("p");
  passkeyPlace().then(({ here, origin }) => {
    if (!here && origin && isInstalled()) showMoved(box, origin);
    else if (!here && origin) box.innerHTML = `<p class="small muted" style="margin:0">Inloggen met een passkey kan op <a href="${esc(origin)}">${esc(origin.replace(/^https?:\/\//, ""))}</a>.</p>`;
  });
  btn.addEventListener("click", async () => {
    busyButton(btn, true);
    error.textContent = "";
    try {
      const { challenge_id, options } = await api("/api/auth/passkey/options", { method: "POST", body: {} });
      const response = await usePasskey(options);
      afterLogin(await api("/api/auth/passkey", { method: "POST", body: { challenge_id, response } }));
    } catch (err) {
      if (/goedkeuring/.test(err.message)) return messageScreen("Bijna klaar", err.message);
      error.textContent = err.message;
      busyButton(btn, false);
    }
  });
}

/** Alleen vragen als het hier en nu ook kan: het juiste adres, en een apparaat dat zelf passkeys maakt. Anders een volgende keer. */
async function checkPasskeyQuestion() {
  state.askPasskey = !!state.user.account?.ask_passkey && (await passkeyPlace()).here && (await canCreateHere());
}

/** Eenmalige vraag aan wie nog met een code inlogt. */
function renderPasskeyQuestion() {
  const byApp = state.user.account.mfa_method === "totp";
  render(authShell(`
    <h2>Voortaan inloggen met een passkey?</h2>
    <p style="margin-top:0">Dan log je in met Face ID, je vingerafdruk of de pincode van je apparaat. Dat is makkelijker en veiliger: je hebt geen wachtwoord en geen ${byApp ? "code uit je authenticator-app" : "code uit je mail"} meer nodig, en een passkey werkt niet op een nagemaakte site.</p>
    <ul class="small" style="padding-left:20px">
      <li>De passkey vervangt je huidige ${byApp ? "authenticator-app" : "code per e-mail"}.</li>
      <li>Je krijgt herstelcodes voor als je apparaat kwijt is. Bewaar die goed.</li>
      <li>Op je andere apparaten word je uitgelogd.</li>
    </ul>
    <form id="passkeyform" class="stack">
      <div id="passkeypw" class="${justLoggedIn() ? "hidden" : ""}">${field("Bevestig met je wachtwoord", '<input type="password" name="password" autocomplete="current-password">')}</div>
      ${authError()}
      <button class="btn primary block" type="submit">Passkey instellen</button>
      <button class="btn block" type="button" id="notnow">Nu niet</button>
      <p class="small muted" style="margin:10px 0 0">We vragen dit één keer. Later instellen kan altijd onder Profiel → Account.</p>
    </form>`));
  $("#passkeyform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const password = String(new FormData(e.target).get("password")) || undefined;
    showAuthError("");
    busyButton(btn, true);
    try {
      passkeyDone(await addPasskey("/api/account/passkeys", { password }));
    } catch (err) {
      if (err.code === "password_required") $("#passkeypw").classList.remove("hidden");
      showAuthError(err.message);
      busyButton(btn, false);
    }
  });
  $("#notnow").addEventListener("click", () => {
    state.askPasskey = false;
    api("/api/account/passkeys/not-now", { method: "POST", body: {} }).catch(() => { /* geen verbinding: dan een volgende keer nog eens */ });
    route();
  });
}

function renderLogin() {
  const passkey = passkeyLoginBlock();
  render(authShell(`
    <h2>Inloggen</h2>
    ${passkey && `${passkey}<p class="or small muted">of met je wachtwoord</p>`}
    <form id="loginform" class="stack" autocomplete="on">
      ${field("E-mailadres", '<input type="email" name="email" autocomplete="username" required>')}
      ${field("Wachtwoord", '<input type="password" name="password" autocomplete="current-password" required>')}
      ${authError()}
      <button class="btn primary block" type="submit">Inloggen</button>
    </form>
    <p class="small" style="margin:14px 0 0;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <a href="#/vergeten">Wachtwoord vergeten?</a><a href="#/registreren">Account aanmaken</a></p>
    <p class="small muted" style="margin:14px 0 0">Logde je vroeger in met een pincode? Dat kan niet meer. Vraag de beheerder om een overstaplink.</p>
    <p class="small muted" style="margin:14px 0 0"><a href="#/privacy">Privacy: wat we met je gegevens doen</a></p>`));
  bindPasskeyLogin();
  const form = $("#loginform");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const btn = form.querySelector("button[type=submit]");
    busyButton(btn, true);
    try {
      const res = await api("/api/auth/login", { method: "POST", body: { email: data.email, password: data.password } });
      if (res.stage === "2fa") renderTotpPrompt(res.challenge, res.method);
      else if (res.stage === "setup_2fa") {
        const finish = (r) => {
          if (r.token) { setSession(r.token, r.user); location.hash = inviteHash() || "#/"; route(); } else messageScreen("Bijna klaar", r.message || "");
        };
        const app = () => renderTotpSetup({
          intro: "Stel de authenticator-app in: daarna heb je bij het inloggen ook een code uit die app nodig.",
          setup: () => api("/api/auth/2fa/setup", { method: "POST", body: { challenge: res.challenge } }),
          enable: (code) => api("/api/auth/2fa/enable", { method: "POST", body: { challenge: res.challenge, code } }),
          onDone: (r) => showRecoveryCodes(r.recovery_codes, r.message || "", () => finish(r)),
        });
        renderMfaChoice({
          intro: "Je e-mailadres is bevestigd. Kies hoe je bij het inloggen op een nieuw apparaat bevestigt dat jij het bent (tweestapsverificatie).",
          onPasskey: async () => passkeyDone(await addPasskey("/api/auth/2fa/passkey", { challenge: res.challenge }), inviteHash() || "#/"),
          onApp: app,
          onEmail: res.email_allowed && (async () => finish(await api("/api/auth/2fa/email", { method: "POST", body: { challenge: res.challenge } }))),
        });
      }
    } catch (err) {
      showAuthError(err.message);
      busyButton(btn, false);
    }
  });
}

function renderTotpPrompt(challenge, method = "totp") {
  const byPasskey = method === "passkey";
  let recovery = byPasskey;
  const byMail = method === "email";
  const draw = () => {
    render(authShell(`
      <h2>Tweestapsverificatie</h2>
      ${byPasskey ? `<p class="muted small" style="margin-top:0">Je account gebruikt een passkey.</p>${passkeyLoginBlock()}<p class="or small muted">of met een herstelcode</p>` : ""}
      <p class="muted small" style="margin-top:0">${byMail ? "We hebben een code van 6 cijfers naar je e-mailadres gestuurd. De code is 10 minuten geldig. Geen mail? Kijk ook in je spam." : recovery ? "Vul een van je herstelcodes in (bijvoorbeeld abcde-12345). Elke code werkt één keer." : "Open je authenticator-app en vul de 6 cijfers in die bij Wijnproefnotities staan."}</p>
      <form id="totpform" class="stack">
        ${recovery
          ? field("Herstelcode", '<input type="text" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" required>')
          : field("Code", '<input type="text" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required class="pininput">')}
        ${authError()}
        <button class="btn primary block" type="submit">Inloggen</button>
      </form>
      <p class="small" style="margin:14px 0 0;display:flex;justify-content:space-between;gap:10px">${byPasskey ? "<span>Ook geen herstelcode? Vraag de beheerder om je 2FA uit te zetten.</span>" : `<button class="linkbtn small" id="togglerec">${byMail ? "Stuur een nieuwe code" : recovery ? "Toch een code uit de app gebruiken" : "Telefoon niet bij de hand? Herstelcode gebruiken"}</button>`}<a href="#/" id="cancel2fa">Annuleren</a></p>`));
    bindPasskeyLogin();
    if (!byPasskey) $("#totpform input").focus();
    $("#cancel2fa").addEventListener("click", (e) => { if ((location.hash || "#/") === "#/") { e.preventDefault(); route(); } });
    $("#togglerec")?.addEventListener("click", async () => {
      if (!byMail) { recovery = !recovery; draw(); return; }
      try { toast((await api("/api/auth/2fa/resend", { method: "POST", body: { challenge } })).message); } catch (err) { showAuthError(err.message); }
    });
    const form = $("#totpform");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      busyButton(btn, true);
      try {
        const res = await api("/api/auth/2fa", { method: "POST", body: { challenge, code: new FormData(form).get("code") } });
        afterLogin(res);
        if (byPasskey) toast("Nieuw apparaat? Voeg onder Profiel een passkey toe.");
      } catch (err) {
        if (/goedkeuring/.test(err.message)) return messageScreen("Bijna klaar", err.message);
        showAuthError(err.message);
        busyButton(btn, false);
      }
    });
  };
  draw();
}

/** 2FA kiezen: passkey (als dat hier kan), code per e-mail (niet voor de beheerder) of authenticator-app. */
async function renderMfaChoice({ intro, onPasskey, onEmail, onApp, inShell = false }) {
  const current = routeGuard();
  const { here } = await passkeyPlace();
  if (!current()) return;
  if (!here && !onEmail) return onApp();
  const inner = `
    <h2>Tweestapsverificatie</h2>
    <p class="small" style="margin-top:0">${esc(intro)}</p>
    <div class="stack">
      ${here ? '<button type="button" class="btn primary block mfa-opt" id="mfapasskey"><b>🔑 Passkey</b><span class="small">Makkelijkst en veiligst. Je logt in met Face ID, je vingerafdruk of de pincode van je apparaat, zonder wachtwoord.</span></button>' : ""}
      ${onEmail ? `<button type="button" class="btn ${here ? "" : "primary "}block mfa-opt" id="mfaemail"><b>📧 Code per e-mail</b><span class="small">Log je in op een nieuw apparaat, dan krijg je een code in je mail.</span></button>` : ""}
      <button type="button" class="btn block mfa-opt" id="mfaapp"><b>📱 Authenticator-app</b><span class="small">Ook wie in je mailbox komt, kan dan niet inloggen. Je hebt een app als Google of Microsoft Authenticator nodig.</span></button>
      ${authError()}
    </div>`;
  render(inShell ? shell({ title: "2FA kiezen", nav: false, body: `<div class="card">${inner}</div>` }) : authShell(inner));
  $("#mfaapp").addEventListener("click", onApp);
  for (const [id, action] of [["#mfapasskey", onPasskey], ["#mfaemail", onEmail]]) {
    $(id)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      showAuthError("");
      try { await action(); } catch (err) { showAuthError(err.message); btn.disabled = false; }
    });
  }
}

/** 2FA instellen: link naar de authenticator-app en de sleutel om over te nemen, daarna een eerste code. */
async function renderTotpSetup({ intro, setup, enable, onDone, inShell = false }) {
  let s;
  try { s = await setup(); } catch (e) { return messageScreen("Dat lukte niet", e.message, "#/", "Opnieuw beginnen"); }
  const grouped = s.secret.match(/.{1,4}/g).join(" ");
  const inner = `
    <h2>2FA instellen</h2>
    <p class="small" style="margin-top:0">${esc(intro || "")}</p>
    <ol class="steps-list small">
      <li>Installeer een authenticator-app als je die nog niet hebt, bijvoorbeeld Google Authenticator, Microsoft Authenticator, of gebruik de Wachtwoorden-app op je iPhone.</li>
      <li>Tik op de knop hieronder; je telefoon opent de app en voegt Wijnproefnotities toe.<br>
        <a class="btn primary block" style="margin-top:8px" href="${esc(s.uri)}">🔐 Open in authenticator-app</a></li>
      <li>Lukt dat niet? Kies in de app voor <i>sleutel invoeren</i> en neem deze sleutel over (tijdgebaseerd):<br>
        <code class="secret" id="secret">${esc(grouped)}</code> <button type="button" class="linkbtn small" id="copysecret">Kopieer</button></li>
      <li>Vul de 6 cijfers in die de app nu toont.</li>
    </ol>
    <form id="totpsetup" class="stack">
      ${field("Code uit de app", '<input type="text" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required class="pininput">')}
      ${authError()}
      <button class="btn primary block" type="submit">2FA aanzetten</button>
    </form>`;
  render(inShell ? shell({ title: "2FA instellen", nav: false, body: `<div class="card">${inner}</div>` }) : authShell(inner));
  $("#copysecret").addEventListener("click", async () => toast((await copyText(s.secret)) ? "Sleutel gekopieerd" : s.secret));
  const form = $("#totpsetup");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    busyButton(btn, true);
    try {
      onDone(await enable(String(new FormData(form).get("code")).trim()));
    } catch (err) {
      showAuthError(err.message);
      busyButton(btn, false);
    }
  });
}

function showRecoveryCodes(codes, message, onContinue) {
  render(authShell(`
    <h2>Je herstelcodes</h2>
    ${message ? `<div class="notice" style="margin-bottom:12px">${esc(message)}</div>` : ""}
    <p class="small" style="margin-top:0">Ben je je telefoon kwijt? Dan log je in met je wachtwoord en een van deze codes (elke code werkt één keer). Bewaar ze op een veilige plek, bijvoorbeeld in je wachtwoordmanager. Je ziet ze maar één keer.</p>
    <div class="codes">${codes.map((c) => `<code>${esc(c)}</code>`).join("")}</div>
    <button type="button" class="btn block" id="copycodes" style="margin-top:10px">Kopieer alle codes</button>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="saved"> Ik heb deze codes veilig bewaard</label>
    <button type="button" class="btn primary block" id="cont" style="margin-top:12px" disabled>Verder</button>`));
  $("#copycodes").addEventListener("click", async () => toast((await copyText(codes.join("\n"))) ? "Codes gekopieerd" : "Kopiëren lukte niet; schrijf ze over"));
  $("#saved").addEventListener("change", (e) => { $("#cont").disabled = !e.target.checked; });
  $("#cont").addEventListener("click", onContinue);
}

/** cellarCode: eenmalige code als de aanvraag uit een eigen wijnkelder komt (#/registreren/<code>). groupToken: aanmelden via een uitnodigingslink van een groep. */
async function renderRegister(cellarCode = null, groupToken = null) {
  let cfg = { registration: false };
  try { cfg = await api("/api/auth/config"); } catch { /* geen verbinding */ }
  if (!cfg.registration) return messageScreen("Registreren kan nog niet", "Registreren is nog niet mogelijk. Probeer het later opnieuw.");
  render(authShell(`
    <h2>Account aanmaken</h2>
    <p class="small muted" style="margin-top:0">Na het aanmaken bevestig je je e-mailadres, stel je tweestapsverificatie (2FA) in en wacht je op goedkeuring door de beheerder.</p>
    ${cellarCode ? '<div class="notice small" style="margin-bottom:12px">Je vraagt een eigen proefnotitieomgeving aan vanuit je wijnkelder. Na goedkeuring kun je die twee koppelen. Heb je hier al een account? Neem dan contact op met de beheerder.</div>' : ""}
    ${groupToken ? '<div class="notice small" style="margin-bottom:12px">Na goedkeuring ben je meteen lid van de groep waarvoor je bent uitgenodigd.</div>' : ""}
    <form id="regform" class="stack" autocomplete="on">
      ${field("Voornaam", '<input type="text" name="first_name" maxlength="40" autocomplete="given-name" required>', "In de app zien anderen alleen je voornaam.")}
      ${field("Achternaam", '<input type="text" name="last_name" maxlength="60" autocomplete="family-name" required>', "Alleen zichtbaar voor de beheerder, om je aanmelding te kunnen goedkeuren.")}
      ${field("E-mailadres", '<input type="email" name="email" autocomplete="email" required>')}
      ${field("Wachtwoord", '<input type="password" name="password" minlength="12" autocomplete="new-password" required>', "Minimaal 12 tekens; een zin van een paar woorden is sterk én makkelijk te onthouden. Gebruik een wachtwoord dat je nergens anders gebruikt.")}
      ${field("Herhaal wachtwoord", '<input type="password" name="again" autocomplete="new-password" required>')}
      <p class="small muted" style="margin:0">We bewaren je voor- en achternaam, e-mailadres en je proefnotities, en gebruiken je e-mailadres alleen voor deze app. Je kunt je account altijd zelf verwijderen (Profiel). Lees de <a href="#/privacy">privacyverklaring</a>.</p>
      ${authError()}
      <button class="btn primary block" type="submit">Account aanmaken</button>
    </form>
    <p class="small" style="margin:14px 0 0"><a href="${groupToken ? `#/uitnodiging/${esc(groupToken)}/inloggen` : "#/"}">Ik heb al een account</a></p>`));
  const form = $("#regform");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (d.password.length < 12) return showAuthError("Kies een wachtwoord van minimaal 12 tekens.");
    if (d.password !== d.again) return showAuthError("De wachtwoorden zijn niet gelijk.");
    const btn = form.querySelector("button[type=submit]");
    busyButton(btn, true);
    try {
      const res = await api("/api/auth/register", { method: "POST", body: { first_name: d.first_name, last_name: d.last_name, email: d.email, password: d.password, ...(cellarCode ? { cellar_code: cellarCode } : {}), ...(groupToken ? { group_token: groupToken } : {}) } });
      messageScreen("Kijk in je mail", `${res.message} Open de link in die mail om verder te gaan.`);
    } catch (err) {
      showAuthError(err.message);
      busyButton(btn, false);
    }
  });
}

async function renderVerifyEmail(token) {
  render(authShell('<div class="loading"><div class="spinner dark"></div></div>'));
  try {
    const res = await api("/api/auth/verify-email", { method: "POST", body: { token } });
    if (state.token) messageScreen("E-mailadres bevestigd", `${res.message} Ga terug naar de app om verder te gaan.`, "#/", "Verder");
    else messageScreen("E-mailadres bevestigd", `${res.message} Log in om tweestapsverificatie (2FA) in te stellen.`);
  } catch (err) {
    messageScreen("Bevestigen lukte niet", err.message, "#/", "Terug");
  }
}

function renderForgot() {
  render(authShell(`
    <h2>Wachtwoord vergeten</h2>
    <form id="forgotform" class="stack">
      ${field("E-mailadres", '<input type="email" name="email" autocomplete="username" required>')}
      ${authError()}
      <button class="btn primary block" type="submit">Stuur herstellink</button>
    </form>
    <p class="small" style="margin:14px 0 0"><a href="#/">Terug naar inloggen</a></p>`));
  const form = $("#forgotform");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/auth/forgot", { method: "POST", body: { email: new FormData(form).get("email") } });
      messageScreen("Kijk in je mail", res.message);
    } catch (err) { showAuthError(err.message); }
  });
}

function renderResetPassword(token) {
  render(authShell(`
    <h2>Nieuw wachtwoord</h2>
    <form id="resetform" class="stack">
      ${field("Nieuw wachtwoord", '<input type="password" name="password" minlength="12" autocomplete="new-password" required>', "Minimaal 12 tekens.")}
      ${field("Herhaal", '<input type="password" name="again" autocomplete="new-password" required>')}
      ${authError()}
      <button class="btn primary block" type="submit">Opslaan</button>
    </form>`));
  const form = $("#resetform");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (d.password !== d.again) return showAuthError("De wachtwoorden zijn niet gelijk.");
    try {
      const res = await api("/api/auth/reset", { method: "POST", body: { token, password: d.password } });
      logout();
      messageScreen("Wachtwoord gewijzigd", res.message);
    } catch (err) { showAuthError(err.message); }
  });
}

/** Overstaplink van de beheerder (pincode kwijt): direct e-mailadres en wachtwoord instellen, zonder pincode. */
function renderUpgradeLink(token) {
  const other = state.token && state.user?.name ? `<div class="notice warn">Je bent op dit apparaat ingelogd als ${esc(state.user.name)}. Ga je verder, dan word je hier uitgelogd.</div>` : "";
  render(authShell(`
    <h2>Overstappen op inloggen met wachtwoord</h2>
    ${other}
    <p class="small" style="margin:0 0 12px">Kies je e-mailadres en een wachtwoord. Daarna bevestig je je e-mailadres en stel je de extra inlogcode (2FA) in. Je pincode heb je niet meer nodig.</p>
    <form id="ulform" class="stack" autocomplete="on">
      ${field("E-mailadres", '<input type="email" name="email" autocomplete="username" required>')}
      ${field("Nieuw wachtwoord", '<input type="password" name="password" minlength="12" autocomplete="new-password" required>', "Minimaal 12 tekens; een zin van een paar woorden werkt goed. Gebruik een wachtwoord dat je nergens anders gebruikt.")}
      ${field("Herhaal wachtwoord", '<input type="password" name="again" autocomplete="new-password" required>')}
      ${authError()}
      <button class="btn primary block" type="submit">Opslaan en bevestigingsmail sturen</button>
    </form>`));
  const form = $("#ulform");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (d.password !== d.again) return showAuthError("De wachtwoorden zijn niet gelijk.");
    const btn = form.querySelector("button[type=submit]");
    busyButton(btn, true);
    try {
      const res = await api("/api/auth/upgrade-link", { method: "POST", body: { token, email: d.email, password: d.password } });
      logout({ quiet: true }); // een andere sessie op dit apparaat (en wat daarbij in het geheugen staat) opruimen
      setSession(res.token, res.user);
      location.hash = "#/";
      route();
    } catch (err) { showAuthError(err.message); busyButton(btn, false); }
  });
}

/** Angela, Dorien, Tije: verplicht overstappen van pincode naar e-mail + wachtwoord + 2FA. */
function renderUpgrade(forceForm = false) {
  const a = state.user.account || {};
  const header = `<div class="notice" style="margin-bottom:14px">De app is uitgebreid met eigen accounts voor nieuwe gebruikers. Daarom stap je over van je pincode op inloggen met <b>e-mail, wachtwoord en een tweede stap (2FA): een passkey, een code per e-mail of een code uit een app</b>. Dit doe je één keer; daarna werkt je pincode niet meer.</div>`;
  const logoutLink = '<button class="linkbtn small" id="uplogout" style="margin-top:16px">Uitloggen</button>';
  if (forceForm || !a.has_password || !a.email) {
    render(shell({ title: "Overstappen (1/3)", nav: false, body: `${header}
      <form id="upform" class="card stack" autocomplete="on">
        ${field("E-mailadres", `<input type="email" name="email" value="${esc(a.email || "")}" autocomplete="username" required>`)}
        ${field("Nieuw wachtwoord", '<input type="password" name="password" minlength="12" autocomplete="new-password" required>', "Minimaal 12 tekens; een zin van een paar woorden werkt goed. Gebruik een wachtwoord dat je nergens anders gebruikt.")}
        ${field("Herhaal wachtwoord", '<input type="password" name="again" autocomplete="new-password" required>')}
        ${authError()}
        <button class="btn primary block" type="submit">Opslaan en bevestigingsmail sturen</button>
      </form>${logoutLink}` }));
    const form = $("#upform");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      if (d.password !== d.again) return showAuthError("De wachtwoorden zijn niet gelijk.");
      const btn = form.querySelector("button[type=submit]");
      busyButton(btn, true);
      try {
        state.user.account = await api("/api/account/upgrade", { method: "POST", body: { email: d.email, password: d.password } });
        renderUpgrade();
      } catch (err) { showAuthError(err.message); busyButton(btn, false); }
    });
  } else if (!a.email_verified) {
    render(shell({ title: "Overstappen (2/3)", nav: false, body: `${header}
      <div class="card stack">
        <p style="margin:0">We hebben een mail gestuurd naar <b>${esc(a.email)}</b>. Open de link in die mail (24 uur geldig) en kom daarna hier terug.</p>
        <button class="btn primary block" id="upcheck">Ik heb de link geopend</button>
        <button class="btn block" id="upresend">Stuur de mail opnieuw</button>
        <button class="linkbtn small" id="upother">Ander e-mailadres gebruiken</button>
      </div>${logoutLink}` }));
    $("#upcheck").addEventListener("click", async () => {
      await loadMe().catch(() => {});
      if (state.user.account?.email_verified) renderUpgrade(); else toast("Je e-mailadres is nog niet bevestigd.");
    });
    $("#upresend").addEventListener("click", async () => {
      try { toast((await api("/api/auth/resend", { method: "POST", body: { email: a.email } })).message); } catch (err) { toast(err.message); }
    });
    $("#upother").addEventListener("click", () => renderUpgrade(true));
  } else {
    const app = () => renderTotpSetup({
      inShell: true,
      intro: "Laatste stap (3/3): stel de authenticator-app in. Daarna log je in met je e-mailadres, wachtwoord en een code uit de app.",
      setup: () => api("/api/account/2fa/setup", { method: "POST", body: {} }),
      enable: (code) => api("/api/account/2fa/enable", { method: "POST", body: { code } }),
      onDone: (r) => showRecoveryCodes(r.recovery_codes, "Je bent overgestapt. Je pincode werkt niet meer; je bent op je andere apparaten uitgelogd.", () => {
        setSession(r.token, state.user);
        location.hash = "#/";
        route();
      }),
    });
    renderMfaChoice({
      inShell: true,
      intro: "Laatste stap (3/3): kies hoe je bij het inloggen op een nieuw apparaat bevestigt dat jij het bent.",
      onPasskey: async () => passkeyDone(await addPasskey("/api/account/passkeys")),
      onApp: app,
      onEmail: a.email_mfa_allowed && (async () => {
        const r = await api("/api/account/2fa/email", { method: "POST", body: {} });
        setSession(r.token, state.user);
        toast("Je bent overgestapt. Je pincode werkt niet meer.");
        location.hash = "#/";
        route();
      }),
    });
    return;
  }
  $("#uplogout")?.addEventListener("click", () => logout());
}

// ---------- groepen ----------
function applySpaces(res) {
  Object.assign(state.user, { spaces: res.spaces, invites: res.invites, people: res.people });
  store.set("wijn_user", JSON.stringify(state.user));
  state.wines = null;
}

const inviteText = (g) => `Ik nodig je uit voor de groep "${g.name}" in Wijnproefnotities. Open de link om lid te worden:`;
/** Elk lid deelt de link; intrekken en uitnodigen op e-mailadres kan alleen de maker (owner). */
function groupInvite(g, owner) {
  const id = esc(g.id);
  const link = g.link ? `
      <p class="small muted" style="margin:4px 0 0">Wie de link opent, kan lid worden. Geldig tot en met ${esc(fmtDate(g.link.expires_at))}.</p>
      <div class="btn-row"><a class="btn whatsapp" href="https://wa.me/?text=${esc(encodeURIComponent(`${inviteText(g)}\n${g.link.url}`))}" target="_blank" rel="noopener">${icons.whatsapp} WhatsApp</a>
        <button type="button" class="btn" data-linkcopy="${id}">Link kopiëren</button></div>
      <div style="display:flex;gap:16px;flex-wrap:wrap">${navigator.share ? `<button type="button" class="linkbtn small" data-linkshare="${id}">Delen via een andere app</button>` : ""}${owner ? `<button type="button" class="linkbtn small" data-linkrevoke="${id}">Link intrekken</button>` : ""}</div>` : `
      <p class="small muted" style="margin:4px 0 0">Stuur een link via WhatsApp of een andere app. Hij is 7 dagen geldig, ook voor mensen die nog geen account hebben.</p>
      <button type="button" class="btn primary" data-linkcreate="${id}">Uitnodigingslink maken</button>`;
  return `<div class="stack group-invite"><b>Uitnodigen</b>${link}${owner ? `
      <form class="invite-form" data-invite="${id}"><input type="email" name="email" placeholder="Of op e-mailadres" aria-label="E-mailadres van een gebruiker" required><button class="btn" type="submit">Uitnodigen</button></form>
      <p class="small muted" style="margin:6px 0 0">Op e-mailadres kan alleen bij wie al een goedgekeurd account heeft.</p>` : ""}</div>`;
}

/** Uitnodigingslink van een groep (#/uitnodiging/<code>): ingelogd lid worden, anders eerst inloggen of een account aanmaken. */
async function renderInviteLink(token) {
  const current = routeGuard();
  render(authShell('<div class="loading"><div class="spinner dark"></div></div>'));
  let g;
  try { g = await api("/api/auth/group-link", { method: "POST", body: { token } }); } catch (err) {
    if (current()) messageScreen(err.code === "link_invalid" ? "Deze link werkt niet meer" : "Dat lukte niet", err.message, "#/", state.token ? "Naar mijn proefnotities" : "Naar inloggen");
    return;
  }
  if (!current()) return;
  const base = `#/uitnodiging/${esc(token)}`;
  render(authShell(`
    <h2>Uitnodiging voor ${esc(g.name)}</h2>
    <p>Je bent uitgenodigd voor deze groep van ${esc(g.owner_name)} in Wijnproefnotities. Leden zien elkaars flessen en notities in de groep en kunnen samen proeven. Wat je privé houdt, blijft privé.</p>
    ${state.token ? `<div class="stack"><p class="small muted" style="margin:0">Je bent ingelogd als ${esc(state.user.name)}.</p>${authError()}
      <button type="button" class="btn primary block" id="joingroup">Lid worden</button><a class="btn block" href="#/">Nu niet</a></div>`
    : `<div class="stack"><a class="btn primary block" href="${base}/inloggen">Ik heb al een account</a><a class="btn block" href="${base}/registreren">Account aanmaken</a>
      <p class="small muted" style="margin:10px 0 0">Een nieuw account wordt eerst goedgekeurd door de beheerder. Daarna ben je meteen lid.</p></div>`}`));
  $("#joingroup")?.addEventListener("click", async (e) => {
    busyButton(e.currentTarget, true);
    try {
      const res = await api("/api/spaces/join", { method: "POST", body: { token } });
      applySpaces(res);
      toast(`Je bent lid van ${res.joined}`);
      location.hash = "#/groepen";
    } catch (err) { showAuthError(err.message); busyButton($("#joingroup"), false); }
  });
}

async function renderGroups() {
  const current = routeGuard();
  await loadMe().catch(() => {});
  if (!current()) return;
  const me = state.user.id;
  const invites = state.user.invites || [];
  const groups = mySpaceList().filter((s) => s.kind === "group");
  render(shell({
    title: "Groepen", back: "#/profiel", active: "profile",
    body: `
    <p class="muted small" style="margin-top:0">In je <b>privé-omgeving</b> ziet alleen jij je flessen en notities. In een <b>groep</b> zien alle leden elkaars flessen en kunnen ze samen notities maken.</p>
    ${invites.length ? `<div class="section-title">Uitnodigingen</div><div class="stack">${invites.map((i) => `
      <div class="card"><b>${esc(i.name)}</b><div class="small muted">Uitgenodigd door ${esc(i.invited_by_name || i.owner_name)}</div>
        <div class="btn-row" style="margin-top:10px"><button class="btn primary" data-accept="${esc(i.id)}">Accepteren</button><button class="btn" data-decline="${esc(i.id)}">Weigeren</button></div></div>`).join("")}</div>` : ""}
    <div class="section-title">Mijn groepen</div>
    ${groups.length ? `<div class="stack">${groups.map((g) => {
      const owner = g.owner_id === me;
      return `<div class="card group-card">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><h3 style="margin:0">${esc(g.name)}</h3>${owner ? '<span class="lock-badge">maker</span>' : ""}</div>
        <ul class="members">${g.members.map((m) => `<li>${avatarNamed(m.id, m.name)} ${esc(m.name)}${m.status === "invited" ? ' <i class="muted small">(uitgenodigd)</i>' : ""}${m.role === "owner" ? ' <i class="muted small">(maker)</i>' : ""}
          ${owner && m.id !== me ? `<button class="linkbtn small" data-remove="${esc(g.id)}|${esc(m.id)}" aria-label="Verwijder ${esc(m.name)}">verwijderen</button>` : ""}</li>`).join("")}</ul>
        ${groupInvite(g, owner)}
        ${owner ? `<div class="btn-row" style="margin-top:10px"><button class="btn" data-rename="${esc(g.id)}">Naam wijzigen</button>${g.id !== "adt" ? `<button class="btn danger" data-delete="${esc(g.id)}">Groep verwijderen</button>` : ""}</div>`
          : `<button class="btn danger block" style="margin-top:10px" data-leave="${esc(g.id)}">Groep verlaten</button>`}
      </div>`;
    }).join("")}</div>` : '<p class="muted">Je zit nog niet in een groep.</p>'}
    <div class="section-title">Nieuwe groep</div>
    <form class="card stack" id="newgroup">${field("Naam van de groep", '<input type="text" name="name" maxlength="50" placeholder="bijv. Wijnclub vrijdag" required>')}
      <button class="btn primary" type="submit">Groep aanmaken</button></form>`,
  }));
  const act = async (fn, okMsg) => {
    try { applySpaces(await fn()); if (okMsg) toast(okMsg); if (current()) renderGroups(); } catch (err) { toast(err.message); }
  };
  $$("[data-accept]").forEach((b) => b.addEventListener("click", () => act(() => api(`/api/spaces/${encodeURIComponent(b.dataset.accept)}/accept`, { method: "POST", body: {} }), "Je bent lid van de groep")));
  $$("[data-decline]").forEach((b) => b.addEventListener("click", () => act(() => api(`/api/spaces/${encodeURIComponent(b.dataset.decline)}/decline`, { method: "POST", body: {} }))));
  $$("[data-leave]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm(`Deze groep verlaten?\n\nJe eigen flessen waar alleen jij een notitie bij hebt, gaan mee naar je privé-omgeving. Flessen waar anderen ook bij hebben geproefd, en je notities bij flessen van anderen, blijven in de groep; verwijder die eerst als je dat niet wilt.\n\nDaarna zie je de flessen en notities van de groep niet meer.${spaceById(b.dataset.leave)?.link ? " De uitnodigingslink van de groep vervalt." : ""}`)) return;
    try {
      const res = await api(`/api/spaces/${encodeURIComponent(b.dataset.leave)}/leave`, { method: "POST", body: {} });
      applySpaces(res);
      toast(res.moved ? `Groep verlaten. ${res.moved === 1 ? "1 fles ging" : `${res.moved} flessen gingen`} mee naar je privé-omgeving.` : "Groep verlaten.");
      if (current()) renderGroups();
    } catch (err) { toast(err.message); }
  }));
  $$("[data-remove]").forEach((b) => b.addEventListener("click", () => {
    const [sid, uid] = b.dataset.remove.split("|");
    if (confirm(`${userName(uid) === "Onbekend" ? "Dit lid" : userName(uid)} uit de groep verwijderen? Flessen van dit lid waar alleen dit lid een notitie bij heeft, gaan mee naar diens privé-omgeving.${spaceById(sid)?.link ? " De uitnodigingslink van de groep vervalt." : ""}`)) act(() => api(`/api/spaces/${encodeURIComponent(sid)}/members/${encodeURIComponent(uid)}`, { method: "DELETE" }));
  }));
  $$("[data-rename]").forEach((b) => b.addEventListener("click", () => {
    const name = prompt("Nieuwe naam van de groep", spaceById(b.dataset.rename)?.name || "");
    if (name) act(() => api(`/api/spaces/${encodeURIComponent(b.dataset.rename)}`, { method: "PUT", body: { name } }));
  }));
  $$("[data-delete]").forEach((b) => b.addEventListener("click", () => { if (confirm("Deze groep verwijderen? Dit kan alleen als er geen flessen meer in staan.")) act(() => api(`/api/spaces/${encodeURIComponent(b.dataset.delete)}`, { method: "DELETE" }), "Groep verwijderd"); }));
  $$("[data-linkcreate]").forEach((b) => b.addEventListener("click", () => act(() => api(`/api/spaces/${encodeURIComponent(b.dataset.linkcreate)}/link`, { method: "POST", body: {} }))));
  $$("[data-linkcopy]").forEach((b) => b.addEventListener("click", async () => {
    const { url } = spaceById(b.dataset.linkcopy).link;
    toast((await copyText(url)) ? "Link gekopieerd" : url);
  }));
  $$("[data-linkshare]").forEach((b) => b.addEventListener("click", () => {
    const g = spaceById(b.dataset.linkshare);
    navigator.share({ title: "Wijnproefnotities", text: inviteText(g), url: g.link.url }).catch(() => {});
  }));
  $$("[data-linkrevoke]").forEach((b) => b.addEventListener("click", () => {
    if (confirm("De uitnodigingslink intrekken? Wie hem al heeft, kan er dan niets meer mee, en wie zich via de link heeft aangemeld maar nog niet is goedgekeurd, wordt geen lid van de groep. Je kunt daarna een nieuwe link maken.")) act(() => api(`/api/spaces/${encodeURIComponent(b.dataset.linkrevoke)}/link`, { method: "DELETE" }), "Link ingetrokken");
  }));
  $$("[data-invite]").forEach((f) => f.addEventListener("submit", (e) => {
    e.preventDefault();
    act(() => api(`/api/spaces/${encodeURIComponent(f.dataset.invite)}/invite`, { method: "POST", body: { email: new FormData(f).get("email") } }), "Uitnodiging verstuurd");
  }));
  $("#newgroup").addEventListener("submit", (e) => {
    e.preventDefault();
    act(() => api("/api/spaces", { method: "POST", body: { name: new FormData(e.target).get("name") } }), "Groep aangemaakt");
  });
}

// ---------- beheer (alleen Tije) ----------
const STATUS_NL = {
  pending_email: "wacht op bevestiging e-mail", pending_2fa: "stelt 2FA in", pending_approval: "wacht op goedkeuring",
  active: "actief", disabled: "geblokkeerd", rejected: "afgewezen",
};
async function renderAdmin() {
  if (state.user.role !== "admin") { location.hash = "#/profiel"; return; }
  if (!state.user.mfa) {
    render(shell({ title: "Beheer", back: "#/profiel", active: "profile", body: '<div class="notice">Beheer kan alleen als je bent ingelogd met e-mail, wachtwoord en 2FA.</div>' }));
    return;
  }
  render(shell({ title: "Beheer", back: "#/profiel", active: "profile", body: '<div class="loading"><div class="spinner dark"></div></div>' }));
  const current = routeGuard();
  let users;
  let cellar = { users: {}, error: null };
  try {
    [users, cellar] = await Promise.all([
      api("/api/admin/users"),
      api("/api/admin/cellar").catch((e) => ({ users: {}, error: e.message })), // wijnkelder onbereikbaar: rest van Beheer werkt
    ]);
  } catch (e) {
    if (!current()) return; // inmiddels een ander scherm: niets tonen
    if (e.code === "reauth_required") return renderAdminReauth(e.message);
    return toast(e.message);
  }
  if (!current()) return;
  const CELLAR_NL = { invited: "uitgenodigd, nog niet geregistreerd", active: "eigen wijnkelder actief", disabled: "wijnkelder uitgeschakeld" };
  const cellarBlock = (u) => {
    if (u.status !== "active") return "";
    const c = cellar.users?.[u.id];
    if (c?.household) return `<div class="small muted" style="margin-top:8px">Wijnkelder: gedeelde kelder${c.linked ? " · gekoppeld" : " · nog niet gekoppeld"}</div>`;
    if (u.id === state.user.id) return "";
    if (!c?.granted) {
      return `<div class="small" style="margin-top:8px">Wijnkelder: geen toegang
        <button type="button" class="linkbtn small" data-cellargrant="${esc(u.id)}" data-name="${esc(u.name)}">eigen wijnkelder geven</button></div>`;
    }
    const st = c.cellar ? CELLAR_NL[c.cellar] || c.cellar : (cellar.error ? "status onbekend" : "uitnodiging verlopen");
    const again = c.cellar !== "active" && c.cellar !== "disabled"
      ? ` <button type="button" class="linkbtn small" data-cellargrant="${esc(u.id)}" data-name="${esc(u.name)}">nieuwe uitnodiging</button>` : "";
    return `<div class="small" style="margin-top:8px">Wijnkelder: ${esc(st)}${c.linked ? " · gekoppeld" : ""}${again}
      <button type="button" class="linkbtn small" data-cellarrevoke="${esc(u.id)}" data-name="${esc(u.name)}">toegang intrekken</button></div>`;
  };
  const card = (u) => {
    const btns = [];
    if (u.status === "pending_approval") btns.push(["approve", "Goedkeuren", "primary"], ["reject", "Afwijzen", "danger"]);
    else if (u.status === "pending_email" || u.status === "pending_2fa") btns.push(["reject", "Verwijderen", "danger"]);
    else if (u.status === "active" && u.id !== state.user.id) btns.push(["disable", "Blokkeren", "danger"]);
    else if (u.status === "disabled") btns.push(["enable", "Deblokkeren", ""]);
    if (u.mfa_method && u.status !== "pending_approval") btns.push(["reset_2fa", "2FA opnieuw laten instellen", ""]);
    if ((u.status === "active" || u.status === "disabled") && u.role !== "admin") btns.push(["delete", "Account verwijderen", "danger"]);
    const upgradeBtn = u.needs_upgrade && u.status === "active" && u.id !== state.user.id
      ? `<button class="btn" data-uplink="${esc(u.id)}" data-name="${esc(u.name)}">Overstaplink maken</button>` : "";
    return `<div class="card">
      <div style="display:flex;gap:10px;align-items:center">${avatarNamed(u.id, u.name)}<div style="flex:1;min-width:0"><b>${esc([u.name, u.last_name].filter(Boolean).join(" "))}</b>${u.legacy ? ' <span class="lock-badge">oorspronkelijk</span>' : ""}${u.role === "admin" ? ' <span class="lock-badge">beheerder</span>' : ""}
        <div class="small muted" style="overflow-wrap:anywhere">${esc(u.email || "nog geen e-mailadres")} · ${esc(STATUS_NL[u.status] || u.status)} · 2FA: ${MFA_NL[u.mfa_method] || "uit"}</div>
        <div class="small muted">Aangemeld ${u.created_at ? esc(fmtDate(u.created_at)) : "—"}</div></div></div>
      ${u.cellar_request ? `<div class="notice small" style="margin-top:8px">Aangevraagd vanuit de eigen wijnkelder van <b>${esc(u.cellar_request)}</b></div>` : ""}
      ${u.group_request ? `<div class="notice small" style="margin-top:8px">Uitgenodigd voor de groep <b>${esc(u.group_request)}</b> van <b>${esc(u.group_request_by)}</b>; wordt na goedkeuring lid</div>` : ""}
      ${limitsBlock(u)}
      ${cellarBlock(u)}
      ${btns.length || upgradeBtn ? `<div class="btn-row" style="margin-top:10px">${upgradeBtn}${btns.map(([a, l, c]) => `<button class="btn ${c}" data-act="${a}" data-id="${esc(u.id)}" data-name="${esc(u.name)}" data-cellar="${esc(u.cellar_request || "")}">${l}</button>`).join("")}</div>` : ""}
      <div data-uplinkbox="${esc(u.id)}"></div>
    </div>`;
  };
  const limTxt = (v, def) => (v == null ? `${def} (standaard)` : v < 0 ? "onbeperkt" : String(v));
  const limitsBlock = (u) => {
    if (u.legacy) return '<div class="small muted" style="margin-top:8px">Proefnotities: altijd onbeperkt</div>';
    const unl = u.entry_day_limit === -1 && u.entry_week_limit === -1;
    const val = (v) => (v != null && v >= 0 ? String(v) : "");
    return `<div class="small" style="margin-top:8px">Proefnotities: vandaag ${u.entries_today}, afgelopen 7 dagen ${u.entries_week}<br>
        Limiet: ${limTxt(u.entry_day_limit, ENTRY_DEFAULTS.day)} per dag · ${limTxt(u.entry_week_limit, ENTRY_DEFAULTS.week)} per 7 dagen
        <button type="button" class="linkbtn small" data-limits="${esc(u.id)}">aanpassen</button></div>
      <form class="stack hidden limits-form" data-limform="${esc(u.id)}" style="margin-top:10px">
        <div class="limits-row">
          ${field("Per dag", `<input type="number" name="day" min="0" max="1000" inputmode="numeric" placeholder="${ENTRY_DEFAULTS.day}" value="${val(u.entry_day_limit)}">`)}
          ${field("Per 7 dagen", `<input type="number" name="week" min="0" max="1000" inputmode="numeric" placeholder="${ENTRY_DEFAULTS.week}" value="${val(u.entry_week_limit)}">`)}
        </div>
        <label class="check"><input type="checkbox" name="unlimited" ${unl ? "checked" : ""}> Onbeperkt</label>
        <p class="small muted" style="margin:0">Leeg = standaard (${ENTRY_DEFAULTS.day} per dag, ${ENTRY_DEFAULTS.week} per 7 dagen). 0 = geen nieuwe proefnotities.</p>
        <button class="btn primary" type="submit">Limiet opslaan</button>
      </form>`;
  };
  const sections = [
    ["Wacht op goedkeuring", users.filter((u) => u.status === "pending_approval")],
    ["Nog bezig met aanmelden", users.filter((u) => u.status === "pending_email" || u.status === "pending_2fa")],
    ["Actief", users.filter((u) => u.status === "active")],
    ["Geblokkeerd", users.filter((u) => u.status === "disabled")],
  ];
  render(shell({
    title: "Beheer", back: "#/profiel", active: "profile",
    body: (cellar.error ? `<div class="notice small">Wijnkelder: ${esc(cellar.error)}</div>` : "")
      + sections.map(([t, list]) => `<div class="section-title">${t} (${list.length})</div>${list.length ? `<div class="stack">${list.map(card).join("")}</div>` : '<p class="muted small">Geen.</p>'}`).join("")
      + '<div class="section-title">Demo</div><div class="card stack" id="demoadmin"><div class="loading"><div class="spinner dark"></div></div></div>',
  }));
  drawDemoAdmin();
  const confirmText = {
    approve: (n, cellar) => `${n} goedkeuren? ${n} krijgt dan een eigen privé-omgeving en een mail.${cellar ? ` ${n} mag dit account daarna koppelen met de eigen wijnkelder van ${cellar}.` : ""}`,
    reject: (n) => `De aanmelding van ${n} verwijderen?`,
    disable: (n) => `${n} blokkeren? ${n} wordt overal uitgelogd en kan niet meer inloggen.`,
    enable: (n) => `${n} deblokkeren?`,
    reset_2fa: (n) => `2FA van ${n} uitzetten? ${n} stelt bij de volgende keer inloggen 2FA opnieuw in; daarvoor is dan alleen het wachtwoord nodig. Doe dit alleen als je (bijvoorbeeld telefonisch) zeker weet dat het verzoek van ${n} zelf komt.`,
    delete: (n) => `Het account van ${n} definitief verwijderen, met de privé-omgeving en alle notities van ${n}? Dit kan niet ongedaan worden gemaakt.`,
  };
  $$("[data-limits]").forEach((b) => b.addEventListener("click", () => $(`[data-limform="${CSS.escape(b.dataset.limits)}"]`).classList.toggle("hidden")));
  $$("[data-limform]").forEach((f) => {
    const unl = f.querySelector("[name=unlimited]");
    const sync = () => f.querySelectorAll("input[type=number]").forEach((i) => { i.disabled = unl.checked; });
    unl.addEventListener("change", sync);
    sync();
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      const num = (v) => (v === undefined || v === "" ? null : Number(v));
      const body = unl.checked ? { day: -1, week: -1 } : { day: num(d.day), week: num(d.week) };
      try {
        await api(`/api/admin/users/${encodeURIComponent(f.dataset.limform)}/limits`, { method: "POST", body });
        toast("Limiet opgeslagen");
        if (current()) renderAdmin();
      } catch (err) { toast(err.message); }
    });
  });
  $$("[data-uplink]").forEach((b) => b.addEventListener("click", async () => {
    const n = b.dataset.name;
    if (!confirm(`Overstaplink maken voor ${n}? Met deze link stelt ${n} zonder pincode een e-mailadres en wachtwoord in. Wie de link heeft, kan dat ook: stuur hem alleen aan ${n} zelf. De link is 2 dagen geldig en werkt één keer; een eerdere link vervalt.`)) return;
    try {
      const r = await api(`/api/admin/users/${encodeURIComponent(b.dataset.uplink)}/upgrade_link`, { method: "POST", body: {} });
      const box = $(`[data-uplinkbox="${CSS.escape(b.dataset.uplink)}"]`);
      box.innerHTML = `<div class="notice stack" style="margin-top:10px">
        <div class="small">Overstaplink voor ${esc(n)}, geldig tot ${esc(new Date(r.expires_at).toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short" }))}:</div>
        <input type="text" readonly value="${esc(r.link)}" aria-label="Overstaplink">
        <div class="btn-row"><button class="btn primary" type="button" data-copy>Kopiëren</button>${navigator.share ? '<button class="btn" type="button" data-share>Delen</button>' : ""}</div>
      </div>`;
      box.querySelector("input").addEventListener("focus", (ev) => ev.target.select());
      box.querySelector("[data-copy]").addEventListener("click", async () => toast((await copyText(r.link)) ? "Link gekopieerd" : "Kopiëren lukte niet; selecteer de link en kopieer hem zelf."));
      box.querySelector("[data-share]")?.addEventListener("click", () => navigator.share({ title: "Wijnproefnotities", text: `Hoi ${n}, met deze link stap je over op inloggen met e-mail en wachtwoord:`, url: r.link }).catch(() => {}));
    } catch (err) {
      if (err.code === "reauth_required" && current()) renderAdminReauth(err.message); else toast(err.message);
    }
  }));
  $$("[data-cellargrant]").forEach((b) => b.addEventListener("click", async () => {
    const n = b.dataset.name;
    if (!confirm(`${n} een eigen wijnkelder geven? ${n} krijgt een uitnodiging per e-mail (48 uur geldig) voor een volledig eigen, lege wijnkelder: dezelfde functies als jij, maar niets gedeeld met jullie kelder. Na registratie koppelt ${n} hem via Profiel; alleen dit account kan dat. Een eerdere, ongebruikte uitnodiging vervalt.`)) return;
    try {
      const r = await api(`/api/admin/users/${encodeURIComponent(b.dataset.cellargrant)}/cellar`, { method: "POST", body: {} });
      const box = $(`[data-uplinkbox="${CSS.escape(b.dataset.cellargrant)}"]`);
      box.innerHTML = `<div class="notice stack" style="margin-top:10px">
        <div class="small">${r.emailed ? `Uitnodiging gemaild naar ${esc(n)}.` : `De e-mail is niet verstuurd; stuur deze link zelf alleen aan ${esc(n)}.`} Geldig ${esc(String(r.expires_in_hours))} uur, één keer te gebruiken:</div>
        <input type="text" readonly value="${esc(r.invite_url)}" aria-label="Uitnodiging wijnkelder">
        <div class="btn-row"><button class="btn primary" type="button" data-copy>Kopiëren</button></div>
      </div>`;
      box.querySelector("input").addEventListener("focus", (ev) => ev.target.select());
      box.querySelector("[data-copy]").addEventListener("click", async () => toast((await copyText(r.invite_url)) ? "Link gekopieerd" : "Kopiëren lukte niet; selecteer de link en kopieer hem zelf."));
    } catch (err) {
      if (err.code === "reauth_required" && current()) renderAdminReauth(err.message); else toast(err.message);
    }
  }));
  $$("[data-cellarrevoke]").forEach((b) => b.addEventListener("click", async () => {
    const n = b.dataset.name;
    if (!confirm(`De wijnkelder-toegang van ${n} intrekken? De koppeling wordt verbroken en ${n} kan niet opnieuw koppelen. De wijnkelder zelf blijft bestaan; uitschakelen doe je in de wijnkelder onder Beheer → Eigen wijnkelders.`)) return;
    try {
      await api(`/api/admin/users/${encodeURIComponent(b.dataset.cellarrevoke)}/cellar`, { method: "DELETE" });
      toast("Toegang ingetrokken");
      if (current()) renderAdmin();
    } catch (err) {
      if (err.code === "reauth_required" && current()) renderAdminReauth(err.message); else toast(err.message);
    }
  }));
  $$("[data-act]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm(confirmText[b.dataset.act](b.dataset.name, b.dataset.cellar))) return;
    try {
      await api(`/api/admin/users/${encodeURIComponent(b.dataset.id)}/${b.dataset.act}`, { method: "POST", body: {} });
      toast("Gedaan");
      if (current()) renderAdmin();
    } catch (err) {
      if (err.code === "reauth_required" && current()) renderAdminReauth(err.message); else toast(err.message);
    }
  }));
}

// ---------- demo ----------
/** Naar een scherm met een volledig verse app, zodat gegevens van de demo en een eigen account nooit door elkaar lopen. */
function restart(hash) {
  history.replaceState(null, "", hash);
  location.reload();
}
function leaveDemo(hash) {
  let own = null;
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith("wijn_")) sessionStorage.removeItem(k);
    own = localStorage.getItem("wijn_token");
  } catch { /* privé-modus */ }
  restart(hash || (own ? "#/" : "#/demo"));
}
document.addEventListener("click", (e) => { if (e.target.closest?.("[data-demo-leave]")) leaveDemo(); });

/** Openbaar: rondkijken met de pincode die je van de beheerder kreeg (ook als je op dit apparaat al een eigen login hebt). */
async function renderDemoLogin() {
  const current = routeGuard();
  const closed = (msg) => render(authShell(`<h2>Demo</h2><p role="alert">${esc(msg)}</p><a class="btn block" href="#/">Naar inloggen</a>`));
  render(authShell('<div class="loading"><div class="spinner dark"></div></div>'));
  let open;
  try { ({ open } = await api("/api/demo/status")); } catch (e) { if (current()) closed(e.message); return; }
  if (!current()) return;
  if (!open) return closed("De demo is op dit moment gesloten. Vraag degene van wie je de link kreeg om hem open te zetten.");
  render(authShell(`
    <h2>Demo</h2>
    <p style="margin-top:0">Kijk rond in verzonnen proefnotities. Vul de pincode in die je hebt gekregen.</p>
    <form id="demoform" class="stack">
      ${field("Pincode", '<input type="text" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required class="pininput">')}
      ${authError()}
      <button class="btn primary block" type="submit">Demo bekijken</button>
    </form>`));
  const form = $("#demoform");
  form.pin.focus();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    showAuthError("");
    busyButton(btn, true);
    try {
      const { token } = await api("/api/demo/login", { method: "POST", body: { pin: form.pin.value } });
      sessionStorage.setItem("wijn_token", token);
      sessionStorage.setItem("wijn_demo", "1");
      restart("#/");
    } catch (err) {
      if (!current()) return;
      if (err.code === "demo_closed") return closed(err.message);
      showAuthError(err.message);
      busyButton(btn, false);
      form.pin.value = "";
      form.pin.focus();
    }
  });
}

const DEMO_STATE_NL = { never: "Nog niet geopend", open: "Open", closed: "Gesloten", expired: "Verlopen", blocked: "Geblokkeerd" };
const fmtDateTime = (ts) => new Date(ts).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" });

/** Beheer: de demo openzetten voor een aantal dagen met een pincode, de link delen en sluiten. */
async function drawDemoAdmin(demo) {
  const box = $("#demoadmin");
  if (!box) return;
  if (!demo) {
    try { demo = await api("/api/admin/demo"); } catch (e) { box.innerHTML = `<p class="small muted">${esc(e.message)}</p>`; return; }
  }
  const run = async (btn, opts, done) => {
    btn.disabled = true;
    try {
      const fresh = await api("/api/admin/demo", opts);
      toast(done);
      drawDemoAdmin(fresh);
    } catch (err) {
      btn.disabled = false;
      if (err.code === "reauth_required" && box.isConnected) renderAdminReauth(err.message); else toast(err.message);
    }
  };
  const isOpen = demo.state === "open";
  const when = isOpen ? ` tot ${fmtDateTime(demo.expires_at)}` : demo.state === "expired" ? ` op ${fmtDateTime(demo.expires_at)}` : "";
  box.innerHTML = `
    <p class="small muted" style="margin:0">Laat anderen de app zien met verzonnen wijnen en notities. Bezoekers kunnen alles bekijken en niets wijzigen. Jullie eigen gegevens zijn er niet te zien en de demo gebruikt geen AI-tegoed.</p>
    <p style="margin-bottom:0"><b>${DEMO_STATE_NL[demo.state]}</b>${esc(when)}</p>
    ${demo.state === "blocked" ? `<div class="notice warn">Er is ${demo.max_attempts} keer achter elkaar een verkeerde pincode ingevoerd. Open de demo opnieuw met een nieuwe pincode.</div>` : ""}
    ${isOpen ? `
      <p class="small muted" style="margin-bottom:0">${demo.logins} keer ingelogd${demo.last_login_at ? `, laatst ${esc(fmtDateTime(demo.last_login_at))}` : ""} · ${demo.failed} van ${demo.max_attempts} foute pogingen</p>
      ${field("Link", `<input type="text" readonly value="${esc(demo.url)}">`)}
      <div class="btn-row"><button class="btn primary" type="button" data-copy>Kopiëren</button>${navigator.share ? '<button class="btn" type="button" data-share>Delen</button>' : ""}<button class="btn danger" type="button" data-close>Demo sluiten</button></div>` : `
      <form class="stack">
        <div class="limits-row">
          ${field("Aantal dagen open", `<input type="number" name="days" min="1" max="${demo.max_days}" inputmode="numeric" value="${demo.days || 7}" required>`, `1 tot en met ${demo.max_days}`)}
          ${field("Pincode", '<input type="text" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="4 cijfers" required>', demo.state === "never" ? "4 cijfers" : "Anders dan de vorige")}
        </div>
        <p class="small muted" style="margin:0">Onthoud de pincode: hij is later niet meer op te vragen.</p>
        <button class="btn primary block" type="submit">${demo.state === "never" ? "Demo openen" : "Demo opnieuw openen"}</button>
      </form>`}`;
  $("form", box)?.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    run(e.target.querySelector("button"), { method: "POST", body: { days: Number(d.days), pin: d.pin } }, "De demo staat open");
  });
  $("[data-copy]", box)?.addEventListener("click", async () => toast((await copyText(demo.url)) ? "Link gekopieerd" : "Kopiëren lukte niet; selecteer de link en kopieer hem zelf."));
  $("[data-share]", box)?.addEventListener("click", () => navigator.share({ title: "Demo Wijnproefnotities", text: "Bekijk de demo van Wijnproefnotities. De pincode krijg je van mij.", url: demo.url }).catch(() => {}));
  $("[data-close]", box)?.addEventListener("click", (e) => {
    if (confirm("Demo sluiten? Iedereen die nu in de demo kijkt, wordt er direct uitgezet.")) run(e.currentTarget, { method: "DELETE" }, "Demo gesloten");
  });
}

// ---------- privacyverklaring (ook zonder in te loggen) ----------
async function renderPrivacy() {
  const current = routeGuard();
  let contact = null;
  try { contact = (await api("/api/auth/config")).contact_email; } catch { /* zonder verbinding: tekst zonder adres */ }
  if (!current()) return;
  const sec = (title, html) => `<h3 style="margin:18px 0 6px">${title}</h3>${html}`;
  const body = `
    <p class="muted small" style="margin-top:0">Laatst bijgewerkt: 24 december 2026</p>
    <p>Wijnproefnotities is een kleinschalige, niet-commerciële app voor het bijhouden van wijnproefnotities, beheerd door Tije (de beheerder). Hier lees je welke gegevens de app gebruikt en waarom.</p>
    ${sec("Welke gegevens", `<ul>
      <li><b>Je account</b>: voornaam, achternaam, e-mailadres, je wachtwoord (alleen als onomkeerbare hash) en je tweestapsverificatie (het geheim van de authenticator-app versleuteld; codes per e-mail en herstelcodes alleen als hash). Gebruik je een passkey, dan bewaart de app alleen de publieke sleutel, het soort apparaat en wanneer je hem het laatst gebruikte. Je vingerafdruk of gezichtsherkenning blijft op je apparaat.</li>
      <li><b>Wat je zelf invult</b>: flessen, proefnotities, foto's van etiketten, mede-proevers en namen van gasten, en eventueel waar je een wijn kocht en voor welke prijs.</li>
      <li><b>Beveiliging</b>: per dag het aantal (foute) inlogpogingen, mails en uitnodigingen, deels per netwerk (je IP-adres; bij IPv6 ingekort). Deze tellers worden na 30 dagen gewist.</li>
    </ul><p>De app houdt geen bezoekersstatistieken bij en gebruikt geen advertenties of volgcookies. Op je apparaat bewaart de app alleen je inlogsessie en je instellingen.</p>`)}
    ${sec("Wie wat ziet", `<ul>
      <li>Je <b>privé-omgeving</b> zie alleen jij.</li>
      <li>In een <b>groep</b> zien alle leden de flessen en notities van de groep; notities die je privé zet niet.</li>
      <li>Een <b>uitnodigingslink</b> voor een groep toont aan wie hem heeft de naam van de groep en de voornaam van de maker, geen leden of flessen. Meld je je via zo'n link aan, dan bewaart de app tot de goedkeuring voor welke groep dat was.</li>
      <li>Een <b>openbare deellink</b> (alleen aan te zetten door wie de fles toevoegde) is zichtbaar voor iedereen die de link heeft: de fles en de gedeelde notities, met voornamen; privé-notities nooit.</li>
      <li>Anderen zien alleen je <b>voornaam</b>. De beheerder ziet ook je achternaam, e-mailadres, de status van je account en hoeveel notities je maakt, maar niet de inhoud van je privé-omgeving.</li>
    </ul>`)}
    ${sec("Waarom", "<p>Om de app te leveren waar je om vraagt (AVG artikel 6 lid 1 onder b) en om je account en de app te beveiligen tegen misbruik (gerechtvaardigd belang, artikel 6 lid 1 onder f). Je gegevens worden niet verkocht of voor iets anders gebruikt.</p>")}
    ${sec("Diensten die de app gebruikt", `<ul>
      <li><b>Cloudflare</b>: hosting, database en opslag van foto's.</li>
      <li><b>Resend</b>: het versturen van e-mail (bevestigingslinks, inlogcodes, meldingen).</li>
      <li><b>Anthropic (Claude)</b>: alleen als je een etiket laat herkennen, gaan die foto's naar Anthropic voor de herkenning.</li>
      <li><b>Have I Been Pwned</b>: bij het kiezen van een wachtwoord gaan alleen de eerste 5 tekens van een hash ervan de deur uit, om te controleren of het wachtwoord in een bekend datalek staat; niet je wachtwoord en niet je e-mailadres.</li>
    </ul><p>Cloudflare, Resend en Anthropic zijn gevestigd in de Verenigde Staten; gegevens kunnen dus ook buiten de EU worden verwerkt. Foutmeldingen kunnen korte tijd in de logboeken van Cloudflare staan.</p>`)}
    ${sec("Hoe lang", "<p>Zolang je account bestaat. Verwijder je je account, dan worden je gegevens direct uit de database en de foto-opslag gewist; zie hieronder wat er met gedeelde flessen gebeurt. Bevestigingslinks en inlogcodes vervallen na uiterlijk 24 uur. Een aanmelding waarvan het e-mailadres nooit is bevestigd, wordt na 30 dagen gewist.</p>")}
    ${sec("Jouw rechten", `<ul>
      <li><b>Inzien en meenemen</b>: Profiel → Exporteer alles naar CSV, of vraag het de beheerder.</li>
      <li><b>Corrigeren</b>: je flessen en notities pas je zelf aan; voor je naam of e-mailadres vraag je de beheerder.</li>
      <li><b>Verwijderen</b>: Profiel → Account verwijderen. Je privé-omgeving en al je notities worden gewist. Flessen die je in een groep toevoegde en waar anderen ook een notitie bij hebben, blijven voor hen bestaan (zonder jouw notities); groepen die je maakte gaan over naar een ander lid.</li>
      <li><b>Klacht</b>: niet tevreden? Je kunt een klacht indienen bij de Autoriteit Persoonsgegevens.</li>
    </ul>`)}
    ${sec("Contact", `<p>${contact ? `Vragen of verzoeken over je gegevens: <a href="mailto:${esc(contact)}">${esc(contact)}</a>.` : "Vragen of verzoeken over je gegevens: neem contact op met de beheerder."}</p>`)}`;
  if (state.token) render(shell({ title: "Privacy", back: "#/profiel", active: "profile", body: `<div class="card privacy">${body}</div>` }));
  else render(authShell(`<h2>Privacy</h2><div class="privacy" style="text-align:left">${body}</div><a class="btn block" href="#/">Terug</a>`));
}

/** Beheer vraagt een inlog van de afgelopen 24 uur: opnieuw inloggen en daarna terug naar Beheer. */
function renderAdminReauth(message) {
  render(shell({
    title: "Beheer", back: "#/profiel", active: "profile",
    body: `<div class="notice">${esc(message)}</div>
      <button class="btn primary block" style="margin-top:14px" id="reauth">Opnieuw inloggen</button>
      <p class="small muted">Zo kan iemand die je telefoon in handen krijgt terwijl je ingelogd bent, niet aan het beheer komen.</p>`,
  }));
  $("#reauth").addEventListener("click", () => { store.set("wijn_after_login", "#/beheer"); logout(); });
}

/** Chips boven het overzicht: alles, privé, of één groep. */
function spaceChips() {
  const list = mySpaceList();
  if (list.length < 2) return "";
  const cur = spaceById(state.filters.space) ? state.filters.space : "";
  return `<div class="chips space-chips" role="group" aria-label="Omgeving">
    <button type="button" class="chip-btn" data-space="" aria-pressed="${!cur}">Alles</button>
    ${list.map((s2) => `<button type="button" class="chip-btn" data-space="${esc(s2.id)}" aria-pressed="${cur === s2.id}">${esc(spaceLabel(s2))}</button>`).join("")}
  </div>`;
}
/** Keuze bij een nieuwe fles: waar wordt hij opgeslagen? */
function spacePicker(current) {
  const list = mySpaceList();
  if (list.length < 2) return "";
  return `<div class="field" style="margin-bottom:14px"><span class="label">Opslaan in</span>
    <select id="spacepick" name="space">${list.map((s2) => `<option value="${esc(s2.id)}" ${s2.id === current ? "selected" : ""}>${esc(spaceLabel(s2))}${s2.kind === "personal" ? " (alleen jij)" : ` (${s2.members.filter((m) => m.status === "active").length} leden)`}</option>`).join("")}</select></div>`;
}

// ---------- start ----------
route();
