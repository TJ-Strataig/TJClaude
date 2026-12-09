// Single-owner authentication: passkey (user verification required) + TOTP.
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';
import {
  toB64url, fromB64url, randomToken, sha256Hex, safeEqual,
  encryptText, decryptText, newTotpSecret, totpUri, verifyTotp,
  newRecoveryCode, normalizeRecoveryCode, getCookie, setCookie, json, err
} from './lib.js';

export const SESSION_COOKIE = '__Host-meridian_s';

const MIN = 60, HOUR = 3600, DAY = 86400;
const STAGE_TTL = { setup: 15 * MIN, login: 5 * MIN, mfa: 5 * MIN, recovery: 10 * MIN, full: 7 * DAY };
const FULL_IDLE = 12 * HOUR;          // log out after 12 h of inactivity
const FRESH_AUTH = 10 * MIN;          // sensitive actions need a login this recent
const FAIL_WINDOW = 15 * MIN, FAIL_MAX_IP = 10, FAIL_MAX_GLOBAL = 50;

const now = () => Math.floor(Date.now() / 1000);

// ---------- relying party ----------
function rp(request, env) {
  const url = new URL(request.url);
  return { rpID: env.RP_ID || url.hostname, origin: env.ORIGIN || url.origin };
}

// ---------- owner / credentials ----------
async function getOwner(env) {
  return env.DB.prepare('SELECT * FROM owner WHERE id = 1').first();
}
async function listCredentials(env) {
  const { results } = await env.DB.prepare('SELECT * FROM credentials ORDER BY created_at').all();
  return results;
}
async function storeCredential(env, info, name) {
  const c = info.credential;
  await env.DB.prepare('INSERT INTO credentials (id, public_key, counter, transports, name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(c.id, toB64url(c.publicKey), c.counter, JSON.stringify(c.transports || []), name, now()).run();
}

// ---------- sessions ----------
async function createSession(env, stage, extra = {}) {
  const id = randomToken(32);
  const t = now();
  await env.DB.prepare('INSERT INTO sessions (id_hash, stage, challenge, created_at, authed_at, expires_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(await sha256Hex(id), stage, extra.challenge || null, t, stage === 'full' ? t : null, t + STAGE_TTL[stage], t).run();
  return { cookie: setCookie(SESSION_COOKIE, id, STAGE_TTL[stage]) };
}
// Replace a session with a fresh ID at a new stage (prevents session fixation)
async function promoteSession(env, session, stage) {
  await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(session.id_hash).run();
  return createSession(env, stage);
}
export async function getSession(request, env) {
  const id = getCookie(request, SESSION_COOKIE);
  if (!id || id.length > 100) return null;
  const idHash = await sha256Hex(id);
  const s = await env.DB.prepare('SELECT * FROM sessions WHERE id_hash = ?').bind(idHash).first();
  if (!s) return null;
  const t = now();
  if (s.expires_at < t || (s.stage === 'full' && t - s.last_seen > FULL_IDLE)) {
    await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(idHash).run();
    return null;
  }
  if (s.stage === 'full' && t - s.last_seen > 60) {
    await env.DB.prepare('UPDATE sessions SET last_seen = ? WHERE id_hash = ?').bind(t, idHash).run();
  }
  return s;
}
const clearCookie = setCookie(SESSION_COOKIE, '', 0);
function isFresh(session) {
  return session.authed_at && now() - session.authed_at <= FRESH_AUTH;
}

// ---------- rate limiting of failures ----------
function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'local';
}
async function tooManyFailures(request, env) {
  const t = now();
  const rows = await env.DB.prepare('SELECT key, count, window_start FROM attempts WHERE key IN (?, ?)')
    .bind('ip:' + clientIp(request), 'global').all();
  for (const r of rows.results) {
    if (t - r.window_start > FAIL_WINDOW) continue;
    if (r.key === 'global' ? r.count >= FAIL_MAX_GLOBAL : r.count >= FAIL_MAX_IP) return true;
  }
  return false;
}
// `global` failures (TOTP after a valid passkey, setup token) also count toward an
// instance-wide limit. Passkey failures only count per IP, so strangers can't lock you out.
async function recordFailure(request, env, { global = false } = {}) {
  const t = now();
  const keys = ['ip:' + clientIp(request)];
  if (global) keys.push('global');
  for (const key of keys) {
    await env.DB.prepare(
      `INSERT INTO attempts (key, count, window_start) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN ? - window_start > ? THEN 1 ELSE count + 1 END,
         window_start = CASE WHEN ? - window_start > ? THEN ? ELSE window_start END`
    ).bind(key, t, t, FAIL_WINDOW, t, FAIL_WINDOW, t).run();
  }
}
const rateLimited = () => err('Te veel mislukte pogingen. Probeer het over 15 minuten opnieuw.', 429);

// ---------- TOTP & recovery codes ----------
async function ownerTotpSecret(env, owner) {
  return decryptText(env, owner.totp_secret_enc, 'totp');
}
async function checkOwnerTotp(env, owner, code) {
  const step = await verifyTotp(await ownerTotpSecret(env, owner), code, owner.totp_last_step);
  if (!step) return false;
  await env.DB.prepare('UPDATE owner SET totp_last_step = ? WHERE id = 1').bind(step).run();
  return true;
}
async function issueRecoveryCodes(env) {
  const codes = Array.from({ length: 10 }, newRecoveryCode);
  const stmts = [env.DB.prepare('DELETE FROM recovery_codes')];
  for (const c of codes) {
    stmts.push(env.DB.prepare('INSERT INTO recovery_codes (code_hash) VALUES (?)').bind(await sha256Hex(normalizeRecoveryCode(c))));
  }
  await env.DB.batch(stmts);
  return codes;
}
// Atomically consumes a recovery code; returns true if it was valid and unused
async function consumeRecoveryCode(env, code) {
  const hash = await sha256Hex(normalizeRecoveryCode(code));
  const res = await env.DB.prepare('UPDATE recovery_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL')
    .bind(now(), hash).run();
  return res.meta.changes === 1;
}

// ---------- WebAuthn option builders ----------
async function registrationOptions(request, env, owner, existing) {
  const { rpID } = rp(request, env);
  return generateRegistrationOptions({
    rpName: 'Meridian',
    rpID,
    userName: 'eigenaar',
    userDisplayName: 'Meridian eigenaar',
    userID: fromB64url(owner.user_handle),
    attestationType: 'none',
    excludeCredentials: existing.map(c => ({ id: c.id, transports: JSON.parse(c.transports || '[]') })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
  });
}
async function verifyRegistration(request, env, session, response) {
  const { rpID, origin } = rp(request, env);
  try {
    const v = await verifyRegistrationResponse({
      response, expectedChallenge: session.challenge || '', expectedOrigin: origin,
      expectedRPID: rpID, requireUserVerification: true
    });
    return v.verified ? v.registrationInfo : null;
  } catch (e) {
    return null;
  }
}
async function setChallenge(env, session, challenge) {
  await env.DB.prepare('UPDATE sessions SET challenge = ? WHERE id_hash = ?').bind(challenge, session.id_hash).run();
}

// ============================================================
// Route handlers
// ============================================================

export async function status(request, env) {
  const owner = await getOwner(env);
  const s = await getSession(request, env);
  const setupComplete = !!(owner && owner.setup_complete);
  const out = { setupComplete, stage: s ? s.stage : null };
  if (!setupComplete) {
    out.missing = [];
    if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 24) out.missing.push('SETUP_TOKEN (min. 24 tekens)');
    if (!env.VAULT_KEY || env.VAULT_KEY.length < 32) out.missing.push('VAULT_KEY (min. 32 tekens)');
    if (!env.ANTHROPIC_API_KEY) out.missing.push('ANTHROPIC_API_KEY');
  }
  return json(out);
}

// ---- Setup (only while no owner has completed setup) ----
export async function setupStart(request, env, body) {
  const owner0 = await getOwner(env);
  if (owner0 && owner0.setup_complete) return err('Setup is al voltooid.', 403);
  if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 24) return err('SETUP_TOKEN is niet (veilig) ingesteld op de server.', 500);
  if (await tooManyFailures(request, env)) return rateLimited();
  if (!(await safeEqual(body.token || '', env.SETUP_TOKEN))) {
    await recordFailure(request, env, { global: true });
    return err('Ongeldig setup-token.', 403);
  }
  // (Re)start an unfinished setup from scratch
  await env.DB.batch([
    env.DB.prepare('DELETE FROM credentials'),
    env.DB.prepare('DELETE FROM sessions'),
    env.DB.prepare('DELETE FROM recovery_codes'),
    env.DB.prepare('INSERT OR REPLACE INTO owner (id, user_handle, setup_complete, totp_last_step, created_at) VALUES (1, ?, 0, 0, ?)')
      .bind(randomToken(32), now())
  ]);
  const owner = await getOwner(env);
  const options = await registrationOptions(request, env, owner, []);
  const { cookie } = await createSession(env, 'setup', { challenge: options.challenge });
  return json({ options }, 200, { 'Set-Cookie': cookie });
}

export async function setupPasskey(request, env, body, session) {
  if (!session || session.stage !== 'setup') return err('Setup-sessie verlopen. Begin opnieuw.', 401);
  const info = await verifyRegistration(request, env, session, body.response);
  if (!info) return err('Passkey kon niet worden geverifieerd.', 400);
  await storeCredential(env, info, body.name || 'Passkey 1');
  const secret = newTotpSecret();
  await env.DB.prepare('UPDATE owner SET totp_secret_enc = ?, totp_last_step = 0 WHERE id = 1')
    .bind(await encryptText(env, secret, 'totp')).run();
  await setChallenge(env, session, null);
  return json({ secret, otpauth: totpUri(secret) });
}

export async function setupTotp(request, env, body, session) {
  if (!session || session.stage !== 'setup') return err('Setup-sessie verlopen. Begin opnieuw.', 401);
  const owner = await getOwner(env);
  const creds = await listCredentials(env);
  if (!owner || !owner.totp_secret_enc || creds.length === 0) return err('Registreer eerst een passkey.', 400);
  if (!(await checkOwnerTotp(env, owner, body.code))) return err('Code klopt niet. Controleer de tijd op je telefoon.', 400);
  const recoveryCodes = await issueRecoveryCodes(env);
  await env.DB.prepare('UPDATE owner SET setup_complete = 1 WHERE id = 1').run();
  const { cookie } = await promoteSession(env, session, 'full');
  return json({ recoveryCodes }, 200, { 'Set-Cookie': cookie });
}

// ---- Login: passkey, then TOTP ----
export async function loginOptions(request, env) {
  const owner = await getOwner(env);
  if (!owner || !owner.setup_complete) return err('Nog niet ingericht.', 409);
  if (await tooManyFailures(request, env)) return rateLimited();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()).run();
  const creds = await listCredentials(env);
  const { rpID } = rp(request, env);
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    allowCredentials: creds.map(c => ({ id: c.id, transports: JSON.parse(c.transports || '[]') }))
  });
  const { cookie } = await createSession(env, 'login', { challenge: options.challenge });
  return json({ options }, 200, { 'Set-Cookie': cookie });
}

export async function loginVerify(request, env, body, session) {
  if (!session || session.stage !== 'login') return err('Inlogsessie verlopen. Probeer opnieuw.', 401);
  if (await tooManyFailures(request, env)) return rateLimited();
  const response = body.response || {};
  const cred = await env.DB.prepare('SELECT * FROM credentials WHERE id = ?').bind(String(response.id || '')).first();
  const { rpID, origin } = rp(request, env);
  let verified = false, newCounter = 0;
  if (cred) {
    try {
      const v = await verifyAuthenticationResponse({
        response, expectedChallenge: session.challenge || '', expectedOrigin: origin, expectedRPID: rpID,
        requireUserVerification: true,
        credential: { id: cred.id, publicKey: fromB64url(cred.public_key), counter: cred.counter,
          transports: JSON.parse(cred.transports || '[]') }
      });
      verified = v.verified;
      newCounter = v.authenticationInfo.newCounter;
    } catch (e) { verified = false; }
  }
  if (!verified) {
    await recordFailure(request, env);
    return err('Passkey niet herkend.', 401);
  }
  await env.DB.prepare('UPDATE credentials SET counter = ?, last_used_at = ? WHERE id = ?').bind(newCounter, now(), cred.id).run();
  const { cookie } = await promoteSession(env, session, 'mfa');
  return json({ next: 'totp' }, 200, { 'Set-Cookie': cookie });
}

// Second factor: TOTP code, or a one-time recovery code if the authenticator is lost
export async function loginTotp(request, env, body, session) {
  if (!session || session.stage !== 'mfa') return err('Log eerst in met je passkey.', 401);
  if (await tooManyFailures(request, env)) return rateLimited();
  const owner = await getOwner(env);
  let ok = false, usedRecovery = false;
  if (body.recoveryCode) {
    ok = await consumeRecoveryCode(env, body.recoveryCode);
    usedRecovery = ok;
  } else {
    ok = await checkOwnerTotp(env, owner, body.code);
  }
  if (!ok) {
    await recordFailure(request, env, { global: true });
    return err(body.recoveryCode ? 'Herstelcode ongeldig of al gebruikt.' : 'Code klopt niet.', 401);
  }
  const { cookie } = await promoteSession(env, session, 'full');
  return json({ ok: true, usedRecovery }, 200, { 'Set-Cookie': cookie });
}

// Lost passkey: recovery code + TOTP lets you register a new passkey
export async function recoverStart(request, env, body) {
  const owner = await getOwner(env);
  if (!owner || !owner.setup_complete) return err('Nog niet ingericht.', 409);
  if (await tooManyFailures(request, env)) return rateLimited();
  const totpOk = await checkOwnerTotp(env, owner, body.code);
  const codeOk = totpOk && await consumeRecoveryCode(env, body.recoveryCode);
  if (!totpOk || !codeOk) {
    await recordFailure(request, env);
    return err('Herstelcode of authenticator-code klopt niet.', 401);
  }
  const options = await registrationOptions(request, env, owner, await listCredentials(env));
  const { cookie } = await createSession(env, 'recovery', { challenge: options.challenge });
  return json({ options }, 200, { 'Set-Cookie': cookie });
}

export async function recoverPasskey(request, env, body, session) {
  if (!session || session.stage !== 'recovery') return err('Herstelsessie verlopen.', 401);
  const info = await verifyRegistration(request, env, session, body.response);
  if (!info) return err('Passkey kon niet worden geverifieerd.', 400);
  await storeCredential(env, info, body.name || 'Herstelde passkey');
  const { cookie } = await promoteSession(env, session, 'full');
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
}

export async function logout(request, env, session) {
  if (session) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(session.id_hash).run();
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}

// ---- Account management (full session) ----
export async function account(request, env, session) {
  const creds = await listCredentials(env);
  const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE used_at IS NULL').first();
  return json({
    passkeys: creds.map(c => ({ id: c.id, name: c.name, createdAt: c.created_at, lastUsedAt: c.last_used_at })),
    recoveryCodesLeft: left.n,
    authedAt: session.authed_at,
    fresh: isFresh(session),
    claudeConfigured: !!env.ANTHROPIC_API_KEY
  });
}
const needFresh = () => err('Log opnieuw in om deze wijziging te bevestigen.', 403, { reauth: true });

export async function addPasskeyOptions(request, env, session) {
  if (!isFresh(session)) return needFresh();
  const options = await registrationOptions(request, env, await getOwner(env), await listCredentials(env));
  await setChallenge(env, session, options.challenge);
  return json({ options });
}
export async function addPasskey(request, env, body, session) {
  if (!isFresh(session)) return needFresh();
  const info = await verifyRegistration(request, env, session, body.response);
  await setChallenge(env, session, null);
  if (!info) return err('Passkey kon niet worden geverifieerd.', 400);
  const name = String(body.name || 'Passkey').slice(0, 60);
  await storeCredential(env, info, name);
  return json({ ok: true });
}
export async function deletePasskey(request, env, body, session) {
  if (!isFresh(session)) return needFresh();
  const creds = await listCredentials(env);
  if (creds.length <= 1) return err('Je laatste passkey kan niet worden verwijderd.', 400);
  await env.DB.prepare('DELETE FROM credentials WHERE id = ?').bind(String(body.id || '')).run();
  return json({ ok: true });
}
export async function regenerateRecoveryCodes(request, env, session) {
  if (!isFresh(session)) return needFresh();
  return json({ recoveryCodes: await issueRecoveryCodes(env) });
}
export async function totpResetStart(request, env, session) {
  if (!isFresh(session)) return needFresh();
  const secret = newTotpSecret();
  await env.DB.prepare('UPDATE sessions SET pending = ? WHERE id_hash = ?')
    .bind(await encryptText(env, secret, 'totp-pending'), session.id_hash).run();
  return json({ secret, otpauth: totpUri(secret) });
}
export async function totpResetConfirm(request, env, body, session) {
  if (!isFresh(session)) return needFresh();
  if (!session.pending) return err('Start eerst het opnieuw instellen.', 400);
  const secret = await decryptText(env, session.pending, 'totp-pending');
  const step = await verifyTotp(secret, body.code, 0);
  if (!step) return err('Code klopt niet.', 400);
  await env.DB.batch([
    env.DB.prepare('UPDATE owner SET totp_secret_enc = ?, totp_last_step = ? WHERE id = 1')
      .bind(await encryptText(env, secret, 'totp'), step),
    env.DB.prepare('UPDATE sessions SET pending = NULL WHERE id_hash = ?').bind(session.id_hash)
  ]);
  return json({ ok: true });
}
export async function logoutAll(request, env) {
  await env.DB.prepare('DELETE FROM sessions').run();
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}
