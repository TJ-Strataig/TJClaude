import { recognizeWine } from "./ai";
import { authenticate, changePin, login, validPin } from "./auth";
import { sharePage } from "./share";
import { Env, HttpError, corsHeaders, json, readJson } from "./util";
import { createWine, deleteNote, deleteWine, getWine, listWines, replacePhoto, updateWine, upsertNote } from "./wines";

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method;
  let m: RegExpMatchArray | null;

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
    return json(await login(env, String(body.user).toLowerCase(), body.pin));
  }

  // ---- Ingelogd ----
  if (!path.startsWith("/api/")) throw new HttpError(404, "Niet gevonden");
  const user = await authenticate(req, env);

  if (method === "GET" && path === "/api/me") return json(user);

  if (method === "POST" && path === "/api/pin") {
    const body = await readJson<{ current?: string; next?: string }>(req);
    if (!validPin(body.current) || !validPin(body.next)) throw new HttpError(400, "Pincodes moeten uit 4 cijfers bestaan");
    return json({ token: await changePin(env, user.id, body.current, body.next) });
  }

  if (method === "POST" && path === "/api/recognize") {
    const body = await readJson<{ images?: { data?: string; media_type?: string }[]; image?: string; media_type?: string }>(req);
    const images = Array.isArray(body.images)
      ? body.images.map((i) => ({ data: String(i?.data ?? ""), media_type: String(i?.media_type || "image/jpeg") }))
      : body.image
        ? [{ data: body.image, media_type: body.media_type || "image/jpeg" }]
        : [];
    if (!images.length) throw new HttpError(400, "Geen foto ontvangen");
    return json(await recognizeWine(env, images));
  }

  if (path === "/api/wines") {
    if (method === "GET") return json(await listWines(env));
    if (method === "POST") return json(await createWine(env, user, req), 201);
  }

  if ((m = path.match(/^\/api\/wines\/([\w-]+)$/))) {
    const id = m[1];
    if (method === "GET") {
      const w = await getWine(env, id);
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

  if ((m = path.match(/^\/api\/wines\/([\w-]+)\/note$/))) {
    if (method === "PUT") return json(await upsertNote(env, user, m[1], await readJson(req)));
    if (method === "DELETE") return json(await deleteNote(env, user, m[1]));
  }

  throw new HttpError(404, "Niet gevonden");
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await handle(req, env);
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
    return new Response(res.body, { status: res.status, headers });
  },
} satisfies ExportedHandler<Env>;
