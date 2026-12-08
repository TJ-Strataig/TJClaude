/**
 * Cryptografische bouwstenen voor de accounts. Alle sleutels worden met HKDF afgeleid van SESSION_SECRET
 * (zelfde aanpak als de wijnkelder-koppeling), elk met een eigen doel, zodat er geen extra geheim nodig is.
 */
import { Env, HttpError, b64urlDecode, b64urlEncode } from "./util";

const enc = new TextEncoder();
export const PBKDF2_ITERATIONS = 100_000; // maximum van PBKDF2 in Cloudflare Workers

async function baseKey(env: Env): Promise<CryptoKey> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) throw new HttpError(500, "SESSION_SECRET ontbreekt of is te kort");
  return crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), "HKDF", false, ["deriveKey"]);
}

async function hkdfHmacKey(env: Env, purpose: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("wijnnotities-accounts"), info: enc.encode(purpose) },
    await baseKey(env),
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign"],
  );
}

async function hkdfAesKey(env: Env, purpose: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("wijnnotities-accounts"), info: enc.encode(purpose) },
    await baseKey(env),
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** HMAC met een afgeleide sleutel ("pepper"): staat niet in de database, dus een gelekte database alleen is niet genoeg. */
export async function pepper(env: Env, purpose: string, value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hkdfHmacKey(env, purpose), enc.encode(value)));
}

/** Wachtwoord hashen: PBKDF2-SHA256 over HMAC(pepper, wachtwoord), met een unieke salt. */
export async function hashPassword(env: Env, password: string, saltB64?: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = saltB64 ? b64urlDecode(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", await pepper(env, "password-pepper", password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return `pbkdf2-sha256$${iterations}$${b64urlEncode(salt)}$${b64urlEncode(new Uint8Array(bits))}`;
}

export async function verifyPassword(env: Env, password: string, stored: string | null): Promise<boolean> {
  const parts = (stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") {
    // Even veel werk doen als bij een echt account, zodat de responstijd niets verraadt.
    await hashPassword(env, password);
    return false;
  }
  const again = await hashPassword(env, password, parts[2], Number(parts[1]));
  return timingSafeEqual(again, stored!);
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Versleutelen met AES-GCM (bijvoorbeeld het 2FA-geheim). Formaat: base64url(iv || ciphertext). */
export async function encryptText(env: Env, purpose: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await hkdfAesKey(env, purpose), enc.encode(text)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64urlEncode(out);
}

export async function decryptText(env: Env, purpose: string, blob: string): Promise<string> {
  const bytes = b64urlDecode(blob);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, await hkdfAesKey(env, purpose), bytes.slice(12));
  return new TextDecoder().decode(pt);
}

/** Willekeurige, niet te raden code voor e-maillinks. */
export function randomToken(bytes = 32): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Hash van een e-maillink of herstelcode zoals die in de database staat (met pepper). */
export async function tokenHash(env: Env, token: string): Promise<string> {
  return b64urlEncode(await pepper(env, "token-hash", token));
}

export async function sha1Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-1", enc.encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
