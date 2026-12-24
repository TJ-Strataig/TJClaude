/**
 * Passkeys (WebAuthn), net als in de wijnkelder: inloggen met Face ID, vingerafdruk of de pincode van je apparaat.
 *
 * Dit bestand doet alleen het WebAuthn-deel: opdrachten (challenges) uitgeven, antwoorden controleren en sleutels bewaren.
 * Wie wat mag, en wat er met de rest van het account gebeurt, staat in accounts.ts.
 *
 * - Gebruikersverificatie is verplicht: een passkey telt daardoor als twee factoren (het apparaat, plus biometrie of pincode).
 * - Een passkey hoort bij het domein van APP_URL en werkt niet op een ander adres, dus ook niet op een nagemaakte site.
 * - Elke challenge is 5 minuten geldig en werkt één keer.
 */
import {
  AuthenticationResponseJSON, RegistrationResponseJSON,
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { Env, HttpError, b64urlDecode, b64urlEncode, randomId } from "./util";

const CHALLENGE_TTL = 5 * 60_000;
const MAX_PASSKEYS = 10;

interface PasskeyRow {
  id: string;
  user_id: string;
  public_key: string;
  counter: number;
  transports: string;
}

/** Het adres waar passkeys bij horen. */
function relyingParty(env: Env) {
  const url = new URL(env.APP_URL);
  return { rpID: url.hostname, origin: url.origin };
}
export const passkeyOrigin = (env: Env) => relyingParty(env).origin;

async function saveChallenge(env: Env, challenge: string, userId: string | null): Promise<string> {
  const id = randomId(24);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM passkey_challenges WHERE expires_at < ?").bind(now),
    env.DB.prepare("INSERT INTO passkey_challenges (id, user_id, challenge, expires_at) VALUES (?, ?, ?, ?)").bind(id, userId, challenge, now + CHALLENGE_TTL),
  ]);
  return id;
}

/** Challenge inwisselen: verwijderen en teruggeven in één stap, zodat die maar één keer werkt. */
async function takeChallenge(env: Env, id: unknown, userId: string | null): Promise<string> {
  const row = await env.DB.prepare("DELETE FROM passkey_challenges WHERE id = ? AND user_id IS ? RETURNING challenge, expires_at")
    .bind(String(id ?? ""), userId)
    .first<{ challenge: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) throw new HttpError(400, "Dit duurde te lang. Probeer het opnieuw.");
  return row.challenge;
}

export async function listPasskeys(env: Env, userId: string) {
  return (
    await env.DB.prepare("SELECT id, label, backed_up, created_at, last_used_at FROM passkeys WHERE user_id = ? ORDER BY created_at")
      .bind(userId)
      .all<{ id: string; label: string; backed_up: number; created_at: number; last_used_at: number | null }>()
  ).results;
}

// ---------- aanmaken ----------

export async function creationOptions(env: Env, user: { id: string; name: string; email: string | null }) {
  const existing = (
    await env.DB.prepare("SELECT id, transports FROM passkeys WHERE user_id = ?").bind(user.id).all<{ id: string; transports: string }>()
  ).results;
  if (existing.length >= MAX_PASSKEYS) throw new HttpError(400, `Je hebt al ${MAX_PASSKEYS} passkeys. Verwijder er eerst een.`);
  const options = await generateRegistrationOptions({
    rpName: "Wijnproefnotities",
    rpID: relyingParty(env).rpID,
    userID: new TextEncoder().encode(user.id) as Uint8Array<ArrayBuffer>,
    userName: user.email || user.name,
    userDisplayName: user.name,
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({ id: c.id, transports: JSON.parse(c.transports) })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  return { challenge_id: await saveChallenge(env, options.challenge, user.id), options };
}

/** Een nieuwe passkey controleren. Geeft de opdracht om hem op te slaan, zodat de aanroeper die met andere wijzigingen kan bundelen. */
export async function verifyCreation(env: Env, userId: string, body: Record<string, unknown>): Promise<D1PreparedStatement> {
  const challenge = await takeChallenge(env, body.challenge_id, userId);
  const { rpID, origin } = relyingParty(env);
  const result = await verifyRegistrationResponse({
    response: body.response as RegistrationResponseJSON,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  }).catch((e) => { console.warn("Passkey aanmaken geweigerd", e); return null; });
  if (!result?.verified) throw new HttpError(400, "Deze passkey kon niet worden gecontroleerd. Probeer het opnieuw.");
  const { credential, credentialBackedUp } = result.registrationInfo;
  const label = String(body.label ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || "Passkey";
  return env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter, transports, backed_up, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(credential.id, userId, b64urlEncode(credential.publicKey), credential.counter, JSON.stringify(credential.transports ?? []), credentialBackedUp ? 1 : 0, label, Date.now());
}

// ---------- inloggen ----------

/** Zonder e-mailadres: het apparaat laat zelf zien welke passkeys er zijn. */
export async function loginOptions(env: Env) {
  const options = await generateAuthenticationOptions({ rpID: relyingParty(env).rpID, userVerification: "required", allowCredentials: [] });
  return { challenge_id: await saveChallenge(env, options.challenge, null), options };
}

/** Controleert het antwoord van het apparaat en geeft het account waar de passkey bij hoort. */
export async function verifyLogin(env: Env, body: Record<string, unknown>): Promise<string> {
  const challenge = await takeChallenge(env, body.challenge_id, null);
  const response = body.response as AuthenticationResponseJSON | undefined;
  const key = await env.DB.prepare("SELECT id, user_id, public_key, counter, transports FROM passkeys WHERE id = ?")
    .bind(String(response?.id ?? ""))
    .first<PasskeyRow>();
  const unknown = new HttpError(401, "Deze passkey is niet (meer) bekend. Log in met je e-mailadres en wachtwoord.");
  if (!response || !key) throw unknown;
  const { rpID, origin } = relyingParty(env);
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
    credential: { id: key.id, publicKey: b64urlDecode(key.public_key) as Uint8Array<ArrayBuffer>, counter: key.counter, transports: JSON.parse(key.transports) },
  }).catch((e) => { console.warn("Inloggen met passkey geweigerd", e); return null; });
  if (!result?.verified) throw new HttpError(401, "Inloggen met je passkey lukte niet. Probeer het opnieuw.");
  const { newCounter, credentialBackedUp } = result.authenticationInfo;
  const saved = await env.DB.prepare("UPDATE passkeys SET counter = ?, backed_up = ?, last_used_at = ? WHERE id = ?")
    .bind(newCounter, credentialBackedUp ? 1 : 0, Date.now(), key.id)
    .run();
  if (!saved.meta.changes) throw unknown; // net verwijderd
  return key.user_id;
}
