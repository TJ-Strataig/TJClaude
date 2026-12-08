/**
 * E-mail via Resend. Voor mail aan gebruikers is een eigen, bij Resend geverifieerd domein nodig
 * (MAIL_FROM, bv. "Wijnproefnotities <noreply@mail.wijnproefnotities.app>"); zonder eigen domein mag Resend alleen naar het
 * adres van het eigen Resend-account mailen (zie alerts.ts).
 *
 * Lokaal testen: MAIL_DEV_LOG=1 schrijft de mail naar het logboek in plaats van te versturen. Nooit in productie zetten.
 */
import { Env, HttpError } from "./util";

const RESEND_URL = "https://api.resend.com/emails";

export function mailReady(env: Env): boolean {
  return env.MAIL_DEV_LOG === "1" || !!(env.RESEND_API_KEY && env.MAIL_FROM);
}

/** Mail aan een gebruiker. Gooit een fout als dat niet lukt (de gebruiker moet dat weten). */
export async function sendMail(env: Env, to: string, subject: string, text: string): Promise<void> {
  if (env.MAIL_DEV_LOG === "1") {
    console.log(`DEV-MAIL to=${to} subject=${JSON.stringify(subject)} text=${JSON.stringify(text)}`);
    return;
  }
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) throw new HttpError(503, "E-mail is nog niet ingesteld. Probeer het later opnieuw.");
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
  });
  if (!res.ok) {
    console.error("Mail mislukt", res.status, (await res.text()).slice(0, 300));
    throw new HttpError(502, "De e-mail kon niet worden verstuurd. Probeer het later opnieuw.");
  }
}

/** Melding aan de beheerder (ALERT_EMAIL). Fouten worden gelogd en nooit doorgegeven. */
export async function notifyAdmin(env: Env, subject: string, text: string): Promise<void> {
  if (env.MAIL_DEV_LOG === "1") {
    console.log(`DEV-MAIL to=admin subject=${JSON.stringify(subject)} text=${JSON.stringify(text)}`);
    return;
  }
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL) return;
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM || "Wijnproefnotities <onboarding@resend.dev>", to: [env.ALERT_EMAIL], subject, text }),
    });
    if (!res.ok) console.error("Beheerdersmail mislukt", res.status, (await res.text()).slice(0, 300));
  } catch (e) {
    console.error("Beheerdersmail mislukt", e);
  }
}

/** Link naar een scherm in de app, bv. appLink(env, "bevestig/abc") → https://wijnnotities.pages.dev/#/bevestig/abc */
export function appLink(env: Env, route: string): string {
  return `${(env.APP_URL || "").replace(/#.*$/, "")}#/${route}`;
}
