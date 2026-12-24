/**
 * Accounts met e-mail + wachtwoord + 2FA: een passkey, een code uit een authenticator-app (TOTP) of een code per e-mail.
 * De beheerder gebruikt nooit de e-mailcode.
 *
 * Met een passkey log je in één stap in, zonder wachtwoord (zie passkeys.ts). De passkey vervangt de code; wachtwoord +
 * herstelcode blijft over voor als je apparaat kwijt is.
 *
 * Nieuwe gebruiker: registreren → e-mail bevestigen → inloggen → 2FA kiezen en instellen → wachten op
 * goedkeuring door de beheerder (Tije) → actief, met een eigen privé-omgeving.
 * Kwam de aanmelding via een uitnodigingslink van een groep, dan wordt het account na goedkeuring lid van die groep.
 * Kwam de aanmelding uit een eigen wijnkelder, dan mag het account na goedkeuring met precies die wijnkelder koppelen.
 * Angela, Dorien, Tije: inloggen met pincode → overstappen (e-mail + wachtwoord, e-mail bevestigen, 2FA) → de pincode
 * werkt daarna niet meer. De beheerder krijgt een mail als iemand de overstap afrondt.
 *
 * Beveiliging: wachtwoord ≥ 12 tekens en niet in bekende datalekken (Have I Been Pwned, k-anonimiteit: alleen de eerste
 * 5 tekens van de SHA-1-hash gaan de deur uit); PBKDF2 + geheime pepper; 2FA-geheim versleuteld opgeslagen; elke
 * poging wordt vóór de controle geteld (per account én per netwerk, zodat een buitenstaander je niet vanaf één netwerk
 * kan buitensluiten); foutmeldingen verraden niet of een e-mailadres bestaat; e-maillinks zijn eenmalig en verlopen;
 * bij een gewijzigd wachtwoord of gewijzigde 2FA krijg je een mail.
 */
import { claimCellarRequest, decideCellarRequest, getCellarRequest } from "./cellar";
import { createToken, signPayload, takeDailySlot, releaseDailySlot, verifyPayload, OnBlocked, SessionUser, unblockTime } from "./auth";
import { decryptText, encryptText, hashPassword, randomToken, sha1Hex, timingSafeEqual, tokenHash, verifyPassword } from "./crypto";
import { completeGroupRequest, findGroupLink, getGroupRequest, saveGroupRequest } from "./groupLinks";
import { appLink, mailReady, notifyAdmin, sendMail } from "./mail";
import { ensurePersonalSpace } from "./spaces";
import { eraseAccount } from "./erase";
import { creationOptions, listPasskeys, loginOptions, passkeyOrigin, verifyCreation, verifyLogin } from "./passkeys";
import { newTotpSecret, otpauthUri, verifyTotp } from "./totp";
import { Env, HttpError, randomId, utcDay } from "./util";

const VERIFY_TTL = 24 * 3600_000;
const RESET_TTL = 3600_000;
const UPGRADE_LINK_TTL = 48 * 3600_000; // overstaplink van de beheerder: 2 dagen geldig
const CHALLENGE_TTL = 10 * 60_000;
const NET_FAILED_LIMIT = 10; // foute wachtwoorden per account per netwerk per dag
const ACCOUNT_FAILED_LIMIT = 50; // foute wachtwoorden per account per dag, alle netwerken samen (vangnet)
const CONFIRM_FAILED_LIMIT = 10; // foute wachtwoorden per dag bij bevestigen met je wachtwoord terwijl je bent ingelogd
const TOTP_FAILED_LIMIT = 10; // foute 2FA-codes per account per dag
const IP_LOGIN_LIMIT = 50; // inlogpogingen per netwerk per dag (alle accounts samen)
const IP_PASSKEY_LIMIT = 200; // inlogpogingen met een passkey per netwerk per dag (een passkey is niet te raden; dit remt alleen misbruik)
const RECENT_LOGIN_MS = 10 * 60_000; // zo kort na het inloggen is je wachtwoord niet nog eens nodig om een passkey toe te voegen
const IP_MAIL_LIMIT = 10; // registraties / mails per netwerk per dag
const RECOVERY_CODES = 10;
const EMAIL_CODE_TTL = 10 * 60_000; // inlogcode per e-mail: 10 minuten geldig
const EMAIL_CODE_ATTEMPTS = 5; // pogingen per code
const EMAIL_CODE_SENDS = 10; // codes per account per dag

interface AccountRow {
  id: string;
  name: string;
  email: string | null;
  email_verified: number;
  password_hash: string | null;
  totp_secret_enc: string | null;
  totp_enabled: number;
  totp_last_step: number;
  mfa_method: "totp" | "email" | "passkey" | null;
  passkey_asked_at: number | null;
  last_name: string | null;
  recovery_codes: string;
  status: string;
  role: string;
  legacy: number;
  session_version: number;
}

const GENERIC_LOGIN_ERROR = "E-mailadres of wachtwoord onjuist.";

// ---------- invoer controleren ----------

export function normEmail(v: unknown): string {
  const e = String(v ?? "").trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@<>()",;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) {
    throw new HttpError(400, "Vul een geldig e-mailadres in");
  }
  return e;
}

/** Achternaam (incl. tussenvoegsels, bv. "van der Berg"); alleen zichtbaar voor de beheerder. */
export function normLastName(v: unknown): string {
  const n = String(v ?? "").replace(/\s+/g, " ").trim();
  if (n.length < 1 || n.length > 60 || /[\u0000-\u001f<>]/.test(n)) throw new HttpError(400, "Vul je achternaam in (maximaal 60 tekens)");
  return n;
}

export function normName(v: unknown): string {
  const n = String(v ?? "").replace(/\s+/g, " ").trim();
  if (n.length < 1 || n.length > 40 || /[\u0000-\u001f<>]/.test(n)) throw new HttpError(400, "Vul een naam in van 1 tot 40 tekens");
  return n;
}

/** Hoe vaak komt dit wachtwoord voor in bekende datalekken? null = niet te controleren (dan niet blokkeren). */
async function pwnedCount(password: string): Promise<number | null> {
  try {
    const hash = await sha1Hex(password);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { "Add-Padding": "true", "user-agent": "wijnnotities" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    for (const line of (await res.text()).split("\n")) {
      const [suffix, count] = line.trim().split(":");
      if (suffix === hash.slice(5)) return Number(count) || 0;
    }
    return 0;
  } catch {
    return null;
  }
}

/** Uit de achternaam: de hoofdnaam en de hele naam aan elkaar ("van der Berg" → "Berg", "vanderBerg"), geen losse tussenvoegsels. */
const lastNameParts = (ln?: string | null) => (ln ? [ln.split(" ").at(-1) ?? "", ln.replace(/\s/g, "")] : []);

export async function checkPassword(password: unknown, ctx: { email?: string; name?: string; lastName?: string | null }): Promise<string> {
  const pw = String(password ?? "");
  if (pw.length < 12) throw new HttpError(400, "Kies een wachtwoord van minimaal 12 tekens. Een zin van een paar woorden werkt goed.");
  if (pw.length > 128) throw new HttpError(400, "Een wachtwoord mag maximaal 128 tekens zijn");
  if (/^(.)\1+$/.test(pw)) throw new HttpError(400, "Dit wachtwoord is te eenvoudig");
  const low = pw.toLowerCase();
  const parts = [ctx.email?.split("@")[0], ctx.name, ...lastNameParts(ctx.lastName), "wijnnotities", "wijnproefnotities", "proefnotities", "wachtwoord", "password"].filter((x): x is string => !!x && x.length >= 3);
  if (parts.some((x) => low.includes(x.toLowerCase()))) throw new HttpError(400, "Je wachtwoord mag niet je naam, je e-mailadres, de naam van de app of 'wachtwoord' bevatten");
  const pwned = await pwnedCount(pw);
  if (pwned && pwned > 0) {
    throw new HttpError(400, "Dit wachtwoord komt voor in bekende datalekken en is dus niet veilig. Kies een ander, uniek wachtwoord.");
  }
  return pw;
}

// ---------- e-maillinks ----------

const INVALID_LINK = "Deze link is ongeldig of verlopen. Vraag een nieuwe aan.";

/**
 * Werk dat alleen bij een bestaand (of juist nieuw) account gebeurt, op de achtergrond: zo verraadt de responstijd,
 * of een mislukte mail, niet of een e-mailadres bekend is.
 */
export type Background = (work: Promise<unknown>) => void;
const mailInBackground = (background: Background, work: Promise<unknown>) =>
  background(work.catch((e) => console.error("Mail op de achtergrond mislukt", e)));

async function issueLink(env: Env, userId: string, kind: "verify_email" | "reset_password" | "upgrade", ttl: number): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_tokens WHERE (user_id = ? AND kind = ?) OR expires_at < ?").bind(userId, kind, now),
    env.DB.prepare("INSERT INTO auth_tokens (token_hash, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await tokenHash(env, token), userId, kind, now + ttl, now),
  ]);
  return token;
}

/** Bij wie hoort deze e-maillink? Zonder hem in te wisselen; null als hij ongeldig of verlopen is. */
async function peekLink(env: Env, token: unknown, kind: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT user_id, expires_at FROM auth_tokens WHERE token_hash = ? AND kind = ?")
    .bind(await tokenHash(env, String(token ?? "")), kind)
    .first<{ user_id: string; expires_at: number }>();
  return row && row.expires_at >= Date.now() ? row.user_id : null;
}

/** E-maillink inwisselen (eenmalig). */
async function useLink(env: Env, token: unknown, kind: string): Promise<string> {
  const row = await env.DB.prepare("DELETE FROM auth_tokens WHERE token_hash = ? AND kind = ? RETURNING user_id, expires_at")
    .bind(await tokenHash(env, String(token ?? "")), kind)
    .first<{ user_id: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) throw new HttpError(400, INVALID_LINK);
  return row.user_id;
}

async function sendVerifyMail(env: Env, user: { id: string; name: string; email: string }) {
  const token = await issueLink(env, user.id, "verify_email", VERIFY_TTL);
  await sendMail(env, user.email, "Bevestig je e-mailadres voor Wijnproefnotities", [
    `Hallo ${user.name},`,
    "",
    "Bevestig je e-mailadres via deze link (24 uur geldig):",
    appLink(env, `bevestig/${token}`),
    "",
    "Heb je dit niet zelf aangevraagd? Dan kun je deze mail negeren.",
  ].join("\n"));
}

async function limitIp(env: Env, kind: string, ip: string, limit: number) {
  if ((await takeDailySlot(env, kind, `ip:${ip}`, limit)) === null) {
    throw new HttpError(429, "Te veel pogingen vanaf dit netwerk vandaag. Probeer het morgen opnieuw.");
  }
}

const loadByEmail = (env: Env, email: string) => env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<AccountRow>();
const loadById = (env: Env, id: string) => env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<AccountRow>();

// ---------- registreren ----------

export async function register(env: Env, body: Record<string, unknown>, ip: string, background: Background) {
  if (!mailReady(env)) throw new HttpError(503, "Registreren is nog niet mogelijk: e-mail is nog niet ingesteld.");
  await limitIp(env, "ip_register", ip, IP_MAIL_LIMIT);
  // Voornaam (in de app overal zichtbaar) en achternaam (alleen voor de beheerder).
  const name = normName(body.first_name ?? body.name);
  const lastName = normLastName(body.last_name);
  const email = normEmail(body.email);
  const password = await checkPassword(body.password, { email, name, lastName });
  const generic = { ok: true, message: "Gelukt. Als dit e-mailadres nog niet bij ons bekend was, ontvang je een mail met een bevestigingslink." };

  // Een verlopen link meldt zich hier, vóór er een account is; anders ontbreekt de groep zonder dat iemand het merkt.
  const group = body.group_token ? await findGroupLink(env, body.group_token) : null;

  // Vóór de controle op een bestaand adres: anders verraadt de stand in de wijnkelder of het adres al bekend was.
  const request = body.cellar_code ? await claimCellarRequest(env, body.cellar_code) : null;

  // Ook bij een bestaand adres: het hashen kost merkbaar rekentijd.
  const passwordHash = await hashPassword(env, password);
  const existing = await loadByEmail(env, email);
  if (existing) {
    // Niet verraden dat het adres al bestaat. Wel een nieuwe bevestigingslink als het account daar nog op wacht.
    if (existing.status === "pending_email") mailInBackground(background, sendVerifyMail(env, { id: existing.id, name: existing.name, email }));
    return generic;
  }
  const id = `u_${randomId(9).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const insert = env.DB.prepare(
    `INSERT INTO users (id, name, last_name, email, email_verified, password_hash, status, role, legacy, created_at, session_version)
     VALUES (?, ?, ?, ?, 0, ?, 'pending_email', 'user', 0, ?, 1)`,
  )
    .bind(id, name, lastName, email, passwordHash, Date.now());
  await env.DB.batch([
    insert,
    ...(group ? [saveGroupRequest(env, id, group.id)] : []),
    ...(request ? [
      // Een nieuwe aanvraag vanuit dezelfde wijnkelder (bv. na een typfout in het e-mailadres) vervangt de vorige.
      env.DB.prepare("DELETE FROM cellar_requests WHERE cellar_user_id = ?").bind(request.cellar_user_id),
      env.DB.prepare("INSERT INTO cellar_requests (user_id, cellar_user_id, cellar_user_name, created_at) VALUES (?, ?, ?, ?)")
        .bind(id, request.cellar_user_id, request.cellar_user_name, Date.now()),
    ] : []),
  ]);
  mailInBackground(background, sendVerifyMail(env, { id, name, email }));
  return generic;
}

export async function resendVerification(env: Env, body: Record<string, unknown>, ip: string, background: Background) {
  await limitIp(env, "ip_mail", ip, IP_MAIL_LIMIT);
  const email = normEmail(body.email);
  const u = await loadByEmail(env, email);
  if (u && !u.email_verified && (u.status === "pending_email" || u.legacy === 1)) mailInBackground(background, sendVerifyMail(env, { id: u.id, name: u.name, email }));
  return { ok: true, message: "Als er een account met dit adres op bevestiging wacht, is er een nieuwe link verstuurd." };
}

export async function verifyEmail(env: Env, body: Record<string, unknown>) {
  const userId = await useLink(env, body.token, "verify_email");
  await env.DB.prepare(
    "UPDATE users SET email_verified = 1, status = CASE WHEN status = 'pending_email' THEN 'pending_2fa' ELSE status END WHERE id = ?",
  )
    .bind(userId)
    .run();
  return { ok: true, message: "Je e-mailadres is bevestigd." };
}

// ---------- inloggen ----------

type Challenge = { t: "2fa" | "setup"; u: string; v: number; exp: number };

async function challengeFor(env: Env, u: AccountRow, t: Challenge["t"]) {
  return signPayload(env, { t, u: u.id, v: u.session_version, exp: Date.now() + CHALLENGE_TTL });
}

async function readChallenge(env: Env, token: unknown, t: Challenge["t"]): Promise<AccountRow> {
  const c = await verifyPayload<Challenge>(env, String(token ?? ""));
  if (!c || c.t !== t) throw new HttpError(401, "Deze stap is verlopen. Log opnieuw in.");
  const u = await loadById(env, c.u);
  if (!u || u.session_version !== c.v) throw new HttpError(401, "Deze stap is verlopen. Log opnieuw in.");
  return u;
}

/** Stap 1: e-mail + wachtwoord. Geeft een tussenstap terug (2FA-code invoeren, of 2FA instellen). */
export async function loginPassword(env: Env, body: Record<string, unknown>, ip: string, onBlocked?: OnBlocked) {
  await limitIp(env, "ip_login", ip, IP_LOGIN_LIMIT);
  let email: string;
  try {
    email = normEmail(body.email);
  } catch {
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }
  const password = String(body.password ?? "");
  const u = await loadByEmail(env, email);
  if (!u || !u.password_hash) {
    await verifyPassword(env, password, null); // zelfde rekentijd als bij een bestaand account
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }
  // Elke poging telt vóór de controle (atomisch): per netwerk, en voor het hele account als vangnet.
  // Een buitenstaander die het wachtwoord probeert te raden, blokkeert zo alleen zijn eigen netwerk.
  const netKey = `${u.id}|${ip}`;
  const failedNet = await takeDailySlot(env, "pwnet", netKey, NET_FAILED_LIMIT);
  if (failedNet === null) {
    throw new HttpError(429, `Te veel foute pogingen voor dit account vanaf dit netwerk. Probeer het ${unblockTime()} opnieuw, of via een ander netwerk (bijvoorbeeld mobiel internet).`);
  }
  const failed = await takeDailySlot(env, "pwlogin", u.id, ACCOUNT_FAILED_LIMIT);
  if (failed === null) {
    await releaseDailySlot(env, "pwnet", netKey);
    throw new HttpError(429, `Te veel foute pogingen voor dit account. Probeer het ${unblockTime()} opnieuw.`);
  }
  if (!(await verifyPassword(env, password, u.password_hash))) {
    if (failed >= ACCOUNT_FAILED_LIMIT) onBlocked?.({ id: u.id, name: u.name }, { what: "wachtwoord", scope: "account", limit: ACCOUNT_FAILED_LIMIT });
    else if (failedNet >= NET_FAILED_LIMIT) onBlocked?.({ id: u.id, name: u.name }, { what: "wachtwoord", scope: "netwerk", limit: NET_FAILED_LIMIT });
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }
  await releaseDailySlot(env, "pwnet", netKey);
  await releaseDailySlot(env, "pwlogin", u.id);

  if (u.status === "rejected" || u.status === "disabled") throw new HttpError(403, "Dit account is niet (meer) actief.");
  if (!u.email_verified) {
    throw new HttpError(403, "Bevestig eerst je e-mailadres via de link in je mail. Geen mail ontvangen? Vraag een nieuwe link aan.");
  }
  if (!u.mfa_method) {
    return { stage: "setup_2fa", challenge: await challengeFor(env, u, "setup"), email_allowed: emailMfaAllowed(env, u) };
  }
  if (u.mfa_method === "email") {
    if (u.status === "pending_approval") throw new HttpError(403, PENDING_MESSAGE);
    await sendLoginCode(env, u);
    return { stage: "2fa", method: "email", challenge: await challengeFor(env, u, "2fa") };
  }
  return { stage: "2fa", method: u.mfa_method, challenge: await challengeFor(env, u, "2fa") };
}

const PENDING_MESSAGE = "Je aanmelding wacht nog op goedkeuring door de beheerder. Je krijgt een mail zodra je account actief is.";

// ---------- 2FA per e-mail ----------

/** De beheerder gebruikt een passkey of de authenticator-app; voor e-mailcodes moet e-mail werken. */
const emailMfaAllowed = (env: Env, u: AccountRow) => u.role !== "admin" && mailReady(env);

/** 6 cijfers, gelijk verdeeld (rejection sampling: 4.294.000.000 is een veelvoud van 10^6 onder 2^32). */
function sixDigits(): string {
  for (;;) {
    const x = crypto.getRandomValues(new Uint32Array(1))[0];
    if (x < 4_294_000_000) return String(x % 1_000_000).padStart(6, "0");
  }
}

const codeHash = (env: Env, userId: string, code: string) => tokenHash(env, `mailcode:${userId}:${code}`);

/** Nieuwe inlogcode mailen; een eerdere code vervalt. Max. EMAIL_CODE_SENDS per dag. */
async function sendLoginCode(env: Env, u: AccountRow) {
  if (!u.email || !mailReady(env)) throw new HttpError(503, "Er kan nu geen e-mail worden verstuurd, dus inloggen met een e-mailcode lukt even niet. Probeer het later opnieuw.");
  if ((await takeDailySlot(env, "mailcode", u.id, EMAIL_CODE_SENDS)) === null) {
    throw new HttpError(429, `Er zijn vandaag al ${EMAIL_CODE_SENDS} codes verstuurd. Probeer het ${unblockTime()} opnieuw.`);
  }
  const code = sixDigits();
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO email_codes (user_id, code_hash, expires_at, attempts, created_at) VALUES (?1, ?2, ?3, 0, ?4)
     ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`,
  )
    .bind(u.id, await codeHash(env, u.id, code), now + EMAIL_CODE_TTL, now)
    .run();
  await sendMail(env, u.email, `Je inlogcode voor Wijnproefnotities`, [
    `Hallo ${u.name},`,
    "",
    `Je inlogcode is: ${code}`,
    "",
    "De code is 10 minuten geldig en werkt één keer.",
    "",
    "Probeerde je niet zelf in te loggen? Dan kent iemand anders je wachtwoord. Kies dan meteen een nieuw wachtwoord via 'Wachtwoord vergeten?' op het inlogscherm, en geef deze code aan niemand.",
  ].join("\n"));
}

/** Code controleren: telt elke poging (atomisch), max. EMAIL_CODE_ATTEMPTS per code, en verbruikt de code bij succes. */
async function checkEmailCode(env: Env, u: AccountRow, code: string): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false;
  const row = await env.DB.prepare(
    "UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = ? AND expires_at > ? AND attempts < ? RETURNING code_hash",
  )
    .bind(u.id, Date.now(), EMAIL_CODE_ATTEMPTS)
    .first<{ code_hash: string }>();
  if (!row) return false;
  const h = await codeHash(env, u.id, code);
  if (!timingSafeEqual(h, row.code_hash)) return false;
  const del = await env.DB.prepare("DELETE FROM email_codes WHERE user_id = ? AND code_hash = ?").bind(u.id, h).run();
  return del.meta.changes === 1;
}

/** Nieuwe code sturen tijdens het inloggen. */
export async function resendLoginCode(env: Env, body: Record<string, unknown>) {
  const u = await readChallenge(env, body.challenge, "2fa");
  if (u.mfa_method !== "email") throw new HttpError(400, "Dit account gebruikt geen code per e-mail.");
  await sendLoginCode(env, u);
  return { ok: true, message: "Er is een nieuwe code naar je e-mailadres gestuurd." };
}

/** 2FA instellen: nieuw geheim (nog niet actief tot er een geldige code is ingevoerd). */
async function startTotp(env: Env, u: AccountRow) {
  const secret = newTotpSecret();
  await env.DB.prepare("UPDATE users SET totp_secret_enc = ? WHERE id = ? AND totp_enabled = 0")
    .bind(await encryptText(env, "totp-secret", secret), u.id)
    .run();
  return { secret, uri: otpauthUri(secret, u.email || u.name) };
}

async function newRecoveryCodes(env: Env, userId: string): Promise<string[]> {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const codes = Array.from({ length: RECOVERY_CODES }, () => {
    const b = crypto.getRandomValues(new Uint8Array(10));
    const s = [...b].map((x) => alphabet[x % alphabet.length]).join("");
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
  const hashes = await Promise.all(codes.map((c) => tokenHash(env, `recovery:${c}`)));
  await env.DB.prepare("UPDATE users SET recovery_codes = ? WHERE id = ?").bind(JSON.stringify(hashes), userId).run();
  return codes;
}

/** 2FA aanzetten met een eerste geldige code. */
async function enableTotp(env: Env, u: AccountRow, code: unknown) {
  if (u.mfa_method === "totp") throw new HttpError(409, "2FA met een app staat al aan.");
  if (!u.totp_secret_enc) throw new HttpError(400, "Start eerst het instellen van 2FA.");
  const secret = await decryptText(env, "totp-secret", u.totp_secret_enc);
  const step = await verifyTotp(secret, String(code ?? "").replace(/\s/g, ""), 0);
  if (step === null) throw new HttpError(400, "Deze code klopt niet. Controleer of de tijd op je telefoon goed staat en probeer de nieuwe code.");
  const codes = await newRecoveryCodes(env, u.id);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET totp_enabled = 1, totp_last_step = ?, mfa_method = 'totp' WHERE id = ?").bind(step, u.id),
    dropPasskeys(env, u.id),
  ]);
  return { ...(await finishMfaSetup(env, u)), recovery_codes: codes };
}

/** 2FA per e-mail aanzetten. Het e-mailadres is al bevestigd, dus de mailbox is bewezen van deze gebruiker. */
async function enableEmailMfa(env: Env, u: AccountRow) {
  if (!emailMfaAllowed(env, u)) {
    throw new HttpError(400, u.role === "admin" ? "Als beheerder gebruik je een passkey of een authenticator-app." : "Een code per e-mail kan nu niet: e-mail is niet ingesteld.");
  }
  if (!u.email_verified) throw new HttpError(400, "Bevestig eerst je e-mailadres.");
  if (u.mfa_method === "email") throw new HttpError(409, "2FA per e-mail staat al aan.");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET mfa_method = 'email', totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0, recovery_codes = '[]' WHERE id = ?").bind(u.id),
    dropPasskeys(env, u.id),
  ]);
  return finishMfaSetup(env, u);
}

// ---------- passkeys ----------

/** Een nieuw wachtwoord houdt een vreemde passkey niet tegen; die moet uit de lijst onder Profiel. */
const PASSKEY_WARNING = "Was jij dit niet? Verwijder dan meteen onder Profiel elke passkey die je niet kent, kies daar Uitloggen op alle apparaten, neem een nieuw wachtwoord en laat het de beheerder weten.";
const PASSKEYS_STAY = "Je passkeys blijven werken. Staat er onder Profiel een passkey die je niet kent? Verwijder die dan.";

/** Er is steeds één methode actief: wie teruggaat naar een code, of van wie 2FA wordt uitgezet, raakt de passkeys kwijt. */
const dropPasskeys = (env: Env, userId: string) => env.DB.prepare("DELETE FROM passkeys WHERE user_id = ?").bind(userId);

/**
 * Een nieuwe passkey opslaan. De eerste vervangt de code (uit de app of per e-mail): er komen nieuwe herstelcodes en alle
 * andere sessies vervallen. Een volgende komt er gewoon bij.
 */
async function savePasskey(env: Env, u: AccountRow, body: Record<string, unknown>) {
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Bevestig eerst je e-mailadres.");
  const insert = await verifyCreation(env, u.id, body);
  if (u.mfa_method === "passkey") {
    await insert.run();
    await securityMail(env, u, "Er is een passkey toegevoegd", ["Er is een extra passkey toegevoegd aan je account. Daarmee kan zonder wachtwoord worden ingelogd."],
      PASSKEY_WARNING);
    return { stage: "added", passkeys: await listPasskeys(env, u.id) };
  }
  await env.DB.batch([
    insert,
    env.DB.prepare("UPDATE users SET mfa_method = 'passkey', totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0 WHERE id = ?").bind(u.id),
  ]);
  const codes = await newRecoveryCodes(env, u.id);
  return { ...(await finishMfaSetup(env, u)), recovery_codes: codes };
}

export async function passkeySetupOptions(env: Env, body: Record<string, unknown>) {
  return creationOptions(env, await readChallenge(env, body.challenge, "setup"));
}

export async function passkeySetupVerify(env: Env, body: Record<string, unknown>) {
  return savePasskey(env, await readChallenge(env, body.challenge, "setup"), body);
}

/** Ingelogd een passkey toevoegen. Met je wachtwoord, tenzij je net bent ingelogd: een gestolen sessie is dus niet genoeg. */
export async function passkeyOptionsForSession(env: Env, session: SessionUser, body: Record<string, unknown>) {
  const u = (await loadById(env, session.id))!;
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Bevestig eerst je e-mailadres.");
  if (u.mfa_method) await confirmUnlessRecent(env, session, u, body.password);
  return creationOptions(env, u);
}

async function confirmUnlessRecent(env: Env, session: SessionUser, u: AccountRow, password: unknown) {
  if (session.mfa && Date.now() - session.auth_at < RECENT_LOGIN_MS) return;
  if (!password) throw new HttpError(400, "Bevestig eerst met je wachtwoord.", "password_required");
  await confirmPassword(env, u, password);
}

export async function addPasskeyForSession(env: Env, userId: string, body: Record<string, unknown>) {
  return savePasskey(env, (await loadById(env, userId))!, body);
}

/** Een passkey verwijderen: net als toevoegen met je wachtwoord, tenzij je net bent ingelogd. */
export async function removePasskey(env: Env, session: SessionUser, body: Record<string, unknown>) {
  const userId = session.id;
  const u = (await loadById(env, userId))!;
  await confirmUnlessRecent(env, session, u, body.password);
  // In één stap, zodat er ook bij gelijktijdige verzoeken altijd een passkey overblijft.
  const res = await env.DB.prepare("DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2 AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1")
    .bind(String(body.id ?? ""), userId)
    .run();
  if (!res.meta.changes) throw new HttpError(400, "Je laatste passkey kun je niet verwijderen. Voeg eerst een andere toe, of stap over op een andere manier van inloggen.");
  await securityMail(env, u, "Er is een passkey verwijderd", ["Er is een passkey verwijderd van je account. Daarmee kan niet meer worden ingelogd."], PASSKEY_WARNING);
  return { passkeys: await listPasskeys(env, userId) };
}

/** De eenmalige vraag is beantwoord met "Nu niet". */
export async function dismissPasskeyQuestion(env: Env, userId: string) {
  await env.DB.prepare("UPDATE users SET passkey_asked_at = ? WHERE id = ?").bind(Date.now(), userId).run();
  return { ok: true };
}

export async function passkeyLoginOptions(env: Env, ip: string) {
  await limitIp(env, "ip_passkey", ip, IP_PASSKEY_LIMIT);
  return loginOptions(env);
}

export async function passkeyLogin(env: Env, body: Record<string, unknown>) {
  const u = await loadById(env, await verifyLogin(env, body));
  if (!u || u.mfa_method !== "passkey") throw new HttpError(401, "Deze passkey is niet (meer) bekend. Log in met je e-mailadres en wachtwoord.");
  return finishLogin(env, u, "met je passkey");
}

const MFA_NL = { totp: "authenticator-app", email: "code per e-mail", passkey: "passkey" };

/** Na het instellen of wisselen van 2FA: alle sessies vervallen (bij de overstap ook de pincode); nieuwe aanmelding → wachten op goedkeuring. */
async function finishMfaSetup(env: Env, u: AccountRow) {
  const becomesPending = u.status === "pending_2fa";
  const pinRow = await env.DB.prepare("SELECT pin_hash FROM users WHERE id = ?").bind(u.id).first<{ pin_hash: string | null }>();
  const finishesSwitch = u.legacy === 1 && !!pinRow?.pin_hash; // overstap van pincode naar e-mail + wachtwoord + 2FA
  await env.DB.prepare(
    `UPDATE users SET status = CASE WHEN status = 'pending_2fa' THEN 'pending_approval' ELSE status END,
       pin_hash = NULL, pin_salt = NULL, passkey_asked_at = COALESCE(passkey_asked_at, ?), session_version = session_version + 1 WHERE id = ?`,
  )
    .bind(Date.now(), u.id)
    .run();
  await env.DB.prepare("DELETE FROM email_codes WHERE user_id = ?").bind(u.id).run();
  if (becomesPending) {
    const fullName = [u.name, u.last_name].filter(Boolean).join(" ");
    const [request, group] = await Promise.all([getCellarRequest(env, u.id), getGroupRequest(env, u.id)]);
    await notifyAdmin(env, `Wijnproefnotities: nieuwe aanmelding van ${fullName}`, [
      `${fullName} (${u.email}) heeft zich aangemeld, het e-mailadres bevestigd en 2FA ingesteld.`,
      ...(request ? [`Aangevraagd vanuit de eigen wijnkelder van ${request.cellar_user_name}. Bij goedkeuring mag dit account met die wijnkelder koppelen.`] : []),
      ...(group ? [`Uitgenodigd voor de groep "${group.name}" van ${group.owner_name}. Bij goedkeuring wordt dit account daar lid van.`] : []),
      "",
      `Keur de aanmelding goed of af in de app: ${appLink(env, "beheer")}`,
    ].join("\n"));
    return { stage: "pending_approval", message: "2FA staat aan. Je aanmelding wacht nu op goedkeuring door de beheerder; je krijgt een mail zodra je account actief is." };
  }
  const fresh = (await loadById(env, u.id))!;
  if (finishesSwitch) {
    // Beveiliging: wie de pincode van iemand kent, zou de overstap met een eigen e-mailadres kunnen doen.
    // Daarom krijgt de beheerder bij elke afgeronde overstap een mail, zodat die het kan nagaan.
    await notifyAdmin(env, `Wijnproefnotities: ${u.name} is overgestapt`, [
      `${u.name} is overgestapt van de pincode naar inloggen met e-mail, wachtwoord en 2FA (${MFA_NL[fresh.mfa_method!]}).`,
      `E-mailadres: ${fresh.email}`,
      "",
      `Klopt dit niet (was het niet ${u.name}, of is dit niet het e-mailadres van ${u.name})? Blokkeer het account dan meteen in de app: ${appLink(env, "beheer")}`,
    ].join("\n"));
  }
  await securityMail(env, u, "Je tweestapsverificatie is gewijzigd", [
    `Je tweestapsverificatie (2FA) staat nu op: ${MFA_NL[fresh.mfa_method!]}. Op je andere apparaten ben je uitgelogd.`,
  ]);
  return { stage: "done", token: await createToken(env, fresh, true), user: { id: u.id, name: u.name } };
}

/**
 * Melding aan de gebruiker bij een wijziging aan de beveiliging van het account (wachtwoord, 2FA, verwijderen).
 * Fouten worden gelogd en nooit doorgegeven: de wijziging zelf is dan al gelukt.
 */
export async function securityMail(env: Env, u: { name: string; email: string | null }, subject: string, lines: string[], warn: boolean | string = true) {
  if (!u.email || !mailReady(env)) return;
  const when = new Date().toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", dateStyle: "long", timeStyle: "short" });
  await sendMail(env, u.email, `${subject} (Wijnproefnotities)`, [
    `Hallo ${u.name},`,
    "",
    ...lines,
    "",
    `Tijdstip: ${when} (Nederlandse tijd).`,
    ...(warn === true
      ? ["", "Was jij dit niet? Kies dan meteen een nieuw wachtwoord via 'Wachtwoord vergeten?' op het inlogscherm en laat het de beheerder weten."]
      : warn ? ["", warn] : []),
  ].join("\n")).catch((e) => console.error("Beveiligingsmail mislukt", e));
}

export async function enableEmailWithChallenge(env: Env, body: Record<string, unknown>) {
  return enableEmailMfa(env, await readChallenge(env, body.challenge, "setup"));
}

export async function setupTotpWithChallenge(env: Env, body: Record<string, unknown>) {
  return startTotp(env, await readChallenge(env, body.challenge, "setup"));
}

export async function enableTotpWithChallenge(env: Env, body: Record<string, unknown>) {
  return enableTotp(env, await readChallenge(env, body.challenge, "setup"), body.code);
}

/** Stap 2: 2FA-code (of herstelcode). */
export async function verifySecondFactor(env: Env, body: Record<string, unknown>, onBlocked?: OnBlocked) {
  const u = await readChallenge(env, body.challenge, "2fa");
  const failed = await takeDailySlot(env, "totp", u.id, TOTP_FAILED_LIMIT);
  if (failed === null) throw new HttpError(429, `Te veel foute codes voor dit account. Probeer het ${unblockTime()} opnieuw.`);
  const code = String(body.code ?? "").trim().toLowerCase().replace(/\s/g, "");
  let ok = false;
  if (u.mfa_method === "email") {
    ok = await checkEmailCode(env, u, code);
  } else if (u.mfa_method === "totp" && /^\d{6}$/.test(code) && u.totp_secret_enc) {
    const step = await verifyTotp(await decryptText(env, "totp-secret", u.totp_secret_enc), code, u.totp_last_step);
    if (step !== null) {
      // Atomisch: dezelfde code kan maar één keer gebruikt worden, ook bij gelijktijdige pogingen.
      const res = await env.DB.prepare("UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?").bind(step, u.id, step).run();
      ok = res.meta.changes === 1;
    }
  } else if (/^[a-z0-9]{5}-?[a-z0-9]{5}$/.test(code)) {
    const norm = code.includes("-") ? code : `${code.slice(0, 5)}-${code.slice(5)}`;
    const h = await tokenHash(env, `recovery:${norm}`);
    const list: string[] = JSON.parse(u.recovery_codes || "[]");
    if (list.includes(h)) {
      const res = await env.DB.prepare("UPDATE users SET recovery_codes = ? WHERE id = ? AND recovery_codes = ?")
        .bind(JSON.stringify(list.filter((x) => x !== h)), u.id, u.recovery_codes)
        .run();
      ok = res.meta.changes === 1;
    }
  }
  if (!ok) {
    if (failed >= TOTP_FAILED_LIMIT) onBlocked?.({ id: u.id, name: u.name }, { what: "2fa", scope: "account", limit: TOTP_FAILED_LIMIT });
    throw new HttpError(401, u.mfa_method === "email" ? "Deze code klopt niet of is verlopen. Vraag zo nodig een nieuwe code aan." : "Deze code klopt niet.");
  }
  await releaseDailySlot(env, "totp", u.id);
  return finishLogin(env, u, u.mfa_method === "totp" ? "met je wachtwoord en 2FA-code" : "met je wachtwoord en een herstelcode");
}

/** Laatste stap van elke manier van inloggen: is het account actief? Dan een sessie, en een melding per mail. */
async function finishLogin(env: Env, u: AccountRow, how: string) {
  if (u.status === "pending_approval") throw new HttpError(403, PENDING_MESSAGE);
  if (u.status !== "active") throw new HttpError(403, "Dit account is niet (meer) actief.");
  // Melding per mail (bij de e-mailcode is de mail met de code zelf al de melding).
  if (u.mfa_method !== "email" && u.email && mailReady(env)) {
    const when = new Date().toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", dateStyle: "long", timeStyle: "short" });
    await sendMail(env, u.email, "Er is ingelogd op je Wijnproefnotities-account", [
      `Hallo ${u.name},`,
      "",
      `Op ${when} is er ingelogd op je account ${how}.`,
      "",
      u.mfa_method === "passkey" ? PASSKEY_WARNING
        : "Was jij dit niet? Kies dan meteen een nieuw wachtwoord via 'Wachtwoord vergeten?' op het inlogscherm en laat de beheerder je 2FA opnieuw instellen.",
    ].join("\n")).catch((e) => console.error("Inlogmelding mislukt", e));
  }
  return { token: await createToken(env, u, true), user: { id: u.id, name: u.name } };
}

// ---------- wachtwoord vergeten ----------

async function sendResetMail(env: Env, userId: string, name: string, email: string) {
  const token = await issueLink(env, userId, "reset_password", RESET_TTL);
  await sendMail(env, email, "Nieuw wachtwoord voor Wijnproefnotities", [
    `Hallo ${name},`,
    "",
    "Kies een nieuw wachtwoord via deze link (1 uur geldig):",
    appLink(env, `herstel/${token}`),
    "",
    "Je tweede stap (2FA-code, passkey of herstelcode) blijft daarna nodig om in te loggen.",
    "Heb je dit niet zelf aangevraagd? Dan kun je deze mail negeren; je wachtwoord blijft ongewijzigd.",
  ].join("\n"));
}

export async function forgotPassword(env: Env, body: Record<string, unknown>, ip: string, background: Background) {
  if (!mailReady(env)) throw new HttpError(503, "Wachtwoord herstellen is nog niet mogelijk: e-mail is nog niet ingesteld.");
  await limitIp(env, "ip_mail", ip, IP_MAIL_LIMIT);
  const email = normEmail(body.email);
  const u = await loadByEmail(env, email);
  if (u && u.email_verified && u.password_hash && !["rejected", "disabled"].includes(u.status)) {
    mailInBackground(background, sendResetMail(env, u.id, u.name, email));
  }
  return { ok: true, message: "Als er een account met dit adres bestaat, is er een mail met een herstellink verstuurd." };
}

export async function resetPassword(env: Env, body: Record<string, unknown>) {
  // Eerst het wachtwoord controleren; de link pas inwisselen als dat klopt (een te zwak wachtwoord kost de link dus niet).
  const userId = await peekLink(env, body.token, "reset_password");
  const u = userId ? await loadById(env, userId) : null;
  if (!userId || !u) throw new HttpError(400, INVALID_LINK);
  const pw = await checkPassword(body.password, { email: u.email ?? undefined, name: u.name, lastName: u.last_name });
  await useLink(env, body.token, "reset_password");
  await env.DB.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?")
    .bind(await hashPassword(env, pw), userId)
    .run();
  await securityMail(env, u, "Je wachtwoord is gewijzigd", [
    "Je wachtwoord is gewijzigd via 'Wachtwoord vergeten?'. Op al je apparaten ben je uitgelogd.",
    ...(u.mfa_method === "passkey" ? [PASSKEYS_STAY] : []),
  ], u.mfa_method === "passkey" ? PASSKEY_WARNING : true);
  return { ok: true, message: "Je wachtwoord is gewijzigd. Log in met je passkey, of met je nieuwe wachtwoord en je 2FA-code." };
}

// ---------- ingelogd: eigen account ----------

/** Openbare instellingen voor het inlogscherm. */
export const authConfig = (env: Env) => ({ registration: mailReady(env), contact_email: env.CONTACT_EMAIL || null, passkey_origin: passkeyOrigin(env) });

export async function accountState(env: Env, userId: string) {
  const u = (await loadById(env, userId))!;
  return {
    email: u.email,
    email_verified: u.email_verified === 1,
    has_password: !!u.password_hash,
    mfa_method: u.mfa_method,
    email_mfa_allowed: emailMfaAllowed(env, u),
    recovery_codes_left: JSON.parse(u.recovery_codes || "[]").length,
    needs_upgrade: needsUpgrade(u),
    passkeys: u.mfa_method === "passkey" ? await listPasskeys(env, u.id) : [],
    // Eenmalige vraag aan wie nog een code gebruikt: voortaan met een passkey inloggen?
    ask_passkey: (u.mfa_method === "email" || u.mfa_method === "totp") && !u.passkey_asked_at,
  };
}

/** Overstap voor de pincode-accounts: e-mailadres en wachtwoord instellen; daarna e-mail bevestigen en 2FA instellen. */
export async function startUpgrade(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  const prepared = await prepareUpgrade(env, u, body);
  await saveUpgrade(env, u, prepared);
  return accountState(env, u.id);
}

const needsUpgrade = (u: AccountRow) => u.legacy === 1 && !(u.password_hash && u.mfa_method);

/** Invoer voor de overstap controleren, zonder iets op te slaan. */
async function prepareUpgrade(env: Env, u: AccountRow, body: Record<string, unknown>) {
  if (!needsUpgrade(u)) throw new HttpError(400, "Dit account is al overgestapt.");
  if (!mailReady(env)) throw new HttpError(503, "Overstappen kan nog niet: e-mail is nog niet ingesteld.");
  const email = normEmail(body.email);
  const other = await loadByEmail(env, email);
  if (other && other.id !== u.id) throw new HttpError(409, "Dit e-mailadres is al in gebruik.");
  const pw = await checkPassword(body.password, { email, name: u.name, lastName: u.last_name });
  return { email, passwordHash: await hashPassword(env, pw) };
}

/** E-mailadres en wachtwoord opslaan; bij een nieuw adres gaat er een bevestigingsmail uit. */
async function saveUpgrade(env: Env, u: AccountRow, { email, passwordHash }: { email: string; passwordHash: string }) {
  await env.DB.prepare("UPDATE users SET email = ?, email_verified = CASE WHEN email = ? THEN email_verified ELSE 0 END, password_hash = ? WHERE id = ?")
    .bind(email, email, passwordHash, u.id)
    .run();
  const fresh = (await loadById(env, u.id))!;
  if (!fresh.email_verified) await sendVerifyMail(env, { id: u.id, name: u.name, email });
}

/**
 * Overstaplink (beheerder): voor wie de pincode kwijt is. De beheerder maakt de link en geeft hem zelf aan de
 * gebruiker; die stelt er e-mailadres en wachtwoord mee in en gaat daarna verder met e-mail bevestigen en 2FA.
 * Eenmalig, 2 dagen geldig; een nieuwe link maakt de vorige ongeldig.
 */
export async function adminUpgradeLink(env: Env, admin: { id: string }, targetId: string) {
  const u = await loadById(env, targetId);
  if (!u) throw new HttpError(404, "Gebruiker niet gevonden");
  if (u.id === admin.id) throw new HttpError(400, "Dit kun je niet bij je eigen account doen.");
  if (!needsUpgrade(u)) throw new HttpError(409, `${u.name} is al overgestapt; gebruik 'Wachtwoord vergeten?' op het inlogscherm.`);
  if (u.status !== "active") throw new HttpError(409, "Dit account is niet actief.");
  if (!mailReady(env)) throw new HttpError(503, "Overstappen kan nog niet: e-mail is nog niet ingesteld.");
  const token = await issueLink(env, u.id, "upgrade", UPGRADE_LINK_TTL);
  return { link: appLink(env, `overstap/${token}`), expires_at: Date.now() + UPGRADE_LINK_TTL };
}

/** Overstaplink inwisselen: e-mailadres en wachtwoord instellen en een sessie krijgen om de overstap af te maken. */
export async function upgradeWithLink(env: Env, body: Record<string, unknown>, ip: string) {
  await limitIp(env, "ip_upgrade", ip, IP_MAIL_LIMIT);
  const invalid = "Deze overstaplink is ongeldig, al gebruikt of verlopen. Vraag de beheerder om een nieuwe.";
  const userId = await peekLink(env, body.token, "upgrade");
  const u = userId ? await loadById(env, userId) : null;
  if (!u || u.status !== "active") throw new HttpError(400, invalid);
  // Eerst alles controleren; de link pas inwisselen als de invoer klopt (een te zwak wachtwoord kost de link dus niet).
  const prepared = await prepareUpgrade(env, u, body);
  if ((await useLink(env, body.token, "upgrade").catch(() => null)) !== u.id) throw new HttpError(400, invalid);
  await saveUpgrade(env, u, prepared);
  const fresh = (await loadById(env, u.id))!;
  return {
    token: await createToken(env, fresh),
    user: { id: u.id, name: u.name, role: u.role, legacy: true, mfa: false },
  };
}

export async function setupTotpForSession(env: Env, userId: string) {
  const u = (await loadById(env, userId))!;
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Stel eerst je e-mailadres en wachtwoord in en bevestig je e-mailadres.");
  return startTotp(env, u);
}

export async function enableTotpForSession(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Bevestig eerst je e-mailadres.");
  if (u.mfa_method) await confirmPassword(env, u, body.password); // wisselen; bij de overstap is er nog geen 2FA
  return enableTotp(env, u, body.code);
}

export async function enableEmailForSession(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Bevestig eerst je e-mailadres.");
  if (u.mfa_method) await confirmPassword(env, u, body.password); // wisselen; bij de overstap is er nog geen 2FA
  return enableEmailMfa(env, u);
}

/**
 * Ingelogd een gevoelige wijziging bevestigen met het huidige wachtwoord (2FA wisselen, wachtwoord wijzigen, account
 * verwijderen). Max. CONFIRM_FAILED_LIMIT foute wachtwoorden per dag, zodat ook iemand met een gestolen sessie het
 * wachtwoord niet kan raden.
 */
async function confirmPassword(env: Env, u: AccountRow, password: unknown, wrong = "Je wachtwoord klopt niet.") {
  const failed = await takeDailySlot(env, "pwconfirm", u.id, CONFIRM_FAILED_LIMIT);
  if (failed === null) throw new HttpError(429, `Te veel foute wachtwoorden vandaag. Probeer het ${unblockTime()} opnieuw.`);
  if (!u.password_hash || !(await verifyPassword(env, String(password ?? ""), u.password_hash))) throw new HttpError(400, wrong);
  await releaseDailySlot(env, "pwconfirm", u.id);
}

export async function changePassword(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  await confirmPassword(env, u, body.current, "Je huidige wachtwoord klopt niet.");
  const pw = await checkPassword(body.next, { email: u.email ?? undefined, name: u.name, lastName: u.last_name });
  await env.DB.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?")
    .bind(await hashPassword(env, pw), u.id)
    .run();
  await securityMail(env, u, "Je wachtwoord is gewijzigd", [
    "Je wachtwoord is gewijzigd in de app. Op je andere apparaten ben je uitgelogd.",
    ...(u.mfa_method === "passkey" ? [PASSKEYS_STAY] : []),
  ], u.mfa_method === "passkey" ? PASSKEY_WARNING : true);
  return { token: await createToken(env, (await loadById(env, u.id))!, true) };
}

/** Eigen account verwijderen (na bevestigen met het wachtwoord). De beheerder kan zijn eigen account niet verwijderen. */
export async function deleteOwnAccount(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  if (u.role === "admin") throw new HttpError(400, "Als beheerder kun je je eigen account niet verwijderen.");
  await confirmPassword(env, u, body.password);
  await eraseAccount(env, u.id);
  await securityMail(env, u, "Je account is verwijderd", [
    "Je account en je gegevens zijn verwijderd uit Wijnproefnotities, zoals je hebt gevraagd.",
  ], false);
  return { ok: true };
}

// ---------- beheer (alleen Tije, ingelogd met wachtwoord + 2FA) ----------

export async function adminListUsers(env: Env) {
  const rows = await env.DB.prepare(
    `SELECT id, name, last_name, email, email_verified, mfa_method, status, role, legacy, created_at, approved_at, entry_day_limit, entry_week_limit,
       (SELECT r.cellar_user_name FROM cellar_requests r WHERE r.user_id = users.id) AS cellar_request,
       (SELECT s.name FROM group_link_requests g JOIN spaces s ON s.id = g.space_id WHERE g.user_id = users.id) AS group_request,
       (SELECT o.name FROM group_link_requests g JOIN spaces s ON s.id = g.space_id JOIN users o ON o.id = s.owner_id WHERE g.user_id = users.id) AS group_request_by,
       (legacy = 1 AND NOT (password_hash IS NOT NULL AND mfa_method IS NOT NULL)) AS needs_upgrade
     FROM users ORDER BY created_at DESC`,
  ).all<Record<string, unknown> & { id: string }>();
  // Gebruik van de afgelopen 7 dagen, om limieten te kunnen kiezen.
  const days = Array.from({ length: 7 }, (_, i) => utcDay(Date.now() - i * 86400_000));
  const usage = (
    await env.DB.prepare(
      `SELECT user_id, SUM(count) AS week, SUM(CASE WHEN day = ?1 THEN count ELSE 0 END) AS today FROM daily_counters
       WHERE kind = 'entry' AND day IN (${days.map((_, i) => `?${i + 1}`).join(",")}) GROUP BY user_id`,
    )
      .bind(...days)
      .all<{ user_id: string; week: number; today: number }>()
  ).results;
  return rows.results.map((r) => {
    const us = usage.find((x) => x.user_id === r.id);
    return { ...r, entries_today: us?.today ?? 0, entries_week: us?.week ?? 0 };
  });
}

export async function adminAction(env: Env, admin: { id: string }, targetId: string, action: string) {
  const u = await loadById(env, targetId);
  if (!u) throw new HttpError(404, "Gebruiker niet gevonden");
  if (u.id === admin.id && action !== "reset_2fa") throw new HttpError(400, "Dit kun je niet bij je eigen account doen.");
  switch (action) {
    case "approve": {
      if (u.status !== "pending_approval") throw new HttpError(409, "Deze gebruiker wacht niet op goedkeuring.");
      const now = Date.now();
      const activate = env.DB.prepare("UPDATE users SET status = 'active', approved_at = ? WHERE id = ?").bind(now, u.id);
      const request = await getCellarRequest(env, u.id);
      if (request) {
        // Eerst de wijnkelder: lukt dat niet, dan blijft de aanmelding wachten en kan de beheerder het opnieuw proberen.
        await decideCellarRequest(env, admin.id, request, u.id, true);
        await env.DB.batch([
          activate,
          env.DB.prepare("INSERT INTO cellar_grants (user_id, granted_by, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id) DO NOTHING").bind(u.id, admin.id, now),
          // Restant van een ouder account; de wijnkelder heeft net bevestigd dat er geen actieve koppeling meer is.
          env.DB.prepare("DELETE FROM cellar_links WHERE cellar_user_id = ? AND user_id <> ?").bind(request.cellar_user_id, u.id),
          env.DB.prepare("DELETE FROM cellar_requests WHERE user_id = ?").bind(u.id),
        ]);
      } else {
        await activate.run();
      }
      await ensurePersonalSpace(env, u.id);
      const joined = await completeGroupRequest(env, u.id);
      if (u.email) {
        await sendMail(env, u.email, "Je Wijnproefnotities-account is goedgekeurd", [
          `Hallo ${u.name},`,
          "",
          "Je account is goedgekeurd. Je kunt nu inloggen:",
          appLink(env, ""),
          ...(joined ? ["", `Je bent meteen lid van de groep "${joined}".`] : []),
          ...(request ? ["", "Koppel daarna je wijnkelder: kies Profiel → Koppel met wijnkelder en bevestig met je eigen passkey."] : []),
        ].join("\n")).catch((e) => console.error("Goedkeuringsmail mislukt", e));
      }
      break;
    }
    case "reject": {
      if (!u.status.startsWith("pending")) throw new HttpError(409, "Alleen een aanmelding die nog niet actief is kan worden afgewezen.");
      const request = await getCellarRequest(env, u.id);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM cellar_requests WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM users WHERE id = ? AND legacy = 0").bind(u.id),
      ]);
      // De wijnkelder toont dan niet langer 'aangevraagd'. Lukt dat niet, dan kan de gebruiker daar toch opnieuw aanvragen.
      if (request) await decideCellarRequest(env, admin.id, request, u.id, false).catch((e) => console.error("Afwijzing doorgeven aan de wijnkelder mislukt", e));
      break;
    }
    case "disable": {
      if (u.status !== "active") throw new HttpError(409, "Dit account is niet actief.");
      await env.DB.prepare("UPDATE users SET status = 'disabled', session_version = session_version + 1 WHERE id = ?").bind(u.id).run();
      break;
    }
    case "enable": {
      if (u.status !== "disabled") throw new HttpError(409, "Dit account is niet geblokkeerd.");
      await env.DB.prepare("UPDATE users SET status = 'active' WHERE id = ?").bind(u.id).run();
      break;
    }
    case "reset_2fa": {
      // Telefoon kwijt: 2FA uit; bij de volgende login stelt de gebruiker 2FA opnieuw in. Alle sessies vervallen.
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE users SET mfa_method = NULL, totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0, recovery_codes = '[]', session_version = session_version + 1 WHERE id = ?",
        ).bind(u.id),
        dropPasskeys(env, u.id),
        env.DB.prepare("DELETE FROM email_codes WHERE user_id = ?").bind(u.id),
      ]);
      await securityMail(env, u, "Je tweestapsverificatie is uitgezet door de beheerder", [
        "De beheerder heeft je tweestapsverificatie (2FA) uitgezet, bijvoorbeeld omdat je je telefoon kwijt bent. Je bent op al je apparaten uitgelogd.",
        "Bij de volgende keer inloggen stel je 2FA opnieuw in.",
      ], "Heb je hier niet om gevraagd? Kies dan meteen een nieuw wachtwoord via 'Wachtwoord vergeten?' op het inlogscherm en neem contact op met de beheerder.");
      break;
    }
    case "delete": {
      if (u.role === "admin") throw new HttpError(400, "Een beheerder kan niet worden verwijderd.");
      await eraseAccount(env, u.id);
      await securityMail(env, u, "Je account is verwijderd", ["De beheerder heeft je account en je gegevens verwijderd uit Wijnproefnotities."], false);
      break;
    }
    default:
      throw new HttpError(400, "Onbekende actie");
  }
  return adminListUsers(env);
}

/** Limiet voor nieuwe proefnotities: leeg = standaard, -1 = onbeperkt, anders 0 t/m 1000. */
function parseLimit(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (n === -1) return -1;
  if (!Number.isInteger(n) || n < 0 || n > 1000) throw new HttpError(400, "Vul een aantal van 0 tot 1000 in, of laat het leeg voor de standaard.");
  return n;
}

export async function adminSetLimits(env: Env, targetId: string, body: Record<string, unknown>) {
  const u = await loadById(env, targetId);
  if (!u) throw new HttpError(404, "Gebruiker niet gevonden");
  if (u.legacy) throw new HttpError(400, "Angela, Dorien en Tije hebben altijd onbeperkt.");
  await env.DB.prepare("UPDATE users SET entry_day_limit = ?, entry_week_limit = ? WHERE id = ?")
    .bind(parseLimit(body.day), parseLimit(body.week), u.id)
    .run();
  return adminListUsers(env);
}
