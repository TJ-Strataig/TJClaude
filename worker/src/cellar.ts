/**
 * Koppeling met de wijnkelder-app.
 *
 * - Gebruikers in CELLAR_USERS (angela, tije) koppelen met het gedeelde huishouden; het wijnkelderaccount moet
 *   dezelfde voornaam hebben, zodat niemand de wijnkelder van een ander aan zijn eigen account koppelt.
 * - Andere gebruikers krijgen alleen toegang als de beheerder dat geeft (cellar_grants, zie grantCellar): dan
 *   krijgen ze een uitnodiging voor een volledig eigen wijnkelder, en die kan alleen aan precies dit account worden
 *   gekoppeld (de wijnkelder geeft bij het koppelen het account terug waarvoor de uitnodiging was: external_ref).
 * - Omgekeerd kan iemand met een eigen wijnkelder daar een account in deze app aanvragen (cellar_requests). Keurt de
 *   beheerder de aanmelding goed, dan legt de wijnkelder dit account vast als external_ref en mag het koppelen.
 * - Koppelen gaat via de wijnkelder zelf: daar log je in met je eigen passkey en geef je toestemming
 *   (authorization code + PKCE). De Wijnproefnotities-server wisselt de eenmalige code in voor een toegangssleutel,
 *   die versleuteld (AES-GCM) in D1 staat en nooit naar de browser gaat.
 * - De sleutel geeft alleen toegang tot de koppel-API van de wijnkelder: kelderlijst lezen (zonder prijzen en
 *   locaties), etiketfoto's, de eigen oude proefnotities exporteren en flessen naar de historie verplaatsen.
 */
import { SessionUser } from "./auth";
import { Env, HttpError, b64urlDecode, b64urlEncode, randomId } from "./util";
import { mailReady, sendMail } from "./mail";
import { activeSpace, personalSpaceId } from "./spaces";
import { NOTE_FIELDS, NOTE_MEMBER, WINE_FIELDS, WINE_VISIBLE, clean, getWine, insertSql, isIsoDate, storePhotoBytes } from "./wines";

const CLIENT = "wijnnotities";
const REQUEST_TTL_MS = 10 * 60 * 1000;
const PHOTO_BUDGET = 20; // foto's per importverzoek (subrequest-limiet van Workers)
const NOTE_BUDGET = 10; // proefnotities per importverzoek (tot 3 databasevragen per notitie; D1 staat er op het gratis plan 50 per verzoek toe)
const SYNC_WRITES = 30; // bijgewerkte wijnen per synchronisatieverzoek (querylimiet van D1)
const PHOTO_PARALLEL = 5; // gelijktijdige foto-ophaalacties (Workers: hooguit 6 open verbindingen)
const SHARED_SPACE = "adt"; // groep van Angela, Dorien en Tije (migratie 0008)
const enc = new TextEncoder();

// Wijnkelder-typen → Wijnproefnotities-typen.
const TYPE_MAP: Record<string, string> = {
  rood: "rood", wit: "wit", rose: "rosé", mousserend: "mousserend", oranje: "oranje", dessert: "dessert", versterkt: "versterkt", port: "versterkt",
};

export interface CellarWine {
  id: string;
  name: string;
  producer: string | null;
  vintage: number | null;
  type: string | null;
  country: string | null;
  region: string | null;
  appellation: string | null;
  grapes: string[];
  alcohol: number | null;
  volume_ml: number | null;
  drink_from: number | null;
  drink_until: number | null;
  description: string | null;
  bottles_in_cellar: number;
  photo: { type: string } | null;
  back_photo?: { type: string } | null; // achteretiket (wijnkelder met migratie 0011)
}

export interface CellarTasting {
  id: string;
  wine_id: string;
  tasted_at: string | null;
  rating: number | null;
  appearance: string | null;
  nose: string | null;
  palate: string | null;
  finish: string | null;
  notes: string | null;
  occasion: string | null;
  paired_with: string | null;
  would_buy_again: boolean | null;
  created_at: string | null;
}

interface LinkRow {
  user_id: string;
  cellar_user_id: string;
  cellar_user_name: string;
  token_enc: string;
  created_at: number;
  imported_at: number | null;
  sync_failed: number;
}

// ---------- instellingen en toegang ----------

/** Angela en Tije: het oorspronkelijke, gedeelde huishouden van de wijnkelder. */
export function isCellarHousehold(env: Env, userId: string): boolean {
  return (env.CELLAR_USERS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(userId);
}

async function hasGrant(env: Env, userId: string): Promise<boolean> {
  return !!(await env.DB.prepare("SELECT 1 FROM cellar_grants WHERE user_id = ?").bind(userId).first());
}

export async function cellarAllowed(env: Env, userId: string): Promise<boolean> {
  return isCellarHousehold(env, userId) || (await hasGrant(env, userId));
}

async function requireAllowed(env: Env, userId: string) {
  if (!(await cellarAllowed(env, userId))) throw new HttpError(403, "Je hebt geen toegang tot de wijnkelder.");
}

function config(env: Env) {
  const api = (env.CELLAR_API_URL || "").replace(/\/+$/, "");
  const app = env.CELLAR_APP_URL || "";
  const ok = (u: string) => u.startsWith("https://") || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(u); // http alleen lokaal
  if (!ok(api) || !ok(app) || !env.APP_URL) {
    throw new HttpError(503, "De koppeling met de wijnkelder is niet ingesteld.");
  }
  return { api, app, redirect: `${new URL(env.APP_URL).origin}/#/wijnkelder-koppeling` };
}

/** Score van de wijnkelder (50–100) → sterren (0,5–5), gelijk aan de sterren die de wijnkelder zelf toonde. */
export function convertRating(score: number | null | undefined): number | null {
  if (score == null || !Number.isFinite(Number(score))) return null;
  const stars = Math.round((Number(score) / 20) * 2) / 2;
  return Math.min(5, Math.max(0.5, stars));
}

/** "Tije", "tije rotman" en "Tijé" horen bij dezelfde voornaam. */
export function sameFirstName(a: string, b: string): boolean {
  const first = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().split(/\s+/)[0] || "";
  return !!first(a) && first(a) === first(b);
}

// ---------- versleutelde opslag van de toegangssleutel ----------

async function tokenKey(env: Env): Promise<CryptoKey> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) throw new HttpError(500, "SESSION_SECRET ontbreekt of is te kort");
  const base = await crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("wijnnotities-cellar-link"), info: enc.encode("aes-gcm-token") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptToken(env: Env, token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(env), enc.encode(token)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64urlEncode(out);
}

export async function decryptToken(env: Env, blob: string): Promise<string> {
  const bytes = b64urlDecode(blob);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, await tokenKey(env), bytes.slice(12));
  return new TextDecoder().decode(pt);
}

async function sha256B64url(text: string): Promise<string> {
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}

// ---------- verkeer met de wijnkelder ----------

async function cellarFetch(env: Env, path: string, init: RequestInit & { token?: string } = {}): Promise<Response> {
  const { api } = config(env);
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (init.token) headers.set("authorization", `Bearer ${init.token}`);
  try {
    return await fetch(`${api}${path}`, { ...init, headers, redirect: "manual" });
  } catch (e) {
    console.error("wijnkelder onbereikbaar", e);
    throw new HttpError(502, "De wijnkelder is nu niet bereikbaar. Probeer het later opnieuw.");
  }
}

async function getLink(env: Env, userId: string): Promise<LinkRow | null> {
  return env.DB.prepare("SELECT * FROM cellar_links WHERE user_id = ?").bind(userId).first<LinkRow>();
}

/** Aanroep namens een gekoppelde gebruiker. Bij een ingetrokken of verlopen koppeling wordt die hier opgeruimd. */
async function cellarCall<T>(env: Env, userId: string, path: string, init: RequestInit = {}): Promise<T> {
  await requireAllowed(env, userId);
  const link = await getLink(env, userId);
  if (!link) throw new HttpError(409, "Je bent nog niet gekoppeld met de wijnkelder. Koppel eerst via Profiel.");
  const res = await cellarFetch(env, path, { ...init, token: await decryptToken(env, link.token_enc) });
  if (res.status === 401) {
    await env.DB.prepare("DELETE FROM cellar_links WHERE user_id = ?").bind(userId).run();
    throw new HttpError(409, "De koppeling met de wijnkelder is verlopen of ingetrokken. Koppel opnieuw via Profiel.");
  }
  if (!res.ok) {
    let msg = `Fout ${res.status}`;
    try { msg = ((await res.json()) as { error?: string }).error || msg; } catch { /* geen JSON */ }
    throw new HttpError(res.status === 404 || res.status === 409 || res.status === 400 ? res.status : 502, `Wijnkelder: ${msg}`);
  }
  return (await res.json()) as T;
}

async function revokeRemote(env: Env, token: string) {
  try { await cellarFetch(env, "/api/link/revoke", { method: "POST", token }); } catch { /* beste poging */ }
}

// ---------- koppelen ----------

export async function cellarStatus(env: Env, user: SessionUser) {
  if (!(await cellarAllowed(env, user.id))) return { allowed: false, linked: false };
  const link = await getLink(env, user.id);
  return { allowed: true, linked: !!link, sync_failed: !!link?.sync_failed, cellar_user_name: link?.cellar_user_name ?? null, imported_at: link?.imported_at ?? null };
}

export async function startLink(env: Env, user: SessionUser) {
  await requireAllowed(env, user.id);
  const { app, redirect } = config(env);
  const state = randomId(24);
  const verifier = randomId(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM cellar_link_requests WHERE expires_at < ? OR user_id = ?").bind(now, user.id),
    env.DB.prepare("INSERT INTO cellar_link_requests (state, user_id, verifier, expires_at) VALUES (?, ?, ?, ?)").bind(state, user.id, verifier, now + REQUEST_TTL_MS),
  ]);
  const params = new URLSearchParams({
    client: CLIENT, redirect_uri: redirect, state, code_challenge: await sha256B64url(verifier), code_challenge_method: "S256",
  });
  return { url: `${app}#/koppelen?${params}` };
}

/**
 * Terugkomst uit de wijnkelder. Werkt ook zonder sessie (op de iPhone opent de wijnkelder in Safari, buiten de
 * app op het beginscherm): de geheime, eenmalige `state` bepaalt bij welke gebruiker de aanvraag hoort.
 */
export async function finishLink(env: Env, body: { code?: unknown; state?: unknown }) {
  const code = typeof body.code === "string" ? body.code : "";
  const state = typeof body.state === "string" ? body.state : "";
  if (!/^[\w-]{43}$/.test(code) || !/^[\w-]{32}$/.test(state)) throw new HttpError(400, "Ongeldige koppeling. Start opnieuw via Profiel.");
  const req = await env.DB.prepare("DELETE FROM cellar_link_requests WHERE state = ? RETURNING *")
    .bind(state)
    .first<{ user_id: string; verifier: string; expires_at: number }>();
  if (!req || req.expires_at < Date.now()) throw new HttpError(400, "Deze koppelaanvraag is verlopen of al gebruikt. Start opnieuw via Profiel.");
  await requireAllowed(env, req.user_id);
  const { redirect } = config(env);
  const res = await cellarFetch(env, "/api/links/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client: CLIENT, code, code_verifier: req.verifier, redirect_uri: redirect }),
  });
  if (!res.ok) throw new HttpError(400, "De wijnkelder heeft de koppeling geweigerd. Start opnieuw via Profiel.");
  const data = (await res.json()) as { access_token?: string; user?: { id?: string; name?: string; external_ref?: string | null } };
  const token = data.access_token;
  const cellarUser = data.user;
  if (!token || !cellarUser?.id || !cellarUser.name) throw new HttpError(502, "Onverwacht antwoord van de wijnkelder.");

  const me = await env.DB.prepare("SELECT id, name FROM users WHERE id = ?").bind(req.user_id).first<{ id: string; name: string }>();
  // Gedeeld huishouden (Angela, Tije): voornaam moet kloppen en het mag geen eigen wijnkelder van een ander zijn.
  // Eigen wijnkelder: alleen het account waarvoor de uitnodiging was.
  const household = !!me && isCellarHousehold(env, me.id);
  const ref = cellarUser.external_ref ?? null;
  const matches = !!me && (household ? !ref && sameFirstName(me.name, cellarUser.name) : ref === me.id);
  if (!me || !matches) {
    await revokeRemote(env, token);
    throw new HttpError(403, `Je bent in de wijnkelder ingelogd als ${cellarUser.name}; dat hoort niet bij het Wijnproefnotities-account van ${me?.name ?? "deze gebruiker"}. Log in de wijnkelder in met je eigen passkey en probeer opnieuw.`);
  }
  const taken = await env.DB.prepare("SELECT user_id FROM cellar_links WHERE cellar_user_id = ? AND user_id <> ?")
    .bind(cellarUser.id, me.id)
    .first<{ user_id: string }>();
  if (taken) {
    await revokeRemote(env, token);
    throw new HttpError(409, "Dit wijnkelderaccount is al aan een ander Wijnproefnotities-account gekoppeld.");
  }
  const previous = await getLink(env, me.id);
  await env.DB.prepare(
    `INSERT INTO cellar_links (user_id, cellar_user_id, cellar_user_name, token_enc, created_at, imported_at) VALUES (?, ?, ?, ?, ?, NULL)
     ON CONFLICT (user_id) DO UPDATE SET cellar_user_id = excluded.cellar_user_id, cellar_user_name = excluded.cellar_user_name,
       token_enc = excluded.token_enc, created_at = excluded.created_at`,
  )
    .bind(me.id, cellarUser.id, cellarUser.name, await encryptToken(env, token), Date.now())
    .run();
  if (previous) await revokeRemote(env, await decryptToken(env, previous.token_enc).catch(() => ""));
  return { ok: true, user_name: me.name, cellar_user_name: cellarUser.name };
}

export async function unlink(env: Env, user: SessionUser) {
  const link = await getLink(env, user.id);
  if (link) {
    await env.DB.prepare("DELETE FROM cellar_links WHERE user_id = ?").bind(user.id).run();
    await revokeRemote(env, await decryptToken(env, link.token_enc).catch(() => ""));
  }
  return { ok: true };
}

// ---------- beheer: iemand een eigen wijnkelder geven (alleen de beheerder) ----------
// De beheerder kiest een gebruiker; de server vraagt met de wijnkelder-koppeling van de beheerder een uitnodiging
// voor een volledig eigen wijnkelder aan, gebonden aan dit account. De gebruiker krijgt de link per e-mail (en de
// beheerder ziet hem ook, om zelf door te sturen). Na registratie in de wijnkelder koppelt de gebruiker via Profiel.

type CellarAccountStatus = { status: "invited" | "active" | "disabled"; expires_at?: string };

export async function adminCellarOverview(env: Env, admin: SessionUser) {
  const grants = (await env.DB.prepare("SELECT user_id, created_at FROM cellar_grants").all<{ user_id: string; created_at: number }>()).results;
  const links = (await env.DB.prepare("SELECT user_id FROM cellar_links").all<{ user_id: string }>()).results;
  let accounts: Record<string, CellarAccountStatus> = {};
  let error: string | null = null;
  try {
    accounts = (await cellarCall<{ accounts: Record<string, CellarAccountStatus> }>(env, admin.id, "/api/link/admin/invites")).accounts || {};
  } catch (e) {
    error = e instanceof HttpError ? e.message : "De wijnkelder is nu niet bereikbaar.";
  }
  const linked = new Set(links.map((l) => l.user_id));
  const users: Record<string, { household: boolean; granted: boolean; linked: boolean; cellar: CellarAccountStatus["status"] | null }> = {};
  for (const g of grants) users[g.user_id] = { household: false, granted: true, linked: linked.has(g.user_id), cellar: accounts[g.user_id]?.status ?? null };
  for (const id of (env.CELLAR_USERS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    users[id] = { household: true, granted: true, linked: linked.has(id), cellar: "active" };
  }
  return { users, error };
}

export async function grantCellar(env: Env, admin: SessionUser, targetId: string) {
  const u = await env.DB.prepare("SELECT id, name, email, status FROM users WHERE id = ?").bind(targetId)
    .first<{ id: string; name: string; email: string | null; status: string }>();
  if (!u) throw new HttpError(404, "Gebruiker niet gevonden");
  if (isCellarHousehold(env, u.id)) throw new HttpError(409, `${u.name} hoort al bij jullie wijnkelder.`);
  if (u.status !== "active") throw new HttpError(409, "Dit account is niet actief.");
  if (!(await getLink(env, admin.id))) throw new HttpError(409, "Koppel eerst je eigen account met de wijnkelder (Profiel → Koppel met wijnkelder).");
  const { app } = config(env);
  const inv = await cellarCall<{ token: string; expires_in_hours: number }>(env, admin.id, "/api/link/admin/invites", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: u.name, ref: u.id }),
  });
  if (!inv?.token || !/^[\w-]{20,100}$/.test(inv.token)) throw new HttpError(502, "Onverwacht antwoord van de wijnkelder.");
  await env.DB.prepare("INSERT INTO cellar_grants (user_id, granted_by, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO NOTHING")
    .bind(u.id, admin.id, Date.now()).run();
  const inviteUrl = `${app}#/registreren?invite=${encodeURIComponent(inv.token)}`;
  let emailed = false;
  if (u.email && mailReady(env)) {
    try {
      await sendMail(env, u.email, "Je eigen wijnkelder", [
        `Hallo ${u.name},`,
        "",
        `${admin.name} heeft een eigen wijnkelder voor je klaargezet: een volledig eigen omgeving om je wijnvoorraad bij te houden, gekoppeld aan je Wijnproefnotities-account.`,
        "",
        `1. Open deze link (${inv.expires_in_hours} uur geldig, één keer te gebruiken) en maak een passkey aan (Face ID, Touch ID, Windows Hello of pincode):`,
        inviteUrl,
        "2. Ga daarna in Wijnproefnotities naar Profiel → Koppel met wijnkelder. Daarna synchroniseren je wijnen en proefnotities tussen beide apps.",
        "",
        "Deel deze link met niemand: wie hem gebruikt, krijgt jouw wijnkelder.",
      ].join("\n"));
      emailed = true;
    } catch (e) {
      console.error("Wijnkelder-uitnodiging mailen mislukt", e);
    }
  }
  return { ok: true, invite_url: inviteUrl, emailed, expires_in_hours: inv.expires_in_hours };
}

/** Toegang intrekken: koppeling verbreken en geen nieuwe meer toestaan. De wijnkelder zelf blijft bestaan
 *  (uitschakelen of verwijderen kan in de wijnkelder onder Beheer → Eigen wijnkelders). */
export async function revokeCellar(env: Env, targetId: string) {
  if (isCellarHousehold(env, targetId)) throw new HttpError(400, "De toegang van Angela en Tije staat vast in de instellingen (CELLAR_USERS).");
  const link = await getLink(env, targetId);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM cellar_grants WHERE user_id = ?").bind(targetId),
    env.DB.prepare("DELETE FROM cellar_links WHERE user_id = ?").bind(targetId),
    env.DB.prepare("DELETE FROM cellar_link_requests WHERE user_id = ?").bind(targetId),
  ]);
  if (link) await revokeRemote(env, await decryptToken(env, link.token_enc).catch(() => ""));
  return { ok: true };
}

// ---------- aanmelding aangevraagd vanuit een eigen wijnkelder ----------
// De wijnkelder stuurt een lid zonder account naar #/registreren/<code>. Bij het registreren wisselt de server die
// eenmalige code in en onthoudt bij welke wijnkelder de aanmelding hoort. De code geeft geen toegang tot die wijnkelder.

export interface CellarRequest { cellar_user_id: string; cellar_user_name: string }

export async function claimCellarRequest(env: Env, code: unknown): Promise<CellarRequest> {
  const invalid = "Deze aanvraag uit de wijnkelder is verlopen of al gebruikt. Vraag hem opnieuw aan in de wijnkelder (Instellingen → Gekoppelde apps).";
  if (typeof code !== "string" || !/^[\w-]{43}$/.test(code)) throw new HttpError(400, invalid);
  const res = await cellarFetch(env, "/api/links/notes-request/claim", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (res.status === 400) throw new HttpError(400, invalid);
  if (!res.ok) throw new HttpError(502, "De wijnkelder is nu niet bereikbaar. Probeer het later opnieuw.");
  const { user } = (await res.json()) as { user?: { id?: string; name?: string } };
  if (!user?.id || !user.name) throw new HttpError(502, "Onverwacht antwoord van de wijnkelder.");
  return { cellar_user_id: user.id, cellar_user_name: user.name };
}

export const getCellarRequest = (env: Env, userId: string) =>
  env.DB.prepare("SELECT cellar_user_id, cellar_user_name FROM cellar_requests WHERE user_id = ?").bind(userId).first<CellarRequest>();

/** Besluit van de beheerder doorgeven, met diens eigen wijnkelder-koppeling. */
export async function decideCellarRequest(env: Env, adminId: string, r: CellarRequest, ref: string, approve: boolean) {
  await cellarCall(env, adminId, "/api/link/admin/notes-requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ user_id: r.cellar_user_id, ref, approve }),
  });
}

// ---------- kelderwijnen ----------

/** Per kelderwijn: welke flessen er al in Wijnproefnotities zijn en of jij er al een notitie bij hebt. */
async function annotate(env: Env, user: SessionUser, wines: CellarWine[]) {
  const rows = (
    await env.DB.prepare(
      `SELECT w.id, w.cellar_wine_id, EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id AND ${NOTE_MEMBER("n")}) AS mine
       FROM wines w WHERE w.cellar_wine_id IS NOT NULL AND ${WINE_VISIBLE}`,
    )
      .bind(user.id)
      .all<{ id: string; cellar_wine_id: string; mine: number }>()
  ).results;
  return wines.map((w) => {
    const own = rows.filter((r) => r.cellar_wine_id === w.id);
    return { ...w, in_notes: own.length, my_note: own.some((r) => r.mine === 1) };
  });
}

export async function listCellarWines(env: Env, user: SessionUser) {
  const { wines } = await cellarCall<{ wines: CellarWine[] }>(env, user.id, "/api/link/wines");
  return { wines: await annotate(env, user, wines) };
}

async function cellarWine(env: Env, user: SessionUser, cellarId: string): Promise<CellarWine> {
  return (await cellarCall<{ wine: CellarWine }>(env, user.id, `/api/link/wines/${encodeURIComponent(cellarId)}`)).wine;
}

export async function getCellarWine(env: Env, user: SessionUser, cellarId: string) {
  const [wine] = await annotate(env, user, [await cellarWine(env, user, cellarId)]);
  return { wine };
}

/** Etiketfoto (voor- of achterkant) uit de wijnkelder kopiëren. HEIC en andere formaten slaan we over (de app toont alleen JPEG/PNG/WebP). */
async function copyPhoto(env: Env, token: string, cellar: CellarWine, wineId: string, side: "front" | "back"): Promise<string | null> {
  if (side === "front" ? !cellar.photo : !cellar.back_photo) return null;
  return fetchPhoto(env, token, cellar.id, wineId, side);
}

async function fetchPhoto(env: Env, token: string, cellarId: string, wineId: string, side: "front" | "back"): Promise<string | null> {
  const path = side === "front" ? "photo" : "back-photo";
  const res = await cellarFetch(env, `/api/link/wines/${encodeURIComponent(cellarId)}/${path}`, { token });
  if (!res.ok) return null;
  return storePhotoBytes(env, new Uint8Array(await res.arrayBuffer()), "photos", wineId);
}

function wineFromCellar(c: CellarWine) {
  return clean(
    {
      producer: c.producer, name: c.name, vintage: c.vintage, wine_type: c.type ? TYPE_MAP[c.type] ?? null : null,
      country: c.country, region: c.region, appellation: c.appellation, grapes: c.grapes, alcohol: c.alcohol,
      bottle_ml: c.volume_ml, drink_from: c.drink_from, drink_until: c.drink_until, description: c.description,
    },
    WINE_FIELDS,
  );
}

/** Omgeving voor kelderwijnen zonder eigen keuze: Angela en Tije hun gedeelde groep, ieder ander de eigen privé-omgeving. */
async function defaultSpace(env: Env, userId: string): Promise<string> {
  if (isCellarHousehold(env, userId) && (await activeSpace(env, userId, SHARED_SPACE))) return SHARED_SPACE;
  return personalSpaceId(userId);
}

/** Koppelsleutel en omgeving voor nieuwe flessen: één keer opzoeken, ook als er meer flessen worden overgezet. */
async function copyTarget(env: Env, userId: string) {
  const link = await getLink(env, userId);
  if (!link) throw new HttpError(409, "Je bent nog niet gekoppeld met de wijnkelder. Koppel eerst via Profiel.");
  return { token: await decryptToken(env, link.token_enc), space: await defaultSpace(env, userId) };
}

async function createFromCellar(env: Env, user: SessionUser, c: CellarWine, createdAt: number, to: { token: string; space: string }) {
  const id = crypto.randomUUID();
  const photoKey = await copyPhoto(env, to.token, c, id, "front");
  const backKey = await copyPhoto(env, to.token, c, id, "back");
  const w = insertSql("wines", {
    ...wineFromCellar(c), id, created_by: user.id, created_at: createdAt, updated_at: Date.now(), is_private: 0,
    photo_key: photoKey, thumb_key: null, back_photo_key: backKey, cellar_wine_id: c.id, space_id: to.space,
  });
  await env.DB.prepare(w.sql).bind(...w.values).run();
  return { id, photo: !!photoKey, photoSkipped: (!!c.photo && !photoKey) || (!!c.back_photo && !backKey) };
}

/**
 * Kelderwijn kiezen om te proeven. Bestaat er al een fles van deze kelderwijn zonder notitie van jou (bijvoorbeeld
 * omdat de ander hem net heeft toegevoegd), dan voeg je daar je notitie aan toe; anders komt er een nieuwe fles bij.
 */
export async function selectCellarWine(env: Env, user: SessionUser, cellarId: string) {
  const c = await cellarWine(env, user, cellarId);
  const existing = await env.DB.prepare(
    `SELECT w.id FROM wines w WHERE w.cellar_wine_id = ?2 AND ${WINE_VISIBLE}
       AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id AND ${NOTE_MEMBER("n")})
     ORDER BY w.created_at DESC LIMIT 1`,
  )
    .bind(user.id, c.id)
    .first<{ id: string }>();
  if (existing) return { wine: await getWine(env, existing.id, user.id), created: false, bottles_in_cellar: c.bottles_in_cellar };
  const made = await createFromCellar(env, user, c, Date.now(), await copyTarget(env, user.id));
  return { wine: await getWine(env, made.id, user.id), created: true, photo_skipped: made.photoSkipped, bottles_in_cellar: c.bottles_in_cellar };
}

export async function cellarBottles(env: Env, user: SessionUser, cellarId: string) {
  return cellarCall(env, user.id, `/api/link/wines/${encodeURIComponent(cellarId)}/bottles`);
}

export async function consumeCellarBottles(env: Env, user: SessionUser, cellarId: string, body: Record<string, unknown>) {
  const ids = Array.isArray(body.bottle_ids) ? body.bottle_ids.map(String).slice(0, 50) : [];
  if (!ids.length) throw new HttpError(400, "Kies minstens één fles");
  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : undefined;
  const note = typeof body.note === "string" ? body.note.slice(0, 1000) : undefined;
  const res = await cellarCall<{ moved: number; bottles_in_cellar: number }>(env, user.id, `/api/link/wines/${encodeURIComponent(cellarId)}/consume`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ bottle_ids: ids, reason: "consumed", date, note }),
  });
  // Voorraad van een gesynchroniseerde wijn meteen gelijk houden.
  await env.DB.prepare(
    `UPDATE wines AS w SET stock = ?4 WHERE w.cellar_wine_id = ?2 AND w.stock IS NOT NULL AND w.created_by IN (SELECT value FROM json_each(?3)) AND ${WINE_VISIBLE}`,
  )
    .bind(user.id, cellarId, JSON.stringify(cellarOwners(env, user.id)), res.bottles_in_cellar)
    .run();
  return res;
}

// ---------- wijnen synchroniseren ----------

/** Wie dezelfde wijnkelder deelt: Angela en Tije samen, anders alleen de gebruiker zelf. */
function cellarOwners(env: Env, userId: string): string[] {
  if (!isCellarHousehold(env, userId)) return [userId];
  return (env.CELLAR_USERS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || v === "[]";

/**
 * Kelderwijnen die al in Wijnproefnotities staan bijwerken, in delen: de app roept dit herhaald aan met `after` (de
 * laatst verwerkte kelderwijn) tot `done`. Er komt nooit een wijn bij: een wijn hoort hier pas te staan als je hem
 * proeft (zie selectCellarWine).
 * - Voorraad gelijkzetten, lege velden en ontbrekende foto's aanvullen. Zonder proefnotities (gekozen, maar nog niet
 *   beschreven) neemt hij ook de gewijzigde gegevens van de wijnkelder over.
 * - Niet meer in de kelder: voorraad 0. Er wordt nooit iets verwijderd.
 * Alleen wijnen die de gebruiker mag zien en die uit deze wijnkelder komen (zie cellarOwners) worden aangepast.
 */
export async function syncCellarWines(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const { wines } = await cellarCall<{ wines: CellarWine[] }>(env, user.id, "/api/link/wines");
  const link = await getLink(env, user.id);
  if (!link) throw new HttpError(409, "Je bent nog niet gekoppeld met de wijnkelder. Koppel eerst via Profiel.");
  const token = await decryptToken(env, link.token_enc);
  const owners = JSON.stringify(cellarOwners(env, user.id));
  const rows = (
    await env.DB.prepare(
      `SELECT w.*, EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id) AS noted FROM wines w
       WHERE w.cellar_wine_id IS NOT NULL AND w.created_by IN (SELECT value FROM json_each(?2)) AND ${WINE_VISIBLE}`,
    )
      .bind(user.id, owners)
      .all<Record<string, unknown> & { id: string; cellar_wine_id: string; noted: number }>()
  ).results;
  const byCellar = new Map<string, typeof rows>();
  for (const r of rows) byCellar.set(r.cellar_wine_id, [...(byCellar.get(r.cellar_wine_id) ?? []), r]);

  const after = typeof body.after === "string" ? body.after : "";
  const sorted = wines.filter((c) => byCellar.has(c.id)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  type Side = "front" | "back";
  type Job = { cellar: CellarWine; id: string; data: Record<string, unknown>; photos: Side[] };
  const jobs: Job[] = [];
  let photoCount = 0;
  let next = after;
  let done = true;
  for (const c of sorted) {
    if (c.id <= after) continue;
    const facts = wineFromCellar(c);
    const todo: Job[] = [];
    for (const row of byCellar.get(c.id) ?? []) {
      const data: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(facts)) {
        if (!isEmpty(v) && v !== row[k] && (!row.noted || isEmpty(row[k]))) data[k] = v;
      }
      if (row.stock !== c.bottles_in_cellar) data.stock = c.bottles_in_cellar;
      const photos: Side[] = [
        ...(c.photo && !row.photo_key ? ["front" as const] : []),
        ...(c.back_photo && !row.back_photo_key ? ["back" as const] : []),
      ];
      if (Object.keys(data).length || photos.length) todo.push({ cellar: c, id: row.id, data, photos });
    }
    const needed = todo.reduce((n, j) => n + j.photos.length, 0);
    // Past deze wijn niet meer in dit verzoek, dan gaat de volgende ronde hier verder (één wijn past altijd).
    if (jobs.length && (jobs.length + todo.length > SYNC_WRITES || photoCount + needed > PHOTO_BUDGET)) { done = false; break; }
    jobs.push(...todo);
    photoCount += needed;
    next = c.id;
  }

  // Foto's: mislukt er een, dan probeert de volgende synchronisatie het opnieuw.
  let photosSkipped = 0;
  const stored = new Map<Job, string[]>();
  const queue = jobs.flatMap((job) => job.photos.map((side) => ({ job, side })));
  await Promise.all(Array.from({ length: PHOTO_PARALLEL }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const { job, side } = item;
      const key = await fetchPhoto(env, token, job.cellar.id, job.id, side).catch(() => null);
      if (!key) { photosSkipped++; continue; }
      job.data[side === "front" ? "photo_key" : "back_photo_key"] = key;
      stored.set(job, [...(stored.get(job) ?? []), key]);
    }
  }));

  const now = Date.now();
  const writes = jobs.filter((j) => Object.keys(j.data).length);
  if (writes.length) {
    const results = await env.DB.batch(writes.map((j) => {
      const cols = Object.keys(j.data);
      return env.DB.prepare(`UPDATE wines SET ${cols.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).bind(...Object.values(j.data), now, j.id);
    }));
    // Wijn intussen verwijderd? Dan de zojuist opgeslagen foto's ook weg.
    const orphans = writes.flatMap((j, i) => (results[i].meta.changes ? [] : stored.get(j) ?? []));
    if (orphans.length) await env.PHOTOS.delete(orphans);
  }

  let gone = 0;
  if (done) {
    const present = new Set(wines.map((w) => w.id));
    const ids = rows.filter((r) => !present.has(r.cellar_wine_id) && r.stock !== 0).map((r) => r.id);
    if (ids.length) {
      await env.DB.prepare("UPDATE wines SET stock = 0, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))").bind(now, JSON.stringify(ids)).run();
      gone = ids.length;
    }
  }
  return { updated: writes.length, gone, photos_skipped: photosSkipped, processed: sorted.filter((c) => c.id <= next).length, total: sorted.length, next, done };
}

// ---------- oude proefnotities overzetten ----------

function parseCellarTime(v: string | null | undefined): number | null {
  if (!v) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : `${v.replace(" ", "T")}${/Z|[+-]\d\d:?\d\d$/.test(v) ? "" : "Z"}`);
  return Number.isFinite(t) ? t : null;
}

export function noteFromCellar(t: CellarTasting) {
  const palate = [t.palate, t.finish ? `Afdronk: ${t.finish}` : null].filter((x) => x && String(x).trim()).join("\n");
  return clean(
    {
      tasted_on: t.tasted_at && isIsoDate(t.tasted_at.slice(0, 10)) ? t.tasted_at.slice(0, 10) : null,
      rating: convertRating(t.rating),
      color_note: t.appearance,
      nose_note: t.nose,
      palate_note: palate,
      text: t.notes,
      occasion: t.occasion,
      food_pairing: t.paired_with,
      buy_again: t.would_buy_again,
      is_private: 0,
    },
    NOTE_FIELDS,
  );
}

/**
 * Eigen proefnotities uit de wijnkelder overzetten, in delen (de app roept dit herhaald aan tot `done`).
 * Per kelderwijn kan iedereen één notitie per fles hebben: een tweede notitie van dezelfde persoon bij dezelfde
 * kelderwijn komt bij een volgende fles. Notities die al zijn overgezet worden overgeslagen.
 */
export async function importCellarTastings(env: Env, user: SessionUser) {
  const { tastings, wines } = await cellarCall<{ tastings: CellarTasting[]; wines: CellarWine[] }>(env, user.id, "/api/link/tastings");
  const done = new Set(
    (
      await env.DB.prepare("SELECT cellar_tasting_id FROM notes WHERE cellar_tasting_id IS NOT NULL").all<{ cellar_tasting_id: string }>()
    ).results.map((r) => r.cellar_tasting_id),
  );
  const pending = tastings.filter((t) => !done.has(t.id));
  const wineById = new Map(wines.map((w) => [w.id, w]));
  const to = pending.length ? await copyTarget(env, user.id) : null;
  let photos = 0;
  let imported = 0;
  let photosSkipped = 0;
  let missingWine = 0;
  for (const t of pending) {
    if (!to || imported >= NOTE_BUDGET) break;
    const c = wineById.get(t.wine_id);
    if (!c) { missingWine++; continue; }
    const tastedOn = t.tasted_at && isIsoDate(t.tasted_at.slice(0, 10)) ? t.tasted_at.slice(0, 10) : null;
    // Liefst de fles waar de ander dezelfde dag een notitie bij schreef; anders een fles zonder notitie van jou.
    const target = await env.DB.prepare(
      `SELECT w.id FROM wines w WHERE w.cellar_wine_id = ?2 AND ${WINE_VISIBLE}
         AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id AND ${NOTE_MEMBER("n")})
       ORDER BY EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id AND n.tasted_on = ?3) DESC, w.created_at ASC LIMIT 1`,
    )
      .bind(user.id, c.id, tastedOn)
      .first<{ id: string }>();
    let wineId = target?.id;
    if (!wineId) {
      const needed = (c.photo ? 1 : 0) + (c.back_photo ? 1 : 0);
      if (needed && photos + needed > PHOTO_BUDGET) break; // volgende ronde verder
      photos += needed;
      const made = await createFromCellar(env, user, c, parseCellarTime(t.created_at) ?? parseCellarTime(t.tasted_at) ?? Date.now(), to);
      if (made.photoSkipped) photosSkipped++;
      wineId = made.id;
    }
    const created = parseCellarTime(t.created_at) ?? parseCellarTime(t.tasted_at) ?? Date.now();
    const n = insertSql("notes", {
      ...noteFromCellar(t), id: crypto.randomUUID(), wine_id: wineId, user_id: user.id, created_at: created, updated_at: Date.now(), cellar_tasting_id: t.id,
    });
    const res = await env.DB.prepare(n.sql.replace("INSERT INTO", "INSERT OR IGNORE INTO")).bind(...n.values).run();
    if (res.meta.changes) imported++;
  }
  const remaining = pending.length - imported - missingWine;
  if (remaining <= 0) await env.DB.prepare("UPDATE cellar_links SET imported_at = ? WHERE user_id = ?").bind(Date.now(), user.id).run();
  return { imported, remaining: Math.max(0, remaining), total: tastings.length, photos_skipped: photosSkipped, done: remaining <= 0 };
}

// ---------- proefnotities doorgeven aan de wijnkelder ----------

// Velden van de notitie die de wijnkelder overneemt (alles behalve privacy en de id's van mede-proevers).
const SYNC_TEXT_FIELDS = [
  "tasted_on", "clarity", "color_intensity", "color_hue", "color_note", "nose_condition", "nose_intensity", "oak", "development", "nose_note",
  "sweetness_level", "acidity_level", "alcohol_level", "tannin_level", "mouthfeel", "body_level", "flavor_intensity", "finish_level", "palate_note",
  "quality", "conclusion_note", "food_pairing", "occasion", "text",
] as const;

type NoteRow = Record<string, unknown> & {
  id: string; user_id: string; co_tasters: string | null; guests: string | null; nose_aromas: string | null; palate_aromas: string | null;
  rating: number | null; buy_again: number | null; created_at: number; updated_at: number; cellar_wine_id: string; cellar_tasting_id: string | null;
};

function jsonList(v: unknown): string[] {
  try {
    const x = JSON.parse(String(v ?? "[]"));
    return Array.isArray(x) ? x.map(String) : [];
  } catch {
    return [];
  }
}

/** Notitie zoals de wijnkelder hem krijgt, vanuit het oogpunt van `viewer` (maker of mede-proever). */
export function noteForCellar(n: NoteRow, viewer: string, names: Map<string, string>) {
  const members = [n.user_id, ...jsonList(n.co_tasters)];
  const together = [...members.filter((id) => id !== viewer).map((id) => names.get(id)).filter((x): x is string => !!x), ...jsonList(n.guests)];
  const out: Record<string, unknown> = {
    id: n.id, cellar_wine_id: n.cellar_wine_id, created_at: n.created_at, updated_at: n.updated_at, rating: n.rating,
    nose_aromas: jsonList(n.nose_aromas), palate_aromas: jsonList(n.palate_aromas), together,
    buy_again: n.buy_again === null || n.buy_again === undefined ? null : n.buy_again === 1,
  };
  for (const k of SYNC_TEXT_FIELDS) out[k] = n[k] ?? null;
  // De wijnkelder kent deze WSET-velden niet: meegeven in de toelichting.
  const withText = (extra: string, note: unknown) => (note ? `${extra}. ${note}` : `${extra}.`);
  if (n.mousse) out.palate_note = withText(`Mousse ${n.mousse}`, n.palate_note);
  if (n.readiness) out.conclusion_note = withText(`Drinkrijpheid: ${n.readiness}`, n.conclusion_note);
  // Een overgezette oude wijnkeldernotitie: de wijnkelder neemt die rij over in plaats van een tweede te maken.
  if (n.user_id === viewer && n.cellar_tasting_id) out.cellar_tasting_id = n.cellar_tasting_id;
  return out;
}

/**
 * Alle niet-privé notities van deze gebruiker (als maker of mede-proever) bij flessen uit de wijnkelder naar de
 * wijnkelder sturen, met de eigen koppelsleutel. De wijnkelder werkt zijn kopie bij: nieuw, gewijzigd, verwijderd.
 * Privé-notities gaan niet mee (en verdwijnen daar als je een notitie privé maakt).
 */
export async function syncCellarNotes(env: Env, userId: string) {
  if (!(await cellarAllowed(env, userId))) return null;
  const link = await getLink(env, userId);
  if (!link) return null;
  const { revision, tastings } = await cellarSnapshot(env, userId);
  const mark = (failed: boolean) => env.DB.prepare(
    "UPDATE cellar_links SET sync_revision = ?, sync_failed = ? WHERE user_id = ? AND created_at = ? AND sync_revision < ?",
  ).bind(revision, Number(failed), userId, link.created_at, revision).run();
  try {
    const result = await cellarCall<{ received: number; added: number; updated: number; removed: number; skipped?: boolean }>(
      env, userId, "/api/link/tastings/sync", snapshotRequest(revision, tastings));
    if (!result.skipped) await mark(false);
    return result;
  } catch (error) {
    await mark(true);
    throw error;
  }
}

/** Kleine lijsten behouden het bestaande formaat. Bij grote lijsten kan een oudere
 * ontvanger geen los deel als volledige lijst verwerken. */
export function snapshotRequest(revision: number, tastings: Record<string, unknown>[]): RequestInit {
  const encoder = new TextEncoder();
  if (tastings.length <= 2000) {
    const body = JSON.stringify({ revision, tastings, ...(tastings.length ? {} : { confirm_empty: true }) });
    if (encoder.encode(body).length <= 4_000_000) return { method: "POST", headers: { "content-type": "application/json" }, body };
  }
  if (tastings.length > 4000) throw new Error("Te veel proefnotities voor de wijnkelder");
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(JSON.stringify({ revision, count: tastings.length }) + "\n"));
    },
    pull(controller) {
      const notes = tastings.slice(offset, offset + 100);
      controller.enqueue(encoder.encode(JSON.stringify({ offset, notes }) + "\n"));
      offset += notes.length;
      if (offset === tastings.length) controller.close();
    },
  });
  return { method: "POST", headers: { "content-type": "application/x-ndjson" }, body };
}

/** Lees de lijst en ken het volgnummer toe binnen dezelfde D1-transactie.
 * Ook een lege lijst krijgt een nummer, zodat verwijderde notities wegblijven. */
export async function cellarSnapshot(env: Env, userId: string) {
  const [counter, notes, people] = await env.DB.batch([
    env.DB.prepare("UPDATE cellar_sync_counter SET revision = revision + 1 WHERE id = 1 RETURNING revision"),
    env.DB.prepare(
      `SELECT n.*, w.cellar_wine_id FROM notes n JOIN wines w ON w.id = n.wine_id
       WHERE w.cellar_wine_id IS NOT NULL AND n.is_private = 0 AND ${NOTE_MEMBER("n")} ORDER BY n.created_at`,
    ).bind(userId),
    env.DB.prepare("SELECT id, name FROM users"),
  ]);
  const revision = (counter.results[0] as { revision?: number } | undefined)?.revision;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) {
    throw new Error("Volgnummer voor de wijnkelder ontbreekt");
  }
  const names = new Map((people.results as { id: string; name: string }[]).map((u) => [u.id, u.name]));
  const tastings = (notes.results as NoteRow[]).map((n) => noteForCellar(n, userId, names));
  return { revision, tastings };
}

/** Makers en mede-proevers van de notities bij deze fles: hun wijnkelder moet een wijziging krijgen. */
export async function noteTasters(env: Env, wineId: string): Promise<string[]> {
  const rows = (await env.DB.prepare("SELECT user_id, co_tasters FROM notes WHERE wine_id = ?").bind(wineId).all<{ user_id: string; co_tasters: string | null }>()).results;
  return [...new Set(rows.flatMap((n) => [n.user_id, ...jsonList(n.co_tasters)]))];
}

/** Voor de gekoppelde gebruikers onder `only` (na een wijziging), of voor iedereen die gekoppeld is (elke nacht). */
export async function syncAllCellarNotes(env: Env, only?: string[]) {
  const users = (await env.DB.prepare("SELECT user_id FROM cellar_links").all<{ user_id: string }>()).results;
  for (const { user_id } of users) {
    if (only && !only.includes(user_id)) continue;
    try {
      await syncCellarNotes(env, user_id);
    } catch (e) {
      console.error("proefnotities naar de wijnkelder mislukt", user_id, e instanceof Error ? e.message : e);
    }
  }
}

/** Hoort deze fles bij een kelderwijn? Dan de notities op de achtergrond doorgeven. */
export async function cellarWineOf(env: Env, wineId: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT cellar_wine_id FROM wines WHERE id = ?").bind(wineId).first<{ cellar_wine_id: string | null }>();
  return row?.cellar_wine_id ?? null;
}

/** Foto's van wijnen die migratie 0013 heeft opgeruimd uit de opslag halen (een migratie kan niet bij R2). */
export async function purgeRemovedPhotos(env: Env) {
  const keys = (await env.DB.prepare("SELECT key FROM removed_photos LIMIT 1000").all<{ key: string }>()).results.map((r) => r.key);
  if (!keys.length) return;
  await env.PHOTOS.delete(keys);
  await env.DB.prepare("DELETE FROM removed_photos WHERE key IN (SELECT value FROM json_each(?))").bind(JSON.stringify(keys)).run();
}
