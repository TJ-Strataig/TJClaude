/**
 * E-mailmelding aan de beheerder (ALERT_EMAIL) wanneer een account geblokkeerd raakt: te veel foute pincodes, te veel
 * foute wachtwoorden vanaf één netwerk of voor het hele account, of te veel foute 2FA-codes, op één dag.
 *
 * Verstuurd via Resend (https://resend.com). Geheimen (niet in de code): RESEND_API_KEY en ALERT_EMAIL.
 * Ontbreekt er een, dan wordt er niets verstuurd.
 */
import { BlockInfo, unblockTime } from "./auth";
import { Env, utcDay } from "./util";

const RESEND_URL = "https://api.resend.com/emails";
// Afzender: het eigen domein (MAIL_FROM) zodra dat is ingesteld, anders het testadres van Resend.
const FROM = "Wijnproefnotities <onboarding@resend.dev>";

export interface AlertMail {
  subject: string;
  text: string;
}

/** De tekst van de melding (los van het versturen, zodat die te testen is). */
export function blockedMail(user: { id: string; name: string }, now: number, networks: string[], info: BlockInfo): AlertMail {
  const when = new Date(now).toLocaleString("nl-NL", {
    timeZone: "Europe/Amsterdam", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const what = info.what === "2fa" ? "foute 2FA-codes" : info.what === "pincode" ? "foute pincodes" : "foute wachtwoorden";
  const where = info.what === "wachtwoord" && info.scope === "netwerk" ? " vanaf één netwerk" : "";
  const net = networks.length
    ? `Netwerken met foute pogingen vandaag: ${networks.length} (${networks.slice(0, 5).join(", ")}${networks.length > 5 ? ", …" : ""})`
    : "Netwerken met foute pogingen vandaag: onbekend";
  const effect = info.what === "wachtwoord" && info.scope === "netwerk"
    ? "- Vanaf dat netwerk kan vandaag niet meer met dit account worden ingelogd. Vanaf andere netwerken (bijvoorbeeld mobiel internet) kan dat nog wel."
    : "- Met dit account kan vandaag niet meer worden ingelogd op een nieuw apparaat.";
  return {
    subject: `Wijnproefnotities: account ${user.name} geblokkeerd na ${info.limit} ${what}${where}`,
    text: [
      `Het Wijnproefnotities-account van ${user.name} is geblokkeerd na ${info.limit} ${what}${where} vandaag.`,
      "",
      `Tijdstip: ${when} (Nederlandse tijd)`,
      net,
      "",
      "Wat betekent dit?",
      effect,
      "- Apparaten waarop al is ingelogd blijven werken.",
      `- De blokkade vervalt ${unblockTime(now)}.`,
      info.what === "2fa"
        ? `- Wie 2FA-codes probeert, kende het wachtwoord van ${user.name}. Was dit niet ${user.name} zelf? Laat ${user.name} dan meteen een nieuw wachtwoord kiezen via 'Wachtwoord vergeten?'.`
        : info.what === "pincode"
          ? `- Was dit niet ${user.name} zelf? Laat ${user.name} dan zo snel mogelijk overstappen op inloggen met e-mail, wachtwoord en 2FA (inloggen met de pincode → de app vraagt erom); daarna werkt de pincode niet meer.`
          : `- Was dit niet ${user.name} zelf? Dan probeert iemand het wachtwoord te raden. Zonder de 2FA-code komt diegene niet binnen.`,
      `- Eerder vrijgeven kan in het Cloudflare-dashboard (D1 → wijnapp → Console): DELETE FROM daily_counters WHERE kind IN ('login', 'pwlogin', 'pwnet', 'totp') AND (user_id = '${user.id}' OR substr(user_id, 1, ${user.id.length + 1}) = '${user.id}|');`,
      "",
      "Deze melding is automatisch verstuurd door Wijnproefnotities.",
    ].join("\n"),
  };
}

/** Melding versturen. Fouten worden gelogd en nooit doorgegeven: inloggen mag hier nooit op vastlopen. */
export async function notifyAccountBlocked(env: Env, user: { id: string; name: string }, info: BlockInfo, now = Date.now()): Promise<boolean> {
  const dev = env.MAIL_DEV_LOG === "1";
  if (!dev && (!env.RESEND_API_KEY || !env.ALERT_EMAIL)) {
    console.warn("Blokkade-melding niet verstuurd: RESEND_API_KEY of ALERT_EMAIL ontbreekt");
    return false;
  }
  try {
    // Pincodes: per netwerk in login_attempts (zie login in auth.ts). Wachtwoorden: per netwerk geteld als
    // "<gebruiker>|<netwerk>" in daily_counters (zie loginPassword in accounts.ts).
    const networks = info.what === "pincode"
      ? (
        await env.DB.prepare("SELECT ip FROM login_attempts WHERE user_id = ? AND updated_at >= ? AND failed > 0 ORDER BY updated_at DESC")
          .bind(user.id, Date.parse(`${utcDay(now)}T00:00:00Z`))
          .all<{ ip: string }>()
      ).results.map((r) => r.ip)
      : (
        await env.DB.prepare("SELECT user_id FROM daily_counters WHERE kind = 'pwnet' AND day = ?1 AND substr(user_id, 1, length(?2)) = ?2 AND count > 0")
          .bind(utcDay(now), `${user.id}|`)
          .all<{ user_id: string }>()
      ).results.map((r) => r.user_id.slice(user.id.length + 1));
    const mail = blockedMail(user, now, networks, info);
    if (dev) {
      console.log(`DEV-MAIL to=admin subject=${JSON.stringify(mail.subject)} text=${JSON.stringify(mail.text)}`);
      return true;
    }
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM || FROM, to: [env.ALERT_EMAIL], subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) {
      console.error("Blokkade-melding mislukt", res.status, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (e) {
    console.error("Blokkade-melding mislukt", e);
    return false;
  }
}
