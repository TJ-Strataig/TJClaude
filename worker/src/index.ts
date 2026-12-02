import { recognizeWine } from "./ai";
import { notifyAccountBlocked } from "./alerts";
import { cellarBottles, cellarStatus, consumeCellarBottles, finishLink, getCellarWine, importCellarTastings, listCellarWines, selectCellarWine, startLink, unlink } from "./cellar";
import { authenticate, changePin, clientKey, failedLoginsToday, login, logoutAll, releaseDailySlot, takeDailySlot, validPin } from "./auth";
import { sharePage } from "./share";
import { CSP_NONE, Env, HttpError, SECURITY_HEADERS, corsHeaders, json, readJson } from "./util";
import { createWine, deleteNote, deleteWine, getWine, listWines, replacePhoto, updateWine, upsertNote } from "./wines";

async function handle(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method;
  let m: RegExpMatchArray | null;
  // IP van de bezoeker: de Pages-proxy zet x-wijn-client-ip (en overschrijft wat de bezoeker meestuurt).
  const ip = clientKey(req.headers.get("x-wijn-client-ip") || req.headers.get("cf-connecting-ip"));
  // Account geblokkeerd (5 foute pincodes vandaag): mail de beheerder op de achtergrond, zonder het antwoord op te houden.
  const onBlocked = (u: { id: string; name: string }, limit: number) => ctx.waitUntil(notifyAccountBlocked(env, u, limit));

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
        "cache-control": "public, max-age=31536000, immutable",
        "access-control-allow-origin": "*",
        "content-security-policy": CSP_NONE,
        etag: obj.httpEtag,
      },
    });
  }

  if (method === "GET" && (m = path.match(/^\/s\/([\w-]+)$/))) return sharePage(env, url, m[1]);

  if (method === "GET" && path === "/api/users") {
    const rows = await env.DB.prepare("SELECT id, name FROM users ORDER BY name").all();
    return json(rows.results);
  }

  if (method === "POST" && path === "/api/login") {
    const body = await readJson<{ user?: string; pin?: string }>(req);
    if (!body.user || !validPin(body.pin)) throw new HttpError(400, "Kies een gebruiker en vul 4 cijfers in");
    return json(await login(env, String(body.user).toLowerCase(), body.pin, ip, onBlocked));
  }

  // Terugkomst uit de wijnkelder na toestemming; de eenmalige, geheime state bepaalt de gebruiker (zie cellar.ts).
  if (method === "POST" && path === "/api/cellar/link/finish") {
    return json(await finishLink(env, await readJson(req)));
  }

  // ---- Ingelogd ----
  if (!path.startsWith("/api/")) throw new HttpError(404, "Niet gevonden");
  const user = await authenticate(req, env);

  if (method === "GET" && path === "/api/me") return json({ ...user, failed_logins_today: await failedLoginsToday(env, user.id) });

  if (method === "POST" && path === "/api/pin") {
    const body = await readJson<{ current?: string; next?: string }>(req);
    if (!validPin(body.current) || !validPin(body.next)) throw new HttpError(400, "Pincodes moeten uit 4 cijfers bestaan");
    return json({ token: await changePin(env, user.id, body.current, body.next, ip, onBlocked) });
  }

  if (method === "POST" && path === "/api/logout-all") {
    await logoutAll(env, user.id);
    return json({ ok: true });
  }

  // Met een startpincode mag je pas verder nadat je die hebt gewijzigd.
  if (user.must_change_pin) {
    return json({ error: "Wijzig eerst je startpincode", code: "pin_change_required" }, 403);
  }

  if (method === "POST" && path === "/api/recognize") {
    const body = await readJson<{ images?: { data?: string; media_type?: string }[]; image?: string; media_type?: string }>(req);
    const images = Array.isArray(body.images)
      ? body.images.map((i) => ({ data: String(i?.data ?? ""), media_type: String(i?.media_type || "image/jpeg") }))
      : body.image
        ? [{ data: body.image, media_type: body.media_type || "image/jpeg" }]
        : [];
    if (!images.length) throw new HttpError(400, "Geen foto ontvangen");
    const limit = Math.max(1, Number(env.AI_DAILY_LIMIT) || 50);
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
      await deleteWine(env, user, id);
      return json({ ok: true });
    }
  }

  if (method === "POST" && (m = path.match(/^\/api\/wines\/([\w-]+)\/photo$/))) {
    return json(await replacePhoto(env, user, m[1], req));
  }

  // ---- Wijnkelder (alleen voor gebruikers in CELLAR_USERS) ----
  if (method === "GET" && path === "/api/cellar") return json(await cellarStatus(env, user));
  if (path === "/api/cellar/link") {
    if (method === "POST") return json(await startLink(env, user));
    if (method === "DELETE") return json(await unlink(env, user));
  }
  if (method === "GET" && path === "/api/cellar/wines") return json(await listCellarWines(env, user));
  if (method === "POST" && path === "/api/cellar/import") return json(await importCellarTastings(env, user));
  if ((m = path.match(/^\/api\/cellar\/wines\/([\w-]+)(?:\/(select|bottles|consume))?$/))) {
    const [, cellarId, action] = m;
    if (method === "GET" && !action) return json(await getCellarWine(env, user, cellarId));
    if (method === "POST" && action === "select") return json(await selectCellarWine(env, user, cellarId));
    if (method === "GET" && action === "bottles") return json(await cellarBottles(env, user, cellarId));
    if (method === "POST" && action === "consume") return json(await consumeCellarBottles(env, user, cellarId, await readJson(req)));
  }

  if ((m = path.match(/^\/api\/wines\/([\w-]+)\/note$/))) {
    if (method === "PUT") return json(await upsertNote(env, user, m[1], await readJson(req)));
    if (method === "DELETE") return json(await deleteNote(env, user, m[1]));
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
        res = json({ error: e.message }, e.status);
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
} satisfies ExportedHandler<Env>;
