/**
 * E-mailmelding aan de beheerder wanneer een account geblokkeerd raakt (5 foute pincodes op één dag).
 *
 * Verstuurd via Resend (https://resend.com). Zonder eigen domein mag Resend alleen mailen naar het e-mailadres
 * van het eigen Resend-account; daarom gaat de melding naar één vast adres (ALERT_EMAIL).
 * Geheimen (niet in de code): RESEND_API_KEY en ALERT_EMAIL. Ontbreekt er een, dan wordt er niets verstuurd.
 */
import { unblockTime } from "./auth";
import { Env } from "./util";

const RESEND_URL = "https://api.resend.com/emails";
// Afzender: het eigen domein (MAIL_FROM) zodra dat is ingesteld, anders het testadres van Resend.
const FROM = "Wijnproefnotities <onboarding@resend.dev>";

export interface AlertMail {
  subject: string;
  text: string;
}

function startOfUtcDay(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** De tekst van de melding (los van het versturen, zodat die te testen is). */
export function blockedMail(user: { id: string; name: string }, now: number, networks: string[], limit: number): AlertMail {
  const when = new Date(now).toLocaleString("nl-NL", {
    timeZone: "Europe/Amsterdam", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const net = networks.length
    ? `Netwerken met foute pogingen vandaag: ${networks.length} (laatste: ${networks[0]})`
    : "Netwerken met foute pogingen vandaag: onbekend";
  return {
    subject: `Wijnproefnotities: account ${user.name} geblokkeerd na ${limit} foute pincodes`,
    text: [
      `Het Wijnproefnotities-account van ${user.name} is geblokkeerd na ${limit} foute pincodes vandaag.`,
      "",
      `Tijdstip: ${when} (Nederlandse tijd)`,
      net,
      "",
      "Wat betekent dit?",
      "- Met dit account kan vandaag niet meer worden ingelogd op een nieuw apparaat. Apparaten waarop al is ingelogd blijven werken.",
      `- De blokkade vervalt ${unblockTime(now)}.`,
      `- Was dit niet ${user.name} zelf? Wijzig dan de pincode (Profiel → Pincode wijzigen) zodra het weer kan, of kies "Uitloggen op alle apparaten".`,
      `- Eerder vrijgeven kan in het Cloudflare-dashboard (D1 → wijnapp → Console): DELETE FROM daily_counters WHERE kind = 'login' AND user_id = '${user.id}';`,
      "",
      "Deze melding is automatisch verstuurd door Wijnproefnotities.",
    ].join("\n"),
  };
}

/** Melding versturen. Fouten worden gelogd en nooit doorgegeven: inloggen mag hier nooit op vastlopen. */
export async function notifyAccountBlocked(env: Env, user: { id: string; name: string }, limit: number, now = Date.now()): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL) {
    console.warn("Blokkade-melding niet verstuurd: RESEND_API_KEY of ALERT_EMAIL ontbreekt");
    return false;
  }
  try {
    const rows = (
      await env.DB.prepare("SELECT ip FROM login_attempts WHERE user_id = ? AND updated_at >= ? AND failed > 0 ORDER BY updated_at DESC")
        .bind(user.id, startOfUtcDay(now))
        .all<{ ip: string }>()
    ).results;
    const mail = blockedMail(user, now, rows.map((r) => r.ip), limit);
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
