import { Env, HttpError, b64urlDecode, b64urlEncode, utcDay } from "./util";

const SESSION_DAYS = 180;
const enc = new TextEncoder();

export interface UserRow {
  id: string;
  name: string;
  pin_hash: string | null;
  pin_salt: string | null;
  session_version: number;
  pin_is_initial: number;
}

export interface SessionUser {
  id: string;
  name: string;
  role: string; // admin | user
  legacy: boolean; // Angela, Dorien, Tije
  mfa: boolean; // ingelogd met een passkey, of met wachtwoord + 2FA (niet met pincode)
  auth_at: number; // tijdstip van de laatste aanmelding (wachtwoord + 2FA, pincode, of wachtwoordwijziging)
}

async function hmacKey(env: Env): Promise<CryptoKey> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
    throw new HttpError(500, "SESSION_SECRET ontbreekt of is te kort (min. 16 tekens)");
  }
  return crypto.subtle.importKey(
    "raw",
    enc.encode(env.SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** IP-sleutel voor de blokkade; IPv6 per /64, omdat één aansluiting een heel /64-blok heeft. */
export function clientKey(ip: string | null): string {
  if (!ip) return "onbekend";
  if (!ip.includes(":")) return ip.trim();
  const [head, tail] = ip.trim().toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined && tail ? tail.split(":") : [];
  const groups = tail !== undefined ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups.slice(0, 4).map((g) => parseInt(g || "0", 16).toString(16)).join(":")}::/64`;
}

/** Atomisch een dagteller ophogen, maar alleen zolang die onder de limiet blijft. Geeft de nieuwe stand, of null bij overschrijding. */
export async function takeDailySlot(env: Env, kind: string, userId: string, limit: number, day = utcDay()): Promise<number | null> {
  const row = await env.DB.prepare(
    `INSERT INTO daily_counters (kind, user_id, day, count) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (kind, user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?4
     RETURNING count`,
  )
    .bind(kind, userId, day, limit)
    .first<{ count: number }>();
  return row ? row.count : null;
}

export async function releaseDailySlot(env: Env, kind: string, userId: string, day = utcDay()): Promise<void> {
  await env.DB.prepare("UPDATE daily_counters SET count = MAX(count - 1, 0) WHERE kind = ? AND user_id = ? AND day = ?")
    .bind(kind, userId, day)
    .run();
}

/** Foute pincodes, wachtwoorden en 2FA-codes voor dit account vandaag (alle netwerken samen). */
export async function failedLoginsToday(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare("SELECT COALESCE(SUM(count), 0) AS c FROM daily_counters WHERE kind IN ('login', 'pwlogin', 'totp') AND user_id = ? AND day = ?")
    .bind(userId, utcDay())
    .first<{ c: number }>();
  return row?.c ?? 0;
}

/** Elke nacht opruimen: dagtellers en IP-regels (met IP-adressen) en nooit bevestigde aanmeldingen ouder dan 30 dagen, verlopen e-maillinks en codes. */
export async function cleanupOld(env: Env, now = Date.now()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE updated_at < ? AND locked_until < ?").bind(now - 30 * 86400_000, now),
    env.DB.prepare("DELETE FROM daily_counters WHERE day < ?").bind(utcDay(now - 30 * 86400_000)),
    env.DB.prepare("DELETE FROM auth_tokens WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM email_codes WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM users WHERE status = 'pending_email' AND legacy = 0 AND created_at < ?").bind(now - 30 * 86400_000),
    env.DB.prepare("DELETE FROM passkey_challenges WHERE expires_at < ?").bind(now),
  ]);
}

/** Wanneer de dagblokkade vervalt: begin van de volgende UTC-dag, in Nederlandse tijd ("morgen 01:00"). */
export function unblockTime(now = Date.now()): string {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const time = new Date(next).toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" });
  const nlToday = d.toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam" });
  const nlNext = new Date(next).toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam" });
  return `${nlNext === nlToday ? "vannacht" : "morgen"} ${time} (Nederlandse tijd)`;
}

/** Wat er geblokkeerd raakte: foute pincodes, foute wachtwoorden (per netwerk of voor het hele account) of foute 2FA-codes. */
export interface BlockInfo {
  what: "pincode" | "wachtwoord" | "2fa";
  scope: "netwerk" | "account";
  limit: number;
}
/** onBlocked wordt aangeroepen bij de foute poging die een dagplafond bereikt (precies één keer per blokkade). */
export type OnBlocked = (user: { id: string; name: string }, info: BlockInfo) => void;

/** Sessietoken. mfa = ingelogd met een passkey of wachtwoord + 2FA (vereist voor beheer); iat = tijdstip van de aanmelding. */
export async function createToken(env: Env, user: Pick<UserRow, "id" | "session_version">, mfa = false): Promise<string> {
  const now = Date.now();
  return signPayload(env, { u: user.id, v: user.session_version, m: mfa ? 1 : 0, iat: now, exp: now + SESSION_DAYS * 86400_000 });
}

/** Ondertekend object (sessies en tussenstappen van het inloggen). */
export async function signPayload(env: Env, obj: Record<string, unknown>): Promise<string> {
  const payload = b64urlEncode(enc.encode(JSON.stringify(obj)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(payload));
  return `${payload}.${b64urlEncode(new Uint8Array(sig))}`;
}

/** Ondertekend object controleren; null bij een ongeldige of verlopen handtekening. */
export async function verifyPayload<T extends { exp: number }>(env: Env, token: string): Promise<T | null> {
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  let valid = false;
  try {
    valid = await crypto.subtle.verify("HMAC", await hmacKey(env), b64urlDecode(sig), enc.encode(payload));
  } catch (e) {
    if (e instanceof HttpError) throw e;
  }
  if (!valid) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload))) as T;
    return typeof data.exp === "number" && data.exp >= Date.now() ? data : null;
  } catch {
    return null;
  }
}

export async function authenticate(req: Request, env: Env): Promise<SessionUser> {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Niet ingelogd");
  const data = await verifyPayload<{ u: string; v: number; m?: number; t?: string; iat?: number; exp: number }>(env, token);
  // Tokens met een type (t) zijn tussenstappen van het inloggen, geen sessies.
  if (!data || data.t) throw new HttpError(401, "Sessie verlopen");
  const user = await env.DB.prepare("SELECT id, name, session_version, status, role, legacy FROM users WHERE id = ?")
    .bind(data.u)
    .first<{ id: string; name: string; session_version: number; status: string; role: string; legacy: number }>();
  if (!user || user.session_version !== data.v || user.status !== "active") throw new HttpError(401, "Sessie verlopen");
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    legacy: user.legacy === 1,
    mfa: data.m === 1,
    // Oude tokens zonder iat: aanmelding = verloopdatum − 180 dagen.
    auth_at: typeof data.iat === "number" ? data.iat : data.exp - SESSION_DAYS * 86400_000,
  };
}

/** Alle sessies van deze gebruiker ongeldig maken (uitloggen op alle apparaten). */
export async function logoutAll(env: Env, userId: string): Promise<void> {
  await env.DB.prepare("UPDATE users SET session_version = session_version + 1 WHERE id = ?").bind(userId).run();
}
