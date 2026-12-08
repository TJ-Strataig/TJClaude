export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  ALLOWED_ORIGINS: string;
  APP_URL: string;
  AI_MODEL: string;
  AI_EFFORT: string;
  ANTHROPIC_API_KEY?: string;
  SESSION_SECRET?: string;
  INITIAL_PINS?: string;
  CONTACT_EMAIL?: string; // contactadres in de privacyverklaring (optioneel)
  AI_DAILY_LIMIT?: string;
  CELLAR_USERS?: string;
  CELLAR_API_URL?: string;
  CELLAR_APP_URL?: string;
  RESEND_API_KEY?: string;
  ALERT_EMAIL?: string;
  MAIL_FROM?: string;
  MAIL_DEV_LOG?: string;
  NEW_USER_AI_DAILY_LIMIT?: string;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
  const h: Record<string, string> = {
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-max-age": "86400",
    vary: "origin",
  };
  if (origin && (allowed.includes("*") || allowed.includes(origin))) {
    h["access-control-allow-origin"] = origin;
  }
  return h;
}

export function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function randomId(bytes = 12): string {
  return b64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Ongeldige JSON");
  }
}

/** Datum (UTC) als YYYY-MM-DD, voor dagtellers. */
export function utcDay(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Basis-securityheaders voor alle antwoorden van de Worker. */
export const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "cross-origin-resource-policy": "same-site",
};
/** CSP voor JSON-antwoorden en geüploade foto's: niets mag worden uitgevoerd of ingebed. */
export const CSP_NONE = "default-src 'none'; frame-ancestors 'none'; sandbox";
/** CSP voor de deelpagina: alleen eigen afbeeldingen en de ingebouwde stijl, geen scripts. */
export const CSP_SHARE = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
