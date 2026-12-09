// Shared helpers: encoding, hashing, encryption, TOTP, cookies, responses.

const enc = new TextEncoder();
const dec = new TextDecoder();

// ---------- base64url ----------
export function toB64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64url(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}
export function randomToken(n = 32) {
  return toB64url(randomBytes(n));
}

// ---------- hashing / comparison ----------
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Constant-time string comparison (hash both sides first so lengths match)
export async function safeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256Hex(String(a)), sha256Hex(String(b))]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

// ---------- AES-256-GCM with the VAULT_KEY secret ----------
let cachedKey = null;
async function vaultKey(env) {
  if (cachedKey) return cachedKey;
  const k = env.VAULT_KEY || '';
  if (k.length < 32) throw new Error('VAULT_KEY ontbreekt of is korter dan 32 tekens');
  // A base64-encoded 32-byte key is used as-is; any other long random string
  // (e.g. from a password manager) is hashed to 32 bytes.
  let raw = null;
  if (/^[A-Za-z0-9+/_-]{43}=?$/.test(k)) {
    try { raw = fromB64url(k.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')); } catch (e) { raw = null; }
  }
  if (!raw || raw.length !== 32) {
    raw = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)));
  }
  cachedKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return cachedKey;
}
// `purpose` is bound as additional authenticated data so ciphertexts can't be swapped between fields
export async function encryptText(env, plaintext, purpose) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(purpose) },
    await vaultKey(env), enc.encode(plaintext));
  return 'v1.' + toB64url(iv) + '.' + toB64url(new Uint8Array(ct));
}
export async function decryptText(env, payload, purpose) {
  const [ver, ivB64, ctB64] = String(payload).split('.');
  if (ver !== 'v1') throw new Error('Onbekend versleutelingsformaat');
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64url(ivB64), additionalData: enc.encode(purpose) },
    await vaultKey(env), fromB64url(ctB64));
  return dec.decode(pt);
}

// ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(str) {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
async function hotp(secretBytes, counter) {
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const o = h[h.length - 1] & 0x0f;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}
export function newTotpSecret() {
  return base32Encode(randomBytes(20));
}
export function totpUri(secret, label = 'Meridian') {
  return 'otpauth://totp/' + encodeURIComponent(label) + '?secret=' + secret +
    '&issuer=Meridian&algorithm=SHA1&digits=6&period=30';
}
// Returns the matched time step, or 0. Accepts ±1 step drift; rejects steps <= lastStep (replay).
export async function verifyTotp(secret, code, lastStep = 0) {
  const digits = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(digits)) return 0;
  const bytes = base32Decode(secret);
  const now = Math.floor(Date.now() / 1000 / 30);
  let match = 0;
  for (const step of [now - 1, now, now + 1]) {
    // Compare all candidates (no early exit) to keep timing uniform
    if (await safeEqual(await hotp(bytes, step), digits) && step > lastStep) match = step;
  }
  return match;
}

// ---------- recovery codes ----------
const RC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export function newRecoveryCode() {
  const bytes = randomBytes(12);
  let s = '';
  for (const b of bytes) s += RC_ALPHABET[b % 32];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
}
export function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ---------- cookies ----------
export function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
export function setCookie(name, value, maxAgeSec) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
}

// ---------- responses ----------
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
  });
}
export function err(message, status = 400, extra = {}) {
  return json({ error: message, ...extra }, status);
}
