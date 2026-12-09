// Meridian — Cloudflare Worker entry point.
// Every request passes through here first (assets.run_worker_first), so nothing
// but the login page is reachable without a full passkey + TOTP session.
import Anthropic from '@anthropic-ai/sdk';
import * as auth from './auth.js';
import { encryptText, decryptText, json, err } from './lib.js';
import { ensureSchema } from './schema.js';

// ---------- security headers ----------
const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains'
};
// The app still uses inline scripts/handlers; the login page does not.
const CSP_APP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; " +
  "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const CSP_LOGIN = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function withHeaders(response, { csp = CSP_APP, noStore = false } = {}) {
  const r = new Response(response.body, response);
  for (const [k, v] of Object.entries(BASE_HEADERS)) r.headers.set(k, v);
  const type = r.headers.get('Content-Type') || '';
  if (type.includes('text/html')) {
    r.headers.set('Content-Security-Policy', csp);
    r.headers.set('Cache-Control', 'no-store');
  } else if (noStore) {
    r.headers.set('Cache-Control', 'no-store');
  }
  return r;
}

// Files reachable without a session
const PUBLIC_ASSETS = new Set(['/login', '/login.html', '/login.js', '/login.css',
  '/vendor/webauthn.umd.min.js', '/vendor/qrcode.js', '/favicon.svg']);

export default {
  async fetch(request, env, ctx) {
    try {
      await ensureSchema(env);
      return await handle(request, env, ctx);
    } catch (e) {
      console.error('Unhandled error:', e && e.stack || e);
      return withHeaders(err('Interne fout.', 500));
    }
  }
};

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // CSRF: state-changing requests must come from our own origin
  if (method !== 'GET' && method !== 'HEAD') {
    const origin = request.headers.get('Origin');
    if (!origin || origin !== (env.ORIGIN || url.origin)) return withHeaders(err('Ongeldige herkomst.', 403));
  }

  if (path.startsWith('/api/')) return withHeaders(await api(request, env, ctx, url), { noStore: true });

  if (PUBLIC_ASSETS.has(path)) {
    const res = await env.ASSETS.fetch(request);
    return withHeaders(res, { csp: CSP_LOGIN });
  }

  // Everything else requires a full session
  const session = await auth.getSession(request, env);
  if (!session || session.stage !== 'full') {
    if (method === 'GET' && (request.headers.get('Accept') || '').includes('text/html')) {
      return withHeaders(Response.redirect(url.origin + '/login', 302));
    }
    return withHeaders(new Response('Niet ingelogd', { status: 401 }));
  }
  const res = await env.ASSETS.fetch(request);
  return withHeaders(res);
}

async function readJson(request, limit = 3_000_000) {
  const len = parseInt(request.headers.get('Content-Length') || '0', 10);
  if (len > limit) throw Object.assign(new Error('too large'), { status: 413 });
  const text = await request.text();
  if (text.length > limit) throw Object.assign(new Error('too large'), { status: 413 });
  return text ? JSON.parse(text) : {};
}

async function api(request, env, ctx, url) {
  const path = url.pathname;
  const method = request.method;
  let body = {};
  if (method === 'POST' || method === 'PUT' || method === 'DELETE') {
    try { body = await readJson(request, path === '/api/claude' ? 12_000_000 : path === '/api/vault' ? 2_000_000 : 100_000); }
    catch (e) { return err(e.status === 413 ? 'Verzoek te groot.' : 'Ongeldige JSON.', e.status || 400); }
  }
  const session = await auth.getSession(request, env);

  // ---- public auth endpoints ----
  const pub = {
    'GET /api/auth/status':          () => auth.status(request, env),
    'POST /api/setup/start':         () => auth.setupStart(request, env, body),
    'POST /api/setup/passkey':       () => auth.setupPasskey(request, env, body, session),
    'POST /api/setup/totp':          () => auth.setupTotp(request, env, body, session),
    'POST /api/auth/login/options':  () => auth.loginOptions(request, env),
    'POST /api/auth/login/verify':   () => auth.loginVerify(request, env, body, session),
    'POST /api/auth/totp':           () => auth.loginTotp(request, env, body, session),
    'POST /api/auth/recover':        () => auth.recoverStart(request, env, body),
    'POST /api/auth/recover/passkey':() => auth.recoverPasskey(request, env, body, session),
    'POST /api/auth/logout':         () => auth.logout(request, env, session)
  };
  const key = method + ' ' + path;
  if (pub[key]) return pub[key]();

  // ---- everything below needs a full session ----
  if (!session || session.stage !== 'full') return err('Niet ingelogd.', 401);

  const priv = {
    'GET /api/account':                    () => auth.account(request, env, session),
    'POST /api/account/passkeys/options':  () => auth.addPasskeyOptions(request, env, session),
    'POST /api/account/passkeys':          () => auth.addPasskey(request, env, body, session),
    'DELETE /api/account/passkeys':        () => auth.deletePasskey(request, env, body, session),
    'POST /api/account/recovery-codes':    () => auth.regenerateRecoveryCodes(request, env, session),
    'POST /api/account/totp/start':        () => auth.totpResetStart(request, env, session),
    'POST /api/account/totp/confirm':      () => auth.totpResetConfirm(request, env, body, session),
    'POST /api/account/logout-all':        () => auth.logoutAll(request, env),
    'GET /api/vault':                      () => vaultGet(env),
    'PUT /api/vault':                      () => vaultPut(env, body),
    'POST /api/claude':                    () => claude(env, body),
    'GET /api/quote':                      () => quote(request, env, ctx, url)
  };
  if (priv[key]) return priv[key]();
  return err('Niet gevonden.', 404);
}

// ============================================================
// Vault: the whole app state as one encrypted, versioned blob
// ============================================================
// D1 rows max out at 2 MB; ciphertext is base64 (~1.33x), so cap plaintext at 1.4 MB
const VAULT_MAX = 1_400_000;

async function vaultGet(env) {
  const row = await env.DB.prepare('SELECT version, data_enc, updated_at FROM vault WHERE id = 1').first();
  if (!row) return json({ version: 0, data: null });
  return json({ version: row.version, updatedAt: row.updated_at, data: JSON.parse(await decryptText(env, row.data_enc, 'vault')) });
}

async function vaultPut(env, body) {
  const baseVersion = Number(body.version);
  if (!Number.isInteger(baseVersion) || baseVersion < 0) return err('Ongeldige versie.');
  if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return err('Ongeldige data.');
  const plaintext = JSON.stringify(body.data);
  if (plaintext.length > VAULT_MAX) return err('Data te groot om te synchroniseren (max 1,4 MB).', 413);
  const dataEnc = await encryptText(env, plaintext, 'vault');
  const t = Math.floor(Date.now() / 1000);
  // Optimistic concurrency: only write if nobody else wrote since `baseVersion`
  const res = baseVersion === 0
    ? await env.DB.prepare('INSERT OR IGNORE INTO vault (id, version, data_enc, updated_at) VALUES (1, 1, ?, ?)').bind(dataEnc, t).run()
    : await env.DB.prepare('UPDATE vault SET version = version + 1, data_enc = ?, updated_at = ? WHERE id = 1 AND version = ?')
        .bind(dataEnc, t, baseVersion).run();
  if (res.meta.changes !== 1) {
    const cur = await env.DB.prepare('SELECT version FROM vault WHERE id = 1').first();
    return err('Conflict: data is elders gewijzigd.', 409, { version: cur ? cur.version : 0 });
  }
  return json({ version: baseVersion + 1, updatedAt: t });
}

// ============================================================
// Claude proxy
// ============================================================
const ALLOWED_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
// Opus 5.5 and Sonnet 5.5 support server-side refusal fallbacks; Haiku 5.5 does not.
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const ALLOWED_EFFORT = new Set(['low', 'medium', 'high']);
const MAX_TOKENS_CAP = 16000;
const MAX_PAUSE_CONTINUATIONS = 3;

function validMessages(messages) {
  return Array.isArray(messages) && messages.length > 0 && messages.length <= 20 &&
    messages.every(m => m && (m.role === 'user' || m.role === 'assistant') &&
      (typeof m.content === 'string' || Array.isArray(m.content)));
}

async function claude(env, body) {
  const { model, messages, max_tokens, effort, web_search } = body;
  if (!ALLOWED_MODELS.has(model)) return err('Model niet toegestaan.');
  if (!validMessages(messages)) return err('Ongeldige berichten.');
  if (!env.ANTHROPIC_API_KEY) return err('ANTHROPIC_API_KEY is niet ingesteld (wrangler secret put ANTHROPIC_API_KEY).', 500);

  const params = {
    model,
    max_tokens: Math.min(Math.max(parseInt(max_tokens, 10) || MAX_TOKENS_CAP, 256), MAX_TOKENS_CAP),
    messages: messages.slice(),
    output_config: { effort: ALLOWED_EFFORT.has(effort) ? effort : 'medium' }
  };
  if (web_search) params.tools = [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }];

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2 });
  try {
    let response;
    for (let i = 0; i <= MAX_PAUSE_CONTINUATIONS; i++) {
      response = FALLBACK_MODELS.has(model)
        ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await client.messages.create(params);
      // Server tools (web search) may pause a long turn; resume it.
      if (response.stop_reason !== 'pause_turn') break;
      params.messages = [...params.messages, { role: 'assistant', content: response.content }];
    }
    if (response.stop_reason === 'refusal') {
      return json({ content: [], stop_reason: 'refusal', refusal: response.stop_details ? response.stop_details.explanation : null });
    }
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
    return json({ content: [{ type: 'text', text }], stop_reason: response.stop_reason, model: response.model });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return err('Ongeldige Anthropic API key op de server.', 502);
    if (e instanceof Anthropic.RateLimitError) return err('Rate limit bij Anthropic bereikt. Probeer het later opnieuw.', 429);
    if (e instanceof Anthropic.BadRequestError) return err('Verzoek geweigerd door de API: ' + e.message, 400);
    if (e instanceof Anthropic.APIError) return err('API fout: ' + e.message, 502);
    console.error('Claude proxy fout:', e);
    return err('Kan geen verbinding maken met de Anthropic API.', 502);
  }
}

// ============================================================
// Market quotes (Yahoo Finance), cached 60 s at the edge
// ============================================================
const SYMBOL_RE = /^[A-Za-z0-9.^=\-]{1,24}$/;

async function quote(request, env, ctx, url) {
  const symbol = url.searchParams.get('symbol') || '';
  if (!SYMBOL_RE.test(symbol)) return err('Ongeldig symbool.');
  const cache = caches.default;
  const cacheKey = new Request('https://quote-cache.internal/' + encodeURIComponent(symbol));
  const hit = await cache.match(cacheKey);
  if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'application/json' } });

  const upstream = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?range=1d&interval=1m';
  let resp;
  try {
    resp = await fetch(upstream, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Meridian/2.0)' }, signal: AbortSignal.timeout(8000) });
  } catch (e) {
    return err('Koersbron niet bereikbaar.', 502);
  }
  if (!resp.ok) return err('Koersbron gaf status ' + resp.status, 502);
  const data = await resp.json();
  if (!data.chart || !data.chart.result) return err('Geen koersdata.', 404);
  const body = JSON.stringify(data);
  ctx.waitUntil(cache.put(cacheKey, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=60' } })));
  return new Response(body, { headers: { 'Content-Type': 'application/json' } });
}
