import { recognizeWine } from "./ai";
import { notifyAccountBlocked } from "./alerts";
import { adminCellarOverview, grantCellar, revokeCellar, cellarBottles, cellarStatus, cellarWineOf, consumeCellarBottles, finishLink, getCellarWine, noteTasters, importCellarTastings, listCellarWines, selectCellarWine, purgeRemovedPhotos, startLink, syncCellarWines, syncAllCellarNotes, syncCellarNotes, unlink } from "./cellar";
import { BlockInfo, authenticate, cleanupOld, clientKey, failedLoginsToday, logoutAll, releaseDailySlot, takeDailySlot } from "./auth";
import { adminDemo, closeDemo, demoLogin, demoPhoto, demoSharePage, demoStatus, handleDemo, isDemoRequest, openDemo } from "./demo";
import { sharePage } from "./share";
import { CSP_NONE, Env, HttpError, SECURITY_HEADERS, corsHeaders, json, readJson } from "./util";
import { addThumb, createWine, deleteNote, deleteWine, entryUsage, getWine, listWines, moveWine, replacePhoto, setPublicShare, updateWine, upsertNote } from "./wines";
import {
  accountState, adminAction, adminListUsers, adminSetLimits, changePassword, deleteOwnAccount, enableEmailForSession, enableEmailWithChallenge, enableTotpForSession, enableTotpWithChallenge, resendLoginCode, forgotPassword, loginPassword,
  register, resendVerification, resetPassword, setupTotpForSession, setupTotpWithChallenge, startUpgrade, verifyEmail, verifySecondFactor,
  adminUpgradeLink, upgradeWithLink,
  addPasskeyForSession, authConfig, dismissPasskeyQuestion, passkeyLogin, passkeyLoginOptions, passkeyOptionsForSession, passkeySetupOptions, passkeySetupVerify, removePasskey,
} from "./accounts";
import { createGroupLink, groupLinkInfo, joinWithLink, revokeGroupLink } from "./groupLinks";
import { mailReady } from "./mail";
import { createGroup, deleteGroup, inviteToGroup, leaveGroup, mySpaces, removeMember, renameGroup, respondToInvite } from "./spaces";

/** Beheeracties alleen tot 24 uur na de laatste aanmelding met wachtwoord + 2FA. */
const ADMIN_FRESH_MS = 24 * 3600_000;
const PIN_GONE = "Inloggen met een pincode kan niet meer. Vraag de beheerder om een overstaplink, of log in met je e-mailadres en wachtwoord.";

async function handle(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method;
  let m: RegExpMatchArray | null;
  // IP van de bezoeker: de Pages-proxy zet x-wijn-client-ip (en overschrijft wat de bezoeker meestuurt).
  const ip = clientKey(req.headers.get("x-wijn-client-ip") || req.headers.get("cf-connecting-ip"));
  // Account (of account + netwerk) geblokkeerd na te veel foute pogingen: mail de beheerder op de achtergrond.
  const onBlocked = (u: { id: string; name: string }, info: BlockInfo) => ctx.waitUntil(notifyAccountBlocked(env, u, info));

  // ---- Oude uitrol van de app (<code>.<project>.pages.dev) ----
  // Cloudflare Pages laat elke eerdere uitrol op een eigen adres staan. Een oude versie stuurt x-wijn-client-ip van de
  // bezoeker ongecontroleerd door en omzeilt zo de limieten per netwerk; de API werkt daarom alleen via het gewone adres.
  if (/^[^.]+\.[^.]+\.pages\.dev$/.test(url.hostname)) {
    throw new HttpError(410, "Dit is een oude versie van de app. Open de app via het gewone adres.");
  }

  // ---- Oud adres (*.workers.dev): alleen oude foto's tonen en deellinks doorsturen ----
  if (url.hostname.endsWith(".workers.dev") && env.APP_URL) {
    const appOrigin = new URL(env.APP_URL).origin;
    if (method === "GET" && (m = path.match(/^\/s\/([\w-]+)$/))) {
      return new Response(null, { status: 301, headers: { location: `${appOrigin}/s/${m[1]}` } });
    }
    if (!(method === "GET" && path.startsWith("/photo/"))) {
      return new Response(null, { status: 301, headers: { location: `${appOrigin}/` } });
    }
  }

  // ---- Openbaar ----
  if (method === "GET" && path === "/") return json({ ok: true, app: "wijnapp-api" });

  if (method === "GET" && (m = path.match(/^\/photo\/((?:photos|thumbs)\/[\w-]+\.(?:jpg|png|webp))$/))) {
    const obj = await env.PHOTOS.get(m[1]);
    if (!obj) return new Response("Niet gevonden", { status: 404 });
    return new Response(obj.body, {
      headers: {
        "content-type": obj.httpMetadata?.contentType ?? "image/jpeg",
        // private: alleen het apparaat bewaart de foto, niet de cache van Cloudflare; anders blijft een verwijderde foto daar staan.
        "cache-control": "private, max-age=31536000, immutable",
        "access-control-allow-origin": "*",
        "content-security-policy": CSP_NONE,
        etag: obj.httpEtag,
      },
    });
  }

  // Demo (zie demo.ts): getekende etiketten, voorbeeld-deelpagina's (echte flessen hebben een UUID) en inloggen met de pincode.
  if (method === "GET" && (m = path.match(/^\/photo\/demo\/([\w-]+)\.svg$/))) return demoPhoto(m[1]);
  if (method === "GET" && (m = path.match(/^\/s\/(demo-[\w-]+)$/))) return demoSharePage(env, url, m[1]);
  if (method === "GET" && path === "/api/demo/status") return json(await demoStatus(env));
  if (method === "POST" && path === "/api/demo/login") return json(await demoLogin(env, await readJson(req)));

  if (method === "GET" && (m = path.match(/^\/s\/([\w-]+)$/))) return sharePage(env, url, m[1]);

  // ---- Accounts (openbaar): registreren, e-mail bevestigen, inloggen met wachtwoord + 2FA, wachtwoord vergeten ----
  if (method === "GET" && path === "/api/auth/config") return json(authConfig(env));
  if (method === "POST" && path.startsWith("/api/auth/")) {
    const body = await readJson<Record<string, unknown>>(req);
    const background = (work: Promise<unknown>) => ctx.waitUntil(work);
    switch (path) {
      case "/api/auth/register": return json(await register(env, body, ip, background));
      case "/api/auth/resend": return json(await resendVerification(env, body, ip, background));
      case "/api/auth/verify-email": return json(await verifyEmail(env, body));
      case "/api/auth/login": return json(await loginPassword(env, body, ip, onBlocked));
      case "/api/auth/2fa": return json(await verifySecondFactor(env, body, onBlocked));
      case "/api/auth/2fa/setup": return json(await setupTotpWithChallenge(env, body));
      case "/api/auth/2fa/enable": return json(await enableTotpWithChallenge(env, body));
      case "/api/auth/2fa/email": return json(await enableEmailWithChallenge(env, body));
      case "/api/auth/2fa/resend": return json(await resendLoginCode(env, body));
      case "/api/auth/2fa/passkey/options": return json(await passkeySetupOptions(env, body));
      case "/api/auth/2fa/passkey": return json(await passkeySetupVerify(env, body));
      case "/api/auth/passkey/options": return json(await passkeyLoginOptions(env, ip));
      case "/api/auth/passkey": return json(await passkeyLogin(env, body));
      case "/api/auth/forgot": return json(await forgotPassword(env, body, ip, background));
      case "/api/auth/reset": return json(await resetPassword(env, body));
      case "/api/auth/group-link": return json(await groupLinkInfo(env, body));
      case "/api/auth/upgrade-link": return json(await upgradeWithLink(env, body, ip));
    }
  }

  // Inloggen met een pincode kan niet meer: 4 cijfers zijn te makkelijk te raden. Wie nog niet is overgestapt,
  // krijgt van de beheerder een overstaplink (zie adminUpgradeLink). Oude apps krijgen zo een duidelijke melding.
  if (method === "POST" && (path === "/api/login" || path === "/api/pin")) {
    throw new HttpError(410, PIN_GONE);
  }

  // Terugkomst uit de wijnkelder na toestemming; de eenmalige, geheime state bepaalt de gebruiker (zie cellar.ts).
  if (method === "POST" && path === "/api/cellar/link/finish") {
    return json(await finishLink(env, await readJson(req)));
  }

  // ---- Ingelogd ----
  if (!path.startsWith("/api/")) throw new HttpError(404, "Niet gevonden");
  // Een demobezoeker komt nooit voorbij dit punt: demo.ts kent alleen verzonnen gegevens en weigert elke wijziging.
  if (isDemoRequest(req)) return handleDemo(env, req, method, path);
  const user = await authenticate(req, env);

  if (method === "GET" && path === "/api/me") {
    const [failed, account, spaces, usage] = await Promise.all([
      failedLoginsToday(env, user.id), accountState(env, user.id), mySpaces(env, user.id), entryUsage(env, user),
    ]);
    return json({
      ...user, failed_logins_today: failed, account, ...spaces, usage, mail_ready: mailReady(env),
      ai_daily_limit: user.legacy ? Math.max(1, Number(env.AI_DAILY_LIMIT) || 50) : Math.max(1, Number(env.NEW_USER_AI_DAILY_LIMIT) || 5),
    });
  }

  // ---- Eigen account: overstappen (pincode → e-mail + wachtwoord + 2FA), 2FA wisselen, wachtwoord wijzigen, account verwijderen ----
  if (method === "POST" && path.startsWith("/api/account/")) {
    const body = await readJson<Record<string, unknown>>(req);
    switch (path) {
      case "/api/account/upgrade": return json(await startUpgrade(env, user.id, body));
      case "/api/account/2fa/setup": return json(await setupTotpForSession(env, user.id));
      case "/api/account/2fa/enable": return json(await enableTotpForSession(env, user.id, body));
      case "/api/account/2fa/email": return json(await enableEmailForSession(env, user.id, body));
      case "/api/account/passkeys/options": return json(await passkeyOptionsForSession(env, user, body));
      case "/api/account/passkeys": return json(await addPasskeyForSession(env, user.id, body));
      case "/api/account/passkeys/delete": return json(await removePasskey(env, user, body));
      case "/api/account/passkeys/not-now": return json(await dismissPasskeyQuestion(env, user.id));
      case "/api/account/password": return json(await changePassword(env, user.id, body));
      case "/api/account/delete": return json(await deleteOwnAccount(env, user.id, body));
    }
  }

  if (method === "POST" && path === "/api/logout-all") {
    await logoutAll(env, user.id);
    return json({ ok: true });
  }

  // Angela, Dorien, Tije: verplicht overstappen op e-mail + wachtwoord + 2FA (pas zodra e-mail werkt, anders kan het niet).
  if (user.legacy && !user.mfa && mailReady(env) && (await accountState(env, user.id)).needs_upgrade) {
    return json({ error: "Stap eerst over op inloggen met e-mail, wachtwoord en 2FA", code: "upgrade_required" }, 403);
  }

  // ---- Beheer: alleen de beheerder, en alleen met een inlog (passkey, of wachtwoord + 2FA) van de afgelopen 24 uur ----
  if (path.startsWith("/api/admin/")) {
    if (user.role !== "admin" || !user.mfa) throw new HttpError(403, "Alleen voor de beheerder, ingelogd met een passkey of met wachtwoord en 2FA.");
    if (Date.now() - user.auth_at > ADMIN_FRESH_MS) {
      return json({ error: "Log voor beheer opnieuw in (beheer kan tot 24 uur na het inloggen).", code: "reauth_required" }, 403);
    }
    if (method === "GET" && path === "/api/admin/users") return json(await adminListUsers(env));
    if (method === "POST" && (m = path.match(/^\/api\/admin\/users\/([\w-]+)\/(approve|reject|disable|enable|reset_2fa|delete)$/))) {
      return json(await adminAction(env, user, m[1], m[2]));
    }
    if (method === "POST" && (m = path.match(/^\/api\/admin\/users\/([\w-]+)\/upgrade_link$/))) {
      return json(await adminUpgradeLink(env, user, m[1]));
    }
    if (path === "/api/admin/demo") {
      if (method === "GET") return json(await adminDemo(env));
      if (method === "POST") return json(await openDemo(env, await readJson(req)));
      if (method === "DELETE") return json(await closeDemo(env));
    }
    if (method === "GET" && path === "/api/admin/cellar") return json(await adminCellarOverview(env, user));
    if ((m = path.match(/^\/api\/admin\/users\/([\w-]+)\/cellar$/))) {
      if (method === "POST") return json(await grantCellar(env, user, m[1]));
      if (method === "DELETE") return json(await revokeCellar(env, m[1]));
    }
    if (method === "POST" && (m = path.match(/^\/api\/admin\/users\/([\w-]+)\/limits$/))) {
      return json(await adminSetLimits(env, m[1], await readJson<Record<string, unknown>>(req)));
    }
  }

  // ---- Omgevingen en groepen ----
  if (path === "/api/spaces") {
    if (method === "GET") return json(await mySpaces(env, user.id));
    if (method === "POST") return json(await createGroup(env, user, await readJson(req)));
  }
  if (method === "POST" && path === "/api/spaces/join") return json(await joinWithLink(env, user, await readJson(req)));
  if ((m = path.match(/^\/api\/spaces\/([\w-]+)(?:\/(link|invite|accept|decline|leave))?$/))) {
    const [, spaceId, action] = m;
    if (method === "PUT" && !action) return json(await renameGroup(env, user, spaceId, await readJson(req)));
    if (method === "DELETE" && !action) return json(await deleteGroup(env, user, spaceId));
    if (method === "POST" && action === "link") return json(await createGroupLink(env, user, spaceId));
    if (method === "DELETE" && action === "link") return json(await revokeGroupLink(env, user, spaceId));
    if (method === "POST" && action === "invite") return json(await inviteToGroup(env, user, spaceId, await readJson(req)));
    if (method === "POST" && action === "accept") return json(await respondToInvite(env, user, spaceId, true));
    if (method === "POST" && action === "decline") return json(await respondToInvite(env, user, spaceId, false));
    if (method === "POST" && action === "leave") return json(await leaveGroup(env, user, spaceId));
  }
  if (method === "DELETE" && (m = path.match(/^\/api\/spaces\/([\w-]+)\/members\/([\w-]+)$/))) {
    return json(await removeMember(env, user, m[1], m[2]));
  }

  if (method === "POST" && path === "/api/recognize") {
    const body = await readJson<{ images?: { data?: string; media_type?: string }[]; image?: string; media_type?: string }>(req);
    const images = Array.isArray(body.images)
      ? body.images.map((i) => ({ data: String(i?.data ?? ""), media_type: String(i?.media_type || "image/jpeg") }))
      : body.image
        ? [{ data: body.image, media_type: body.media_type || "image/jpeg" }]
        : [];
    if (!images.length) throw new HttpError(400, "Geen foto ontvangen");
    const limit = user.legacy ? Math.max(1, Number(env.AI_DAILY_LIMIT) || 50) : Math.max(1, Number(env.NEW_USER_AI_DAILY_LIMIT) || 5);
    if (!(await takeDailySlot(env, "ai", user.id, limit))) {
      throw new HttpError(429, `Je hebt de daglimiet van ${limit} AI-herkenningen bereikt. Vul de wijn zelf in of probeer het morgen opnieuw.`);
    }
    try {
      return json(await recognizeWine(env, images));
    } catch (e) {
      await releaseDailySlot(env, "ai", user.id); // mislukte herkenning telt niet mee
      throw e;
    }
  }

  if (path === "/api/wines") {
    if (method === "GET") return json(await listWines(env, user.id));
    if (method === "POST") return json(await createWine(env, user, req), 201);
  }

  if ((m = path.match(/^\/api\/wines\/([\w-]+)$/))) {
    const id = m[1];
    if (method === "GET") {
      const w = await getWine(env, id, user.id);
      if (!w) throw new HttpError(404, "Wijn niet gevonden");
      return json(w);
    }
    if (method === "PUT") return json(await updateWine(env, user, id, await readJson(req)));
    if (method === "DELETE") {
      const tasters = (await cellarWineOf(env, id)) ? await noteTasters(env, id) : [];
      await deleteWine(env, user, id);
      if (tasters.length) ctx.waitUntil(syncAllCellarNotes(env, tasters)); // notities bij deze fles ook uit de wijnkelder
      return json({ ok: true });
    }
  }

  if (method === "POST" && (m = path.match(/^\/api\/wines\/([\w-]+)\/photo$/))) {
    return json(await replacePhoto(env, user, m[1], req));
  }
  if (method === "POST" && (m = path.match(/^\/api\/wines\/([\w-]+)\/thumb$/))) {
    return json(await addThumb(env, user, m[1], req));
  }
  if (method === "POST" && (m = path.match(/^\/api\/wines\/([\w-]+)\/share$/))) {
    const body = await readJson<{ on?: boolean }>(req);
    return json(await setPublicShare(env, user, m[1], body.on !== false));
  }
  if (method === "POST" && (m = path.match(/^\/api\/wines\/([\w-]+)\/move$/))) {
    const body = await readJson<{ space_id?: string }>(req);
    return json(await moveWine(env, user, m[1], String(body.space_id ?? "")));
  }

  // ---- Wijnkelder (gebruikers in CELLAR_USERS en wie van de beheerder toegang kreeg, zie cellar.ts) ----
  if (method === "GET" && path === "/api/cellar") return json(await cellarStatus(env, user));
  if (path === "/api/cellar/link") {
    if (method === "POST") return json(await startLink(env, user));
    if (method === "DELETE") return json(await unlink(env, user));
  }
  if (method === "GET" && path === "/api/cellar/wines") return json(await listCellarWines(env, user));
  if (method === "POST" && path === "/api/cellar/sync") return json(await syncCellarWines(env, user, await readJson(req)));
  if (method === "POST" && path === "/api/cellar/import") {
    const r = await importCellarTastings(env, user);
    if (r.imported) ctx.waitUntil(syncCellarNotes(env, user.id).catch((e) => console.error("proefnotities naar de wijnkelder mislukt", e)));
    return json(r);
  }
  if ((m = path.match(/^\/api\/cellar\/wines\/([\w-]+)(?:\/(select|bottles|consume))?$/))) {
    const [, cellarId, action] = m;
    if (method === "GET" && !action) return json(await getCellarWine(env, user, cellarId));
    if (method === "POST" && action === "select") return json(await selectCellarWine(env, user, cellarId));
    if (method === "GET" && action === "bottles") return json(await cellarBottles(env, user, cellarId));
    if (method === "POST" && action === "consume") return json(await consumeCellarBottles(env, user, cellarId, await readJson(req)));
  }

  if ((m = path.match(/^\/api\/wines\/([\w-]+)\/note$/)) && (method === "PUT" || method === "DELETE")) {
    // Fles uit de wijnkelder? Dan ook wie vóór de wijziging proever was (die kan er net uit zijn gehaald).
    const cellarWine = await cellarWineOf(env, m[1]);
    const before = cellarWine ? await noteTasters(env, m[1]) : [];
    const res = method === "PUT" ? await upsertNote(env, user, m[1], await readJson(req)) : await deleteNote(env, user, m[1], req.body ? await readJson(req) : {});
    // De notitie gaat (op de achtergrond) ook naar de wijnkelder, voor elke proever van deze fles.
    if (cellarWine) ctx.waitUntil(syncAllCellarNotes(env, [...before, ...(await noteTasters(env, m[1]))]));
    return json(res);
  }

  throw new HttpError(404, "Niet gevonden");
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await handle(req, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) {
        res = json({ error: e.message, ...(e.code ? { code: e.code } : {}) }, e.status);
      } else {
        console.error(e);
        res = json({ error: "Er ging iets mis op de server" }, 500);
      }
    }
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) if (!headers.has(k)) headers.set(k, v);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!headers.has(k)) headers.set(k, v);
    if ((headers.get("content-type") || "").startsWith("application/json") && !headers.has("content-security-policy")) {
      headers.set("content-security-policy", CSP_NONE);
      headers.set("cache-control", "no-store");
    }
    return new Response(res.body, { status: res.status, headers });
  },

  // Elke nacht: alle proefnotities bij kelderwijnen nog eens naar de wijnkelder (vangt gemiste doorgiftes op).
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(syncAllCellarNotes(env));
    ctx.waitUntil(cleanupOld(env).catch((e) => console.error("Opruimen mislukt", e)));
    ctx.waitUntil(purgeRemovedPhotos(env).catch((e) => console.error("opgeruimde foto's verwijderen mislukt", e)));
  },
} satisfies ExportedHandler<Env>;
