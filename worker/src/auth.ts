import { Env, HttpError, b64urlDecode, b64urlEncode, utcDay } from "./util";

const SESSION_DAYS = 180;
const PBKDF2_ITERATIONS = 100_000; // maximum dat Cloudflare Workers toestaat
const DAILY_FAILED_LIMIT = 5; // maximaal aantal foute pogingen per gebruiker per dag (UTC), alle IP's en apparaten samen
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
  must_change_pin: boolean;
  role: string; // admin | user
  legacy: boolean; // Angela, Dorien, Tije
  mfa: boolean; // ingelogd met wachtwoord + 2FA (niet met pincode)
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

export async function hashPin(pin: string, saltB64?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltB64 ? b64urlDecode(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return { hash: b64urlEncode(new Uint8Array(bits)), salt: b64urlEncode(salt) };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function initialPinFor(env: Env, userId: string): string | null {
  for (const part of (env.INITIAL_PINS || "").split(",")) {
    const [u, p] = part.split(":").map((s) => s.trim());
    if (u?.toLowerCase() === userId && p && /^\d{4}$/.test(p)) return p;
  }
  return null;
}

export function validPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4}$/.test(pin);
}

/** Te makkelijk te raden: 4× hetzelfde cijfer, oplopend/aflopend, of twee keer hetzelfde paar (1212). */
export function weakPin(pin: string): boolean {
  if (/^(\d)\1{3}$/.test(pin)) return true;
  if ("0123456789".includes(pin) || "9876543210".includes(pin)) return true;
  if (pin.slice(0, 2) === pin.slice(2)) return true;
  return false;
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
export async function takeDailySlot(env: Env, kind: string, userId: string, limit: number): Promise<number | null> {
  const row = await env.DB.prepare(
    `INSERT INTO daily_counters (kind, user_id, day, count) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (kind, user_id, day) DO UPDATE SET count = count + 1 WHERE count < ?4
     RETURNING count`,
  )
    .bind(kind, userId, utcDay(), limit)
    .first<{ count: number }>();
  return row ? row.count : null;
}

export async function releaseDailySlot(env: Env, kind: string, userId: string): Promise<void> {
  await env.DB.prepare("UPDATE daily_counters SET count = MAX(count - 1, 0) WHERE kind = ? AND user_id = ? AND day = ?")
    .bind(kind, userId, utcDay())
    .run();
}

/** Foute pincodes, wachtwoorden en 2FA-codes voor dit account vandaag (alle netwerken samen). */
export async function failedLoginsToday(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare("SELECT COALESCE(SUM(count), 0) AS c FROM daily_counters WHERE kind IN ('login', 'pwlogin', 'totp') AND user_id = ? AND day = ?")
    .bind(userId, utcDay())
    .first<{ c: number }>();
  return row?.c ?? 0;
}

/** Af en toe opruimen: dagtellers en IP-regels (met IP-adressen) ouder dan 30 dagen, verlopen e-maillinks en codes. */
export async function cleanupOld(env: Env, now = Date.now()): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE updated_at < ? AND locked_until < ?").bind(now - 30 * 86400_000, now),
    env.DB.prepare("DELETE FROM daily_counters WHERE day < ?").bind(utcDay(now - 30 * 86400_000)),
    env.DB.prepare("DELETE FROM auth_tokens WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM email_codes WHERE expires_at < ?").bind(now),
  ]);
}

/**
 * Inloggen. Elke poging wordt vóór de controle van de pincode in één databasestap geteld
 * (per gebruiker + IP). De 5e, 10e, … poging zet direct een blokkade (5 min, 10, 20 … max 24 uur),
 * zodat ook veel gelijktijdige pogingen niet langs de blokkade komen.
 */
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

export async function login(env: Env, userId: string, pin: string, ip: string, onBlocked?: OnBlocked): Promise<{ token: string; user: SessionUser }> {
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow & { legacy: number; password_hash: string | null; email_verified: number; status: string }>();
  if (!user || user.legacy !== 1) throw new HttpError(401, "Onbekende gebruiker");
  // Zodra wachtwoord en e-mailadres staan, werkt de pincode niet meer (ook niet de startpincode), ook niet als 2FA is gereset.
  if (user.password_hash && user.email_verified === 1) {
    throw new HttpError(403, "Je account is overgestapt: log in met je e-mailadres, wachtwoord en 2FA-code.");
  }
  if (user.status !== "active") throw new HttpError(403, "Dit account is niet actief.");
  const now = Date.now();

  // Af en toe opruimen (oude IP-regels en dagtellers ouder dan 30 dagen).
  if (Math.random() < 0.05) await cleanupOld(env, now);

  // 1. Dagplafond per account, atomisch vóór de controle van de pincode (ook veel gelijktijdige pogingen komen er niet
  //    langs). Geldt over alle netwerken en apparaten samen; een geslaagde poging telt achteraf niet mee.
  const failedToday = await takeDailySlot(env, "login", user.id, DAILY_FAILED_LIMIT);
  if (failedToday === null) {
    throw new HttpError(429, `Dit account is geblokkeerd tot ${unblockTime(now)} na ${DAILY_FAILED_LIMIT} foute pincodes vandaag. Apparaten waarop je al bent ingelogd blijven werken.`);
  }

  // 2. Pincode controleren.
  let ok = false;
  if (user.pin_hash && user.pin_salt) {
    const { hash } = await hashPin(pin, user.pin_salt);
    ok = timingSafeEqual(hash, user.pin_hash);
  } else {
    const initial = initialPinFor(env, user.id);
    if (initial) {
      ok = timingSafeEqual(pin, initial);
      if (ok) {
        const { hash, salt } = await hashPin(pin);
        await env.DB.prepare("UPDATE users SET pin_hash = ?, pin_salt = ?, pin_is_initial = 1 WHERE id = ?").bind(hash, salt, user.id).run();
        user.pin_is_initial = 1;
      }
    } else {
      await releaseDailySlot(env, "login", user.id);
      throw new HttpError(503, "Voor deze gebruiker is nog geen pincode ingesteld (INITIAL_PINS).");
    }
  }

  if (!ok) {
    // Per netwerk bijhouden (alleen ter informatie, voor de e-mail bij een blokkade).
    await env.DB.prepare(
      `INSERT INTO login_attempts (user_id, ip, failed, updated_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (user_id, ip) DO UPDATE SET failed = failed + 1, updated_at = ?3`,
    )
      .bind(user.id, ip, now)
      .run();
    if (failedToday >= DAILY_FAILED_LIMIT) {
      onBlocked?.({ id: user.id, name: user.name }, { what: "pincode", scope: "account", limit: DAILY_FAILED_LIMIT });
      throw new HttpError(401, `Onjuiste pincode. Dit account is nu geblokkeerd tot ${unblockTime(now)} na ${DAILY_FAILED_LIMIT} foute pincodes vandaag. Apparaten waarop je al bent ingelogd blijven werken.`);
    }
    const left = DAILY_FAILED_LIMIT - failedToday;
    throw new HttpError(401, `Onjuiste pincode. Nog ${left} ${left === 1 ? "poging" : "pogingen"} vandaag; daarna is dit account tot ${unblockTime(now)} geblokkeerd.`);
  }

  // Gelukt: teller voor dit IP wissen en deze poging niet als mislukt meetellen.
  await env.DB.prepare("DELETE FROM login_attempts WHERE user_id = ? AND ip = ?").bind(user.id, ip).run();
  await releaseDailySlot(env, "login", user.id);
  return {
    token: await createToken(env, user),
    user: { id: user.id, name: user.name, must_change_pin: user.pin_is_initial === 1, role: (user as any).role ?? "user", legacy: true, mfa: false, auth_at: now },
  };
}

/** Sessietoken. mfa = ingelogd met wachtwoord + 2FA (vereist voor beheer); iat = tijdstip van de aanmelding. */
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
  const user = await env.DB.prepare("SELECT id, name, session_version, pin_is_initial, status, role, legacy FROM users WHERE id = ?")
    .bind(data.u)
    .first<{ id: string; name: string; session_version: number; pin_is_initial: number; status: string; role: string; legacy: number }>();
  if (!user || user.session_version !== data.v || user.status !== "active") throw new HttpError(401, "Sessie verlopen");
  return {
    id: user.id,
    name: user.name,
    must_change_pin: user.legacy === 1 && data.m !== 1 && user.pin_is_initial === 1,
    role: user.role,
    legacy: user.legacy === 1,
    mfa: data.m === 1,
    // Oude tokens zonder iat: aanmelding = verloopdatum − 180 dagen.
    auth_at: typeof data.iat === "number" ? data.iat : data.exp - SESSION_DAYS * 86400_000,
  };
}

/** Pincode wijzigen; alle andere sessies van deze gebruiker worden ongeldig. */
export async function changePin(env: Env, userId: string, current: string, next: string, ip: string, onBlocked?: OnBlocked): Promise<string> {
  if (next === current) throw new HttpError(400, "Kies een andere pincode dan je huidige");
  if (weakPin(next)) throw new HttpError(400, "Deze pincode is te makkelijk te raden (zoals 1111, 1234 of 1212). Kies een andere.");
  if (next === initialPinFor(env, userId)) throw new HttpError(400, "Kies een andere pincode dan je startpincode");
  await login(env, userId, current, ip, onBlocked); // controleert huidige pincode, met dezelfde blokkade
  const { hash, salt } = await hashPin(next);
  await env.DB.prepare(
    "UPDATE users SET pin_hash = ?, pin_salt = ?, pin_is_initial = 0, session_version = session_version + 1 WHERE id = ?",
  )
    .bind(hash, salt, userId)
    .run();
  const user = await env.DB.prepare("SELECT id, session_version FROM users WHERE id = ?")
    .bind(userId)
    .first<{ id: string; session_version: number }>();
  return createToken(env, user!);
}

/** Alle sessies van deze gebruiker ongeldig maken (uitloggen op alle apparaten). */
export async function logoutAll(env: Env, userId: string): Promise<void> {
  await env.DB.prepare("UPDATE users SET session_version = session_version + 1 WHERE id = ?").bind(userId).run();
}
