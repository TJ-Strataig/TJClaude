'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);

// ------------------------------------------------------------
// Security headers (CSP, framing, sniffing, referrer)
// ------------------------------------------------------------
const CSP = [
  "default-src 'self'",
  // The app still uses inline <script> and on* handlers; tighten later.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// ------------------------------------------------------------
// Optional site-wide password (set APP_PASSWORD when hosting online)
// ------------------------------------------------------------
const APP_PASSWORD = process.env.APP_PASSWORD || '';
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
if (APP_PASSWORD) {
  app.use((req, res, next) => {
    const header = req.headers.authorization || '';
    const [scheme, encoded] = header.split(' ');
    if (scheme === 'Basic' && encoded) {
      const decoded = Buffer.from(encoded, 'base64').toString('utf8');
      const pass = decoded.slice(decoded.indexOf(':') + 1);
      if (safeEqual(pass, APP_PASSWORD)) return next();
    }
    res.setHeader('WWW-Authenticate', 'Basic realm="Meridian", charset="UTF-8"');
    res.status(401).send('Authenticatie vereist');
  });
}

// ------------------------------------------------------------
// Static files — explicit allowlist only (never serve the repo root)
// ------------------------------------------------------------
const sendApp = (req, res) => res.sendFile(path.join(ROOT, 'portfolio-advisor.html'));
app.get('/', sendApp);
app.get('/portfolio-advisor.html', sendApp);
app.get('/vendor/chart.umd.min.js', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.sendFile(path.join(ROOT, 'node_modules/chart.js/dist/chart.umd.js'));
});

// ------------------------------------------------------------
// Simple per-IP rate limiting for API routes
// ------------------------------------------------------------
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) if (now - entry.start > windowMs) hits.delete(ip);
  }, windowMs).unref();
  return (req, res, next) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    let entry = hits.get(ip);
    if (!entry || now - entry.start > windowMs) { entry = { start: now, count: 0 }; hits.set(ip, entry); }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.start + windowMs - now) / 1000));
      return res.status(429).json({ error: 'Te veel verzoeken. Probeer het over een minuut opnieuw.' });
    }
    next();
  };
}

app.use('/api', express.json({ limit: '12mb' }));

app.get('/api/check-key', (req, res) => {
  res.json({ hasEnvKey: !!process.env.ANTHROPIC_API_KEY });
});

// ------------------------------------------------------------
// Claude proxy — validated, model-allowlisted, capped
// ------------------------------------------------------------
const ALLOWED_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
// Opus 5.5 and Sonnet 5.5 support server-side refusal fallbacks; Haiku 5.5 does not.
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);
const ALLOWED_EFFORT = new Set(['low', 'medium', 'high']);
const MAX_TOKENS_CAP = 16000;
const MAX_PAUSE_CONTINUATIONS = 3;

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) return false;
  return messages.every(m =>
    m && (m.role === 'user' || m.role === 'assistant') &&
    (typeof m.content === 'string' || Array.isArray(m.content))
  );
}

app.post('/api/claude', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const { model, messages, max_tokens, effort, web_search } = req.body || {};
  if (!ALLOWED_MODELS.has(model)) return res.status(400).json({ error: 'Model niet toegestaan.' });
  if (!validateMessages(messages)) return res.status(400).json({ error: 'Ongeldige berichten.' });

  const apiKey = req.headers['x-api-key'] || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Geen API key. Stel ANTHROPIC_API_KEY in op de server of voer een key in bij API Configuratie.' });
  }

  const params = {
    model,
    max_tokens: Math.min(Math.max(parseInt(max_tokens, 10) || MAX_TOKENS_CAP, 256), MAX_TOKENS_CAP),
    messages: messages.slice(),
    output_config: { effort: ALLOWED_EFFORT.has(effort) ? effort : 'medium' }
  };
  if (web_search) {
    params.tools = [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5 }];
  }

  const client = new Anthropic({ apiKey, maxRetries: 2 });
  const useFallback = FALLBACK_MODELS.has(model);

  try {
    let response;
    for (let i = 0; i <= MAX_PAUSE_CONTINUATIONS; i++) {
      response = useFallback
        ? await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : await client.messages.create(params);
      // Server tools (web search) can pause a long turn — resume it.
      if (response.stop_reason !== 'pause_turn') break;
      params.messages = [...params.messages, { role: 'assistant', content: response.content }];
    }

    if (response.stop_reason === 'refusal') {
      return res.json({
        content: [],
        stop_reason: 'refusal',
        refusal: response.stop_details ? response.stop_details.explanation : null
      });
    }

    const text = response.content
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('\n');
    res.json({ content: [{ type: 'text', text }], stop_reason: response.stop_reason, model: response.model });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return res.status(401).json({ error: 'Ongeldige API key.' });
    } else if (err instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: 'Rate limit bij Anthropic bereikt. Probeer het later opnieuw.' });
    } else if (err instanceof Anthropic.BadRequestError) {
      return res.status(400).json({ error: 'Verzoek geweigerd door de API: ' + err.message });
    } else if (err instanceof Anthropic.APIError) {
      return res.status(err.status || 502).json({ error: 'API fout: ' + err.message });
    }
    console.error('Claude proxy fout:', err);
    res.status(502).json({ error: 'Kan geen verbinding maken met de Anthropic API.' });
  }
});

// ------------------------------------------------------------
// Market quotes — server-side (replaces third-party CORS proxies)
// ------------------------------------------------------------
const SYMBOL_RE = /^[A-Za-z0-9.^=\-]{1,24}$/;
const quoteCache = new Map();
const QUOTE_TTL = 60_000;

app.get('/api/quote', rateLimit({ windowMs: 60_000, max: 120 }), async (req, res) => {
  const symbol = String(req.query.symbol || '');
  if (!SYMBOL_RE.test(symbol)) return res.status(400).json({ error: 'Ongeldig symbool.' });

  const cached = quoteCache.get(symbol);
  if (cached && Date.now() - cached.time < QUOTE_TTL) return res.json(cached.data);

  try {
    const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?range=1d&interval=1m';
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Meridian/2.0)' },
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) return res.status(502).json({ error: 'Koersbron gaf status ' + resp.status });
    const data = await resp.json();
    if (!data.chart || !data.chart.result) return res.status(404).json({ error: 'Geen koersdata.' });
    quoteCache.set(symbol, { data, time: Date.now() });
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'Koersbron niet bereikbaar.' });
  }
});

app.use((req, res) => res.status(404).send('Niet gevonden'));

app.listen(PORT, () => {
  console.log(`Meridian draait op http://localhost:${PORT}` + (APP_PASSWORD ? ' (wachtwoord actief)' : ''));
});
