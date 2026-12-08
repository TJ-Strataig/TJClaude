/**
 * Accounts met e-mail + wachtwoord + 2FA (TOTP).
 *
 * Nieuwe gebruiker: registreren → e-mail bevestigen → inloggen → 2FA instellen (herstelcodes) → wachten op
 * goedkeuring door de beheerder (Tije) → actief, met een eigen privé-omgeving.
 * Angela, Dorien, Tije: inloggen met pincode → overstappen (e-mail + wachtwoord, e-mail bevestigen, 2FA) → de pincode
 * werkt daarna niet meer.
 *
 * Beveiliging: wachtwoord ≥ 12 tekens en niet in bekende datalekken (Have I Been Pwned, k-anonimiteit: alleen de eerste
 * 5 tekens van de SHA-1-hash gaan de deur uit); PBKDF2 + geheime pepper; 2FA-geheim versleuteld opgeslagen; elke
 * poging wordt vóór de controle geteld (per account en per netwerk); foutmeldingen verraden niet of een e-mailadres
 * bestaat; e-maillinks zijn eenmalig en verlopen.
 */
import { createToken, signPayload, takeDailySlot, releaseDailySlot, verifyPayload, OnBlocked, unblockTime } from "./auth";
import { decryptText, encryptText, hashPassword, randomToken, sha1Hex, tokenHash, verifyPassword } from "./crypto";
import { appLink, mailReady, notifyAdmin, sendMail } from "./mail";
import { ensurePersonalSpace } from "./spaces";
import { newTotpSecret, otpauthUri, verifyTotp } from "./totp";
import { Env, HttpError, randomId } from "./util";

const VERIFY_TTL = 24 * 3600_000;
const RESET_TTL = 3600_000;
const CHALLENGE_TTL = 10 * 60_000;
const ACCOUNT_FAILED_LIMIT = 10; // foute wachtwoorden per account per dag
const TOTP_FAILED_LIMIT = 10; // foute 2FA-codes per account per dag
const IP_LOGIN_LIMIT = 50; // inlogpogingen per netwerk per dag (alle accounts samen)
const IP_MAIL_LIMIT = 10; // registraties / mails per netwerk per dag
const RECOVERY_CODES = 10;

interface AccountRow {
  id: string;
  name: string;
  email: string | null;
  email_verified: number;
  password_hash: string | null;
  totp_secret_enc: string | null;
  totp_enabled: number;
  totp_last_step: number;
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

export async function checkPassword(password: unknown, ctx: { email?: string; name?: string }): Promise<string> {
  const pw = String(password ?? "");
  if (pw.length < 12) throw new HttpError(400, "Kies een wachtwoord van minimaal 12 tekens. Een zin van een paar woorden werkt goed.");
  if (pw.length > 128) throw new HttpError(400, "Een wachtwoord mag maximaal 128 tekens zijn");
  if (/^(.)\1+$/.test(pw)) throw new HttpError(400, "Dit wachtwoord is te eenvoudig");
  const low = pw.toLowerCase();
  const parts = [ctx.email?.split("@")[0], ctx.name, "wijnnotities", "wachtwoord", "password"].filter((x): x is string => !!x && x.length >= 3);
  if (parts.some((x) => low.includes(x.toLowerCase()))) throw new HttpError(400, "Je wachtwoord mag niet je naam, e-mailadres of 'wachtwoord' bevatten");
  const pwned = await pwnedCount(pw);
  if (pwned && pwned > 0) {
    throw new HttpError(400, "Dit wachtwoord komt voor in bekende datalekken en is dus niet veilig. Kies een ander, uniek wachtwoord.");
  }
  return pw;
}

// ---------- e-maillinks ----------

async function issueLink(env: Env, userId: string, kind: "verify_email" | "reset_password", ttl: number): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_tokens WHERE (user_id = ? AND kind = ?) OR expires_at < ?").bind(userId, kind, now),
    env.DB.prepare("INSERT INTO auth_tokens (token_hash, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(await tokenHash(env, token), userId, kind, now + ttl, now),
  ]);
  return token;
}

/** E-maillink inwisselen (eenmalig). */
async function useLink(env: Env, token: unknown, kind: string): Promise<string> {
  const row = await env.DB.prepare("DELETE FROM auth_tokens WHERE token_hash = ? AND kind = ? RETURNING user_id, expires_at")
    .bind(await tokenHash(env, String(token ?? "")), kind)
    .first<{ user_id: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) throw new HttpError(400, "Deze link is ongeldig of verlopen. Vraag een nieuwe aan.");
  return row.user_id;
}

async function sendVerifyMail(env: Env, user: { id: string; name: string; email: string }) {
  const token = await issueLink(env, user.id, "verify_email", VERIFY_TTL);
  await sendMail(env, user.email, "Bevestig je e-mailadres voor Wijnnotities", [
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

export async function register(env: Env, body: Record<string, unknown>, ip: string) {
  if (!mailReady(env)) throw new HttpError(503, "Registreren is nog niet mogelijk: e-mail is nog niet ingesteld.");
  await limitIp(env, "ip_register", ip, IP_MAIL_LIMIT);
  const name = normName(body.name);
  const email = normEmail(body.email);
  const password = await checkPassword(body.password, { email, name });
  const generic = { ok: true, message: "Gelukt. Als dit e-mailadres nog niet bij ons bekend was, ontvang je een mail met een bevestigingslink." };

  const existing = await loadByEmail(env, email);
  if (existing) {
    // Niet verraden dat het adres al bestaat. Wel een nieuwe bevestigingslink als het account daar nog op wacht.
    if (existing.status === "pending_email") await sendVerifyMail(env, { id: existing.id, name: existing.name, email });
    return generic;
  }
  const id = `u_${randomId(9).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  await env.DB.prepare(
    `INSERT INTO users (id, name, email, email_verified, password_hash, status, role, legacy, created_at, session_version, pin_is_initial)
     VALUES (?, ?, ?, 0, ?, 'pending_email', 'user', 0, ?, 1, 0)`,
  )
    .bind(id, name, email, await hashPassword(env, password), Date.now())
    .run();
  await sendVerifyMail(env, { id, name, email });
  return generic;
}

export async function resendVerification(env: Env, body: Record<string, unknown>, ip: string) {
  await limitIp(env, "ip_mail", ip, IP_MAIL_LIMIT);
  const email = normEmail(body.email);
  const u = await loadByEmail(env, email);
  if (u && !u.email_verified && (u.status === "pending_email" || u.legacy === 1)) await sendVerifyMail(env, { id: u.id, name: u.name, email });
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
  const failed = await takeDailySlot(env, "pwlogin", u.id, ACCOUNT_FAILED_LIMIT);
  if (failed === null) {
    throw new HttpError(429, `Te veel foute pogingen voor dit account. Probeer het ${unblockTime()} opnieuw.`);
  }
  if (!(await verifyPassword(env, password, u.password_hash))) {
    if (failed >= ACCOUNT_FAILED_LIMIT) onBlocked?.({ id: u.id, name: u.name }, ACCOUNT_FAILED_LIMIT);
    throw new HttpError(401, GENERIC_LOGIN_ERROR);
  }
  await releaseDailySlot(env, "pwlogin", u.id);

  if (u.status === "rejected" || u.status === "disabled") throw new HttpError(403, "Dit account is niet (meer) actief.");
  if (!u.email_verified) {
    throw new HttpError(403, "Bevestig eerst je e-mailadres via de link in je mail. Geen mail ontvangen? Vraag een nieuwe link aan.");
  }
  if (!u.totp_enabled) return { stage: "setup_2fa", challenge: await challengeFor(env, u, "setup") };
  return { stage: "2fa", challenge: await challengeFor(env, u, "2fa") };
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
  if (u.totp_enabled) throw new HttpError(409, "2FA staat al aan.");
  if (!u.totp_secret_enc) throw new HttpError(400, "Start eerst het instellen van 2FA.");
  const secret = await decryptText(env, "totp-secret", u.totp_secret_enc);
  const step = await verifyTotp(secret, String(code ?? "").replace(/\s/g, ""), 0);
  if (step === null) throw new HttpError(400, "Deze code klopt niet. Controleer of de tijd op je telefoon goed staat en probeer de nieuwe code.");
  const codes = await newRecoveryCodes(env, u.id);
  const becomesPending = u.status === "pending_2fa";
  // Bij de overstap van een pincode-account: alle sessies (met pincode) vervallen, de pincode wordt gewist.
  await env.DB.prepare(
    `UPDATE users SET totp_enabled = 1, totp_last_step = ?, status = CASE WHEN status = 'pending_2fa' THEN 'pending_approval' ELSE status END,
       pin_hash = NULL, pin_salt = NULL, session_version = session_version + 1 WHERE id = ?`,
  )
    .bind(step, u.id)
    .run();
  if (becomesPending) {
    await notifyAdmin(env, `Wijnnotities: nieuwe aanmelding van ${u.name}`, [
      `${u.name} (${u.email}) heeft zich aangemeld, het e-mailadres bevestigd en 2FA ingesteld.`,
      "",
      `Keur de aanmelding goed of af in de app: ${appLink(env, "beheer")}`,
    ].join("\n"));
    return { stage: "pending_approval", recovery_codes: codes, message: "2FA staat aan. Je aanmelding wacht nu op goedkeuring door de beheerder; je krijgt een mail zodra je account actief is." };
  }
  const fresh = (await loadById(env, u.id))!;
  return { stage: "done", recovery_codes: codes, token: await createToken(env, fresh, true), user: { id: u.id, name: u.name } };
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
  if (/^\d{6}$/.test(code) && u.totp_secret_enc) {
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
    if (failed >= TOTP_FAILED_LIMIT) onBlocked?.({ id: u.id, name: u.name }, TOTP_FAILED_LIMIT);
    throw new HttpError(401, "Deze code klopt niet.");
  }
  await releaseDailySlot(env, "totp", u.id);
  if (u.status === "pending_approval") {
    throw new HttpError(403, "Je aanmelding wacht nog op goedkeuring door de beheerder. Je krijgt een mail zodra je account actief is.");
  }
  if (u.status !== "active") throw new HttpError(403, "Dit account is niet (meer) actief.");
  return { token: await createToken(env, u, true), user: { id: u.id, name: u.name } };
}

// ---------- wachtwoord vergeten ----------

export async function forgotPassword(env: Env, body: Record<string, unknown>, ip: string) {
  if (!mailReady(env)) throw new HttpError(503, "Wachtwoord herstellen is nog niet mogelijk: e-mail is nog niet ingesteld.");
  await limitIp(env, "ip_mail", ip, IP_MAIL_LIMIT);
  const email = normEmail(body.email);
  const u = await loadByEmail(env, email);
  if (u && u.email_verified && u.password_hash && !["rejected", "disabled"].includes(u.status)) {
    const token = await issueLink(env, u.id, "reset_password", RESET_TTL);
    await sendMail(env, email, "Nieuw wachtwoord voor Wijnnotities", [
      `Hallo ${u.name},`,
      "",
      "Kies een nieuw wachtwoord via deze link (1 uur geldig):",
      appLink(env, `herstel/${token}`),
      "",
      "Je 2FA-code blijft daarna nodig om in te loggen.",
      "Heb je dit niet zelf aangevraagd? Dan kun je deze mail negeren; je wachtwoord blijft ongewijzigd.",
    ].join("\n"));
  }
  return { ok: true, message: "Als er een account met dit adres bestaat, is er een mail met een herstellink verstuurd." };
}

export async function resetPassword(env: Env, body: Record<string, unknown>) {
  const userId = await useLink(env, body.token, "reset_password");
  const u = (await loadById(env, userId))!;
  const pw = await checkPassword(body.password, { email: u.email ?? undefined, name: u.name });
  await env.DB.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?")
    .bind(await hashPassword(env, pw), userId)
    .run();
  return { ok: true, message: "Je wachtwoord is gewijzigd. Log in met je nieuwe wachtwoord en je 2FA-code." };
}

// ---------- ingelogd: eigen account ----------

export async function accountState(env: Env, userId: string) {
  const u = (await loadById(env, userId))!;
  return {
    email: u.email,
    email_verified: u.email_verified === 1,
    has_password: !!u.password_hash,
    totp_enabled: u.totp_enabled === 1,
    recovery_codes_left: JSON.parse(u.recovery_codes || "[]").length,
    needs_upgrade: u.legacy === 1 && !(u.password_hash && u.totp_enabled === 1),
  };
}

/** Overstap voor de pincode-accounts: e-mailadres en wachtwoord instellen; daarna e-mail bevestigen en 2FA instellen. */
export async function startUpgrade(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  if (u.legacy !== 1 || (u.password_hash && u.totp_enabled)) throw new HttpError(400, "Dit account is al overgestapt.");
  if (!mailReady(env)) throw new HttpError(503, "Overstappen kan nog niet: e-mail is nog niet ingesteld.");
  const email = normEmail(body.email);
  const other = await loadByEmail(env, email);
  if (other && other.id !== u.id) throw new HttpError(409, "Dit e-mailadres is al in gebruik.");
  const pw = await checkPassword(body.password, { email, name: u.name });
  await env.DB.prepare("UPDATE users SET email = ?, email_verified = CASE WHEN email = ? THEN email_verified ELSE 0 END, password_hash = ? WHERE id = ?")
    .bind(email, email, await hashPassword(env, pw), u.id)
    .run();
  const fresh = (await loadById(env, u.id))!;
  if (!fresh.email_verified) await sendVerifyMail(env, { id: u.id, name: u.name, email });
  return accountState(env, u.id);
}

export async function setupTotpForSession(env: Env, userId: string) {
  const u = (await loadById(env, userId))!;
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Stel eerst je e-mailadres en wachtwoord in en bevestig je e-mailadres.");
  return startTotp(env, u);
}

export async function enableTotpForSession(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  if (!u.email_verified || !u.password_hash) throw new HttpError(400, "Bevestig eerst je e-mailadres.");
  return enableTotp(env, u, body.code);
}

export async function changePassword(env: Env, userId: string, body: Record<string, unknown>) {
  const u = (await loadById(env, userId))!;
  if (!u.password_hash || !(await verifyPassword(env, String(body.current ?? ""), u.password_hash))) {
    throw new HttpError(400, "Je huidige wachtwoord klopt niet.");
  }
  const pw = await checkPassword(body.next, { email: u.email ?? undefined, name: u.name });
  await env.DB.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?")
    .bind(await hashPassword(env, pw), u.id)
    .run();
  return { token: await createToken(env, (await loadById(env, u.id))!, true) };
}

// ---------- beheer (alleen Tije, ingelogd met wachtwoord + 2FA) ----------

export async function adminListUsers(env: Env) {
  const rows = await env.DB.prepare(
    "SELECT id, name, email, email_verified, totp_enabled, status, role, legacy, created_at, approved_at FROM users ORDER BY created_at DESC",
  ).all();
  return rows.results;
}

export async function adminAction(env: Env, admin: { id: string }, targetId: string, action: string) {
  const u = await loadById(env, targetId);
  if (!u) throw new HttpError(404, "Gebruiker niet gevonden");
  if (u.id === admin.id && action !== "reset_2fa") throw new HttpError(400, "Dit kun je niet bij je eigen account doen.");
  switch (action) {
    case "approve": {
      if (u.status !== "pending_approval") throw new HttpError(409, "Deze gebruiker wacht niet op goedkeuring.");
      await env.DB.prepare("UPDATE users SET status = 'active', approved_at = ? WHERE id = ?").bind(Date.now(), u.id).run();
      await ensurePersonalSpace(env, u.id);
      if (u.email) {
        await sendMail(env, u.email, "Je Wijnnotities-account is goedgekeurd", [
          `Hallo ${u.name},`,
          "",
          "Je account is goedgekeurd. Je kunt nu inloggen met je e-mailadres, wachtwoord en 2FA-code:",
          appLink(env, ""),
        ].join("\n")).catch((e) => console.error("Goedkeuringsmail mislukt", e));
      }
      break;
    }
    case "reject": {
      if (!u.status.startsWith("pending")) throw new HttpError(409, "Alleen een aanmelding die nog niet actief is kan worden afgewezen.");
      await env.DB.prepare("DELETE FROM users WHERE id = ? AND legacy = 0").bind(u.id).run();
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
      await env.DB.prepare(
        "UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0, recovery_codes = '[]', session_version = session_version + 1 WHERE id = ?",
      )
        .bind(u.id)
        .run();
      break;
    }
    default:
      throw new HttpError(400, "Onbekende actie");
  }
  return adminListUsers(env);
}
