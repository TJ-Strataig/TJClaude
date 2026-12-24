/**
 * Openbare demo: verzonnen proefnotities die iedereen met de link en de pincode kan bekijken, zolang de beheerder de demo
 * openzet. Zelfde regels als de demo van de wijnkelder.
 *
 * - De beheerder opent de demo voor een aantal dagen met een pincode van 4 cijfers. Na 3 foute pogingen op rij (alle
 *   bezoekers samen) is de demo geblokkeerd, ook voor wie al binnen was. Opnieuw openen kan alleen met een andere pincode.
 * - Alleen-lezen: een bezoeker komt nooit bij de gewone routes. handleDemo kent alleen de routes hieronder (een nieuwe route
 *   is dus vanzelf dicht) en antwoordt met vaste gegevens uit demoData.ts, niet uit de database, foto-opslag of AI.
 * - De pincode geeft dus nooit toegang tot een account of echte notities. In de database staat alleen de stand (demo_access).
 */
import { appLink, notifyAdmin } from "./mail";
import { demoBottles, demoCellar, demoFromCellar, demoName, demoRecognition, demoSpaces, demoWine, demoWines, DEMO_VISITOR } from "./demoData";
import { demoLabelSvg } from "./demoLabel";
import { renderSharePage } from "./share";
import { CSP_NONE, Env, HttpError, b64urlEncode, json, randomId } from "./util";

const MAX_ATTEMPTS = 3;
const MAX_DAYS = 90;
const TOKEN_PREFIX = "demo.";
const PIN_RE = /^\d{4}$/;
const READ_ONLY = "Dit is een demo: je kunt alles bekijken, maar niets wijzigen.";
const CLOSED = "De demo is gesloten. Vraag degene van wie je de link kreeg om hem opnieuw open te zetten.";
const closed = (message = CLOSED) => new HttpError(403, message, "demo_closed");

interface DemoAccess {
  opening: string;
  pin_hash: string;
  days: number;
  opened_at: number;
  expires_at: number;
  closed_at: number | null;
  blocked_at: number | null;
  failed: number;
  logins: number;
  last_login_at: number | null;
}

const access = (env: Env) => env.DB.prepare("SELECT * FROM demo_access WHERE id = 1").first<DemoAccess>();

function stateOf(row: DemoAccess | null): "never" | "open" | "closed" | "blocked" | "expired" {
  if (!row) return "never";
  if (row.blocked_at) return "blocked";
  if (row.closed_at) return "closed";
  return row.expires_at > Date.now() ? "open" : "expired";
}

/** Met het servergeheim: een gewone hash van 4 cijfers is in een oogwenk terug te rekenen. */
async function sign(env: Env, message: string): Promise<string> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) throw new HttpError(500, "SESSION_SECRET ontbreekt of is te kort (min. 16 tekens)");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64urlEncode(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message))));
}
const hashPin = (env: Env, pin: string) => sign(env, `demo-pin\n${pin}`);
/** Eén token per opening: sluiten, blokkeren, verlopen of opnieuw openen maakt alle uitgegeven tokens meteen ongeldig. */
const tokenFor = async (env: Env, opening: string) => TOKEN_PREFIX + (await sign(env, `demo-session\n${opening}`));

// ---------- beheer (de aanroeper controleert dat het de beheerder is) ----------

export async function adminDemo(env: Env) {
  const row = await access(env);
  return {
    state: stateOf(row), max_attempts: MAX_ATTEMPTS, max_days: MAX_DAYS, url: appLink(env, "demo"),
    ...(row ? { days: row.days, expires_at: row.expires_at, failed: row.failed, logins: row.logins, last_login_at: row.last_login_at } : {}),
  };
}

export async function openDemo(env: Env, body: Record<string, unknown>) {
  const { days, pin } = body;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw new HttpError(400, `Kies hoeveel hele dagen de demo openstaat (1 tot en met ${MAX_DAYS}).`);
  }
  if (typeof pin !== "string" || !PIN_RE.test(pin)) throw new HttpError(400, "De pincode moet uit precies 4 cijfers bestaan.");
  const pinHash = await hashPin(env, pin);
  if ((await access(env))?.pin_hash === pinHash) throw new HttpError(400, "Kies een andere pincode dan de vorige keer.");
  const now = Date.now();
  await env.DB.prepare("INSERT OR REPLACE INTO demo_access (id, opening, pin_hash, days, opened_at, expires_at) VALUES (1, ?, ?, ?, ?, ?)")
    .bind(randomId(24), pinHash, days, now, now + days * 86400_000)
    .run();
  return adminDemo(env);
}

export async function closeDemo(env: Env) {
  const now = Date.now();
  await env.DB.prepare("UPDATE demo_access SET closed_at = ? WHERE id = 1 AND closed_at IS NULL AND blocked_at IS NULL AND expires_at > ?").bind(now, now).run();
  return adminDemo(env);
}

// ---------- openbaar ----------

export const demoStatus = async (env: Env) => ({ open: stateOf(await access(env)) === "open" });

export async function demoLogin(env: Env, body: Record<string, unknown>) {
  // Een onvolledige invoer is geen poging.
  if (typeof body.pin !== "string" || !PIN_RE.test(body.pin)) throw new HttpError(400, "Vul de pincode van 4 cijfers in.");
  // Controleren en tellen in één opdracht: ook met veel verzoeken tegelijk krijgt niemand meer dan drie pogingen.
  const hash = await hashPin(env, body.pin);
  const row = await env.DB.prepare(
    `UPDATE demo_access SET
       failed = CASE WHEN pin_hash = ?1 THEN 0 ELSE failed + 1 END,
       blocked_at = CASE WHEN pin_hash <> ?1 AND failed + 1 >= ?2 THEN ?3 END,
       logins = logins + (pin_hash = ?1),
       last_login_at = CASE WHEN pin_hash = ?1 THEN ?3 ELSE last_login_at END
     WHERE id = 1 AND blocked_at IS NULL AND closed_at IS NULL AND expires_at > ?3 RETURNING *`,
  )
    .bind(hash, MAX_ATTEMPTS, Date.now())
    .first<DemoAccess>();
  if (!row) throw closed();
  if (row.blocked_at) {
    await notifyAdmin(env, "Wijnproefnotities: demo geblokkeerd", [
      `De demo is geblokkeerd na ${MAX_ATTEMPTS} verkeerde pincodes op rij.`,
      `Open hem opnieuw met een nieuwe pincode: ${appLink(env, "beheer")}`,
      "",
      "Bezoekers van de demo zien alleen verzonnen wijnen; je eigen gegevens zijn niet geraakt.",
    ].join("\n"));
    throw closed(`De demo is geblokkeerd na ${MAX_ATTEMPTS} verkeerde pincodes. Vraag degene van wie je de link kreeg om hem opnieuw open te zetten.`);
  }
  if (row.pin_hash !== hash) {
    const left = MAX_ATTEMPTS - row.failed;
    throw new HttpError(403, `Verkeerde pincode. Nog ${left} ${left === 1 ? "poging" : "pogingen"}; daarna gaat de demo dicht.`);
  }
  return { token: await tokenFor(env, row.opening) };
}

/** Getekend etiket van een demowijn. Bevat niets echts, dus ook te zien als de demo dicht is. */
export function demoPhoto(file: string): Response {
  const svg = demoLabelSvg(file);
  if (!svg) return new Response("Niet gevonden", { status: 404 });
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", "content-security-policy": CSP_NONE } });
}

/** Voorbeeld van een openbare deelpagina (/s/demo-…), alleen zolang de demo openstaat. */
export async function demoSharePage(env: Env, url: URL, id: string): Promise<Response> {
  const row = await access(env);
  const wine = row && stateOf(row) === "open" ? demoWine(id, row.opened_at) : null;
  if (!wine?.public_share) return new Response("Wijn niet gevonden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const res = renderSharePage({ ...wine, notes: wine.notes.filter((n) => !n.is_private) }, demoName, url, appLink(env, "demo"));
  res.headers.set("cache-control", "no-store"); // sluiten werkt meteen
  return res;
}

// ---------- een bezoeker in de demo ----------

const bearer = (req: Request) => /^Bearer\s+(.+)$/.exec(req.headers.get("authorization") || "")?.[1] ?? "";
export const isDemoRequest = (req: Request) => bearer(req).startsWith(TOKEN_PREFIX);

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const profile = () => ({
  ...DEMO_VISITOR, role: "user", legacy: false, mfa: true, auth_at: 0, failed_logins_today: 0, ...demoSpaces(),
  account: { email: "sophie@example.com", email_verified: true, has_password: true, mfa_method: "totp", email_mfa_allowed: true, recovery_codes_left: 8, needs_upgrade: false, passkeys: [], ask_passkey: false },
  usage: { today: 0, week: 2, day_limit: 15, week_limit: 30 }, mail_ready: true, ai_daily_limit: 5,
});

export async function handleDemo(env: Env, req: Request, method: string, path: string): Promise<Response> {
  const row = await access(env);
  if (!row || stateOf(row) !== "open" || !sameText(bearer(req), await tokenFor(env, row.opening))) throw new HttpError(401, CLOSED);
  const opened = row.opened_at;
  const found = <T>(v: T | null): Response => {
    if (!v) throw new HttpError(404, "Wijn niet gevonden");
    return json(v);
  };
  let m: RegExpMatchArray | null;
  switch (`${method} ${path}`) {
    case "GET /api/me": return json(profile());
    case "GET /api/spaces": return json(demoSpaces());
    case "GET /api/wines": return json(demoWines(opened));
    case "GET /api/cellar": return json({ allowed: true, linked: true, cellar_user_name: DEMO_VISITOR.name, imported_at: opened - 300 * 86400_000 });
    case "GET /api/cellar/wines": return json({ wines: demoCellar(opened) });
    // Wijzigen niets: er valt in de demo niets bij te werken of over te zetten, en herkennen geeft een vast voorbeeld.
    case "POST /api/cellar/sync": {
      const total = demoWines(opened).filter((w) => w.cellar_wine_id).length;
      return json({ updated: 0, gone: 0, photos_skipped: 0, processed: total, total, done: true });
    }
    case "POST /api/cellar/import": return json({ imported: 0, photos_skipped: 0, remaining: 0, done: true });
    case "POST /api/recognize": return json(demoRecognition(opened));
  }
  if (method === "GET" && (m = path.match(/^\/api\/wines\/([\w-]+)$/))) return found(demoWine(m[1], opened));
  if (method === "GET" && (m = path.match(/^\/api\/cellar\/wines\/([\w-]+)\/bottles$/))) return json({ bottles: demoBottles(m[1], opened) });
  if (method === "POST" && (m = path.match(/^\/api\/cellar\/wines\/([\w-]+)\/select$/))) {
    const wine = demoFromCellar(m[1], opened);
    return found(wine && { wine, created: true, photo_skipped: false, bottles_in_cellar: wine.stock });
  }
  throw new HttpError(403, READ_ONLY);
}
