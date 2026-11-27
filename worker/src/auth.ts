import { Env, HttpError, b64urlDecode, b64urlEncode } from "./util";

const SESSION_DAYS = 180;
const PBKDF2_ITERATIONS = 100_000; // maximum dat Cloudflare Workers toestaat
const enc = new TextEncoder();

export interface UserRow {
  id: string;
  name: string;
  pin_hash: string | null;
  pin_salt: string | null;
  failed_attempts: number;
  locked_until: number;
  session_version: number;
}

export interface SessionUser {
  id: string;
  name: string;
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

/** Lockout: na elke 5 foute pogingen een blokkade die verdubbelt (5 min, 10, 20 … max 24 uur). */
function lockoutMs(failed: number): number {
  if (failed === 0 || failed % 5 !== 0) return 0;
  const step = failed / 5 - 1;
  return Math.min(5 * 60_000 * 2 ** step, 24 * 3600_000);
}

export async function login(env: Env, userId: string, pin: string): Promise<{ token: string; user: SessionUser }> {
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  if (!user) throw new HttpError(401, "Onbekende gebruiker");
  const now = Date.now();
  if (user.locked_until > now) {
    const min = Math.ceil((user.locked_until - now) / 60_000);
    throw new HttpError(429, `Te veel foute pogingen. Probeer het over ${min} min opnieuw.`);
  }

  let ok = false;
  if (user.pin_hash && user.pin_salt) {
    const { hash } = await hashPin(pin, user.pin_salt);
    ok = timingSafeEqual(hash, user.pin_hash);
  } else {
    const initial = initialPinFor(env, user.id);
    if (!initial) throw new HttpError(503, "Voor deze gebruiker is nog geen pincode ingesteld (INITIAL_PINS).");
    ok = timingSafeEqual(pin, initial);
    if (ok) {
      const { hash, salt } = await hashPin(pin);
      await env.DB.prepare("UPDATE users SET pin_hash = ?, pin_salt = ? WHERE id = ?").bind(hash, salt, user.id).run();
    }
  }

  if (!ok) {
    const failed = user.failed_attempts + 1;
    const lock = lockoutMs(failed);
    await env.DB.prepare("UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?")
      .bind(failed, lock ? now + lock : 0, user.id)
      .run();
    throw new HttpError(401, lock ? `Onjuiste pincode. Account ${Math.round(lock / 60_000)} min geblokkeerd.` : "Onjuiste pincode");
  }

  if (user.failed_attempts || user.locked_until) {
    await env.DB.prepare("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?").bind(user.id).run();
  }
  return { token: await createToken(env, user), user: { id: user.id, name: user.name } };
}

export async function createToken(env: Env, user: Pick<UserRow, "id" | "session_version">): Promise<string> {
  const payload = b64urlEncode(
    enc.encode(JSON.stringify({ u: user.id, v: user.session_version, exp: Date.now() + SESSION_DAYS * 86400_000 })),
  );
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(payload));
  return `${payload}.${b64urlEncode(new Uint8Array(sig))}`;
}

export async function authenticate(req: Request, env: Env): Promise<SessionUser> {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const [payload, sig] = token.split(".");
  if (!payload || !sig) throw new HttpError(401, "Niet ingelogd");
  let valid = false;
  try {
    valid = await crypto.subtle.verify("HMAC", await hmacKey(env), b64urlDecode(sig), enc.encode(payload));
  } catch (e) {
    if (e instanceof HttpError) throw e;
  }
  if (!valid) throw new HttpError(401, "Sessie ongeldig");
  let data: { u: string; v: number; exp: number };
  try {
    data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
  } catch {
    throw new HttpError(401, "Sessie ongeldig");
  }
  if (data.exp < Date.now()) throw new HttpError(401, "Sessie verlopen");
  const user = await env.DB.prepare("SELECT id, name, session_version FROM users WHERE id = ?")
    .bind(data.u)
    .first<{ id: string; name: string; session_version: number }>();
  if (!user || user.session_version !== data.v) throw new HttpError(401, "Sessie verlopen");
  return { id: user.id, name: user.name };
}

/** Pincode wijzigen; alle andere sessies van deze gebruiker worden ongeldig. */
export async function changePin(env: Env, userId: string, current: string, next: string): Promise<string> {
  await login(env, userId, current); // controleert huidige pincode incl. lockout
  const { hash, salt } = await hashPin(next);
  await env.DB.prepare(
    "UPDATE users SET pin_hash = ?, pin_salt = ?, session_version = session_version + 1 WHERE id = ?",
  )
    .bind(hash, salt, userId)
    .run();
  const user = await env.DB.prepare("SELECT id, session_version FROM users WHERE id = ?")
    .bind(userId)
    .first<{ id: string; session_version: number }>();
  return createToken(env, user!);
}
