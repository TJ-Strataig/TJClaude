import { WINE_TYPES } from "./ai";
import { isMethod, methodOf, OTHER_METHOD_FIELDS, TASTING_ENUMS, WSET_AROMAS } from "./tasting";
import { SessionUser } from "./auth";
import { Env, HttpError, randomId } from "./util";
import { activeSpace, personalSpaceId } from "./spaces";
import { releaseDailySlot, takeDailySlot } from "./auth";
import { utcDay } from "./util";

type FieldKind = "text" | "int" | "num" | "list" | "bool" | "date";

export const WINE_FIELDS: Record<string, FieldKind> = {
  producer: "text", name: "text", vintage: "int", wine_type: "text", country: "text", region: "text",
  appellation: "text", classification: "text", grapes: "list", alcohol: "num", bottle_ml: "int",
  acquisition: "text", source: "text", price: "num", price_unit: "text", acquired_on: "date", stock: "int",
  drink_from: "int", drink_until: "int", description: "text",
};

// Proefnotitie volgens SDEN of WSET (zie tasting.ts) plus persoonlijke velden.
export const NOTE_FIELDS: Record<string, FieldKind> = {
  method: "text", tasted_on: "date", rating: "num",
  clarity: "text", color_intensity: "text", color_hue: "text", color_note: "text",
  nose_condition: "text", nose_intensity: "text", nose_aromas: "list", oak: "text", development: "text", nose_note: "text",
  sweetness_level: "text", acidity_level: "text", palate_aromas: "list", alcohol_level: "text", tannin_level: "text",
  mouthfeel: "text", body_level: "text", flavor_intensity: "text", finish_level: "text", palate_note: "text",
  quality: "text", conclusion_note: "text",
  nose_primary: "list", nose_secondary: "list", nose_tertiary: "list", palate_primary: "list", palate_secondary: "list", palate_tertiary: "list",
  mousse: "text", readiness: "text",
  food_pairing: "text", occasion: "text", text: "text", buy_again: "bool", is_private: "bool",
  co_tasters: "list", guests: "list",
};
const LONG_TEXT = ["text", "description", "color_note", "nose_note", "palate_note", "conclusion_note"];
const NOTE_LISTS = [...Object.keys(WSET_AROMAS), ...Object.values(WSET_AROMAS).flat(), "co_tasters", "guests"];

/**
 * Zichtbaarheid in SQL. `?1` is de kijker. Een notitie hoort bij de maker (user_id) én de mede-proevers (co_tasters).
 * NOTE_MEMBER(alias): de kijker is maker of mede-proever van notitie `alias`.
 */
export const NOTE_MEMBER = (n: string, param = "?1") =>
  `(${n}.user_id = ${param} OR EXISTS (SELECT 1 FROM json_each(${n}.co_tasters) WHERE json_each.value = ${param}))`;
const NOTE_VISIBLE = `(n.is_private = 0 OR ${NOTE_MEMBER("n")})`;
const IN_MY_SPACES = `w.space_id IN (SELECT sm.space_id FROM space_members sm WHERE sm.user_id = ?1 AND sm.status = 'active')`;
export const WINE_VISIBLE = `(${IN_MY_SPACES} AND (w.is_private = 0 OR w.created_by = ?1 OR EXISTS (SELECT 1 FROM notes m WHERE m.wine_id = w.id AND ${NOTE_MEMBER("m")})))`;

const ACQUISITIONS = ["gekocht", "gekregen", "restaurant", "proeverij", "anders"];
const PRICE_UNITS = ["fles", "glas"];
const SCALE_FIELDS = ["sweetness", "acidity", "tannin", "body", "finish_length"];

/** Alleen een bestaande kalenderdatum als JJJJ-MM-DD (1900–2100); al het andere wordt geweigerd. */
export function isIsoDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function clean(input: Record<string, unknown>, fields: Record<string, FieldKind>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, kind] of Object.entries(fields)) {
    if (!(key in input)) continue;
    const v = input[key];
    if (v === null || v === undefined || v === "") {
      out[key] = kind === "list" ? "[]" : null;
      continue;
    }
    switch (kind) {
      case "text":
        out[key] = String(v).trim().slice(0, LONG_TEXT.includes(key) ? 5000 : 300) || null;
        break;
      case "int": {
        const n = Math.round(Number(v));
        out[key] = Number.isFinite(n) ? n : null;
        break;
      }
      case "num": {
        const n = Number(String(v).replace(",", "."));
        out[key] = Number.isFinite(n) ? n : null;
        break;
      }
      case "list": {
        const arr = Array.isArray(v) ? v : String(v).split(",");
        const list = [...new Set(arr.map((s) => String(s).trim()).filter(Boolean).map((s) => s.slice(0, 60)))].slice(0, 30);
        out[key] = JSON.stringify(list);
        break;
      }
      case "date": {
        const d = String(v).trim();
        if (!d) { out[key] = null; break; }
        if (!isIsoDate(d)) throw new HttpError(400, `Ongeldige datum voor ${key}: gebruik JJJJ-MM-DD`);
        out[key] = d;
        break;
      }
      case "bool":
        out[key] = v === true || v === 1 || v === "1" || v === "true" ? 1 : v === false || v === 0 || v === "0" || v === "false" ? 0 : null;
        break;
    }
  }
  // domeincontroles
  if (fields === NOTE_FIELDS) {
    if (out.method != null && !isMethod(out.method)) throw new HttpError(400, "Kies SDEN of WSET als methode");
    out.method = methodOf(out);
  }
  const method = methodOf(out);
  for (const key of OTHER_METHOD_FIELDS[method]) delete out[key];
  if (method === "wset") {
    for (const [all, parts] of Object.entries(WSET_AROMAS)) {
      if (!parts.some((k) => k in out)) continue;
      for (const k of parts) out[k] ??= "[]";
      out[all] = JSON.stringify([...new Set(parts.flatMap((k) => JSON.parse(String(out[k])) as string[]))]);
    }
  }
  for (const [key, allowed] of Object.entries(TASTING_ENUMS[method])) {
    if (out[key] != null && !allowed.includes(String(out[key]))) {
      throw new HttpError(400, `Ongeldige keuze voor ${key}: kies uit ${allowed.join(", ")}`);
    }
  }
  if (out.wine_type != null && !(WINE_TYPES as readonly string[]).includes(String(out.wine_type))) out.wine_type = null;
  if (out.acquisition != null && !ACQUISITIONS.includes(String(out.acquisition))) out.acquisition = "anders";
  if (out.price_unit != null && !PRICE_UNITS.includes(String(out.price_unit))) out.price_unit = "fles";
  if (typeof out.vintage === "number" && (out.vintage < 1800 || out.vintage > 2100)) out.vintage = null;
  if (typeof out.rating === "number") {
    out.rating = Math.min(5, Math.max(0.5, Math.round(out.rating * 2) / 2));
  }
  for (const f of SCALE_FIELDS) {
    if (typeof out[f] === "number" && ((out[f] as number) < 1 || (out[f] as number) > 5)) out[f] = null;
  }
  if (typeof out.price === "number" && out.price < 0) out.price = null;
  if ("is_private" in out) out.is_private = out.is_private ? 1 : 0;
  return out;
}

function parseRow<T extends Record<string, unknown>>(row: T, listFields: string[]): T {
  const r: Record<string, unknown> = { ...row };
  for (const f of listFields) {
    try {
      r[f] = JSON.parse(String(r[f] ?? "[]"));
    } catch {
      r[f] = [];
    }
  }
  return r as T;
}

function publicWine(row: Record<string, unknown>) {
  const w = parseRow(row, ["grapes"]);
  delete (w as Record<string, unknown>).ai_data;
  return {
    ...w,
    photo_url: row.photo_key ? `/photo/${row.photo_key}` : null,
    thumb_url: row.thumb_key ? `/photo/${row.thumb_key}` : row.photo_key ? `/photo/${row.photo_key}` : null,
    back_photo_url: row.back_photo_key ? `/photo/${row.back_photo_key}` : null,
  };
}

/** Notitie zoals de app hem krijgt: lijsten als arrays, oude (overgezette) kolommen weggelaten. */
function publicNote(row: Record<string, unknown>) {
  const n = parseRow(row, NOTE_LISTS);
  for (const legacy of ["appearance", "nose", "palate", "finish", "sweetness", "acidity", "tannin", "body", "finish_length", "aromas"]) {
    delete (n as Record<string, unknown>)[legacy];
  }
  return n;
}

/** Alleen wat `viewer` mag zien: gedeelde wijnen/notities plus de eigen privé-items. */
export async function listWines(env: Env, viewer: string) {
  const [wines, notes] = await env.DB.batch([
    env.DB.prepare(`SELECT w.* FROM wines w WHERE ${WINE_VISIBLE} ORDER BY w.created_at DESC`).bind(viewer),
    // Via de zichtbare flessen, zodat de notities van alle andere gebruikers niet worden gelezen.
    env.DB.prepare(`SELECT n.* FROM wines w JOIN notes n ON n.wine_id = w.id WHERE ${WINE_VISIBLE} AND ${NOTE_VISIBLE} ORDER BY n.created_at ASC`).bind(viewer),
  ]);
  const byWine = new Map<string, unknown[]>();
  for (const n of notes.results as Record<string, unknown>[]) {
    const list = byWine.get(n.wine_id as string) ?? [];
    list.push(publicNote(n));
    byWine.set(n.wine_id as string, list);
  }
  return (wines.results as Record<string, unknown>[]).map((w) => ({
    ...publicWine(w),
    notes: byWine.get(w.id as string) ?? [],
  }));
}

/** Eén wijn zoals `viewer` hem mag zien; viewer null = openbare deelpagina (alleen gedeelde wijn en notities). */
export async function getWine(env: Env, id: string, viewer: string | null) {
  const wine = await env.DB.prepare(
    viewer === null
      ? "SELECT w.* FROM wines w WHERE w.id = ?2 AND w.public_share = 1 AND w.is_private = 0 AND ?1 = ''"
      : `SELECT w.* FROM wines w WHERE w.id = ?2 AND ${WINE_VISIBLE}`,
  )
    .bind(viewer ?? "", id)
    .first<Record<string, unknown>>();
  if (!wine) return null;
  const notes = await env.DB.prepare(`SELECT n.* FROM notes n WHERE n.wine_id = ?2 AND ${NOTE_VISIBLE} ORDER BY n.created_at ASC`)
    .bind(viewer ?? "", id)
    .all();
  return { ...publicWine(wine), notes: (notes.results as Record<string, unknown>[]).map(publicNote) };
}

/** Bestandstype bepalen aan de hand van de inhoud (niet wat de app opgeeft). */
function detectImageType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

async function storePhoto(env: Env, file: unknown, prefix: string, wineId: string, uploads?: string[]): Promise<string | null> {
  if (!file || typeof file === "string") return null;
  const blob = file as File;
  if (blob.size === 0) return null;
  if (blob.size > MAX_PHOTO_BYTES) throw new HttpError(413, "Foto is te groot (max 8 MB)");
  const key = await storePhotoBytes(env, new Uint8Array(await blob.arrayBuffer()), prefix, wineId, uploads);
  if (!key) throw new HttpError(400, "Dit bestand is geen geldige JPEG-, PNG- of WebP-foto");
  return key;
}

/** Foto opslaan op basis van de inhoud; null als het geen JPEG, PNG of WebP is (bijv. HEIC) of te groot is. */
export async function storePhotoBytes(env: Env, bytes: Uint8Array, prefix: string, wineId: string, uploads?: string[]): Promise<string | null> {
  if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return null;
  const type = detectImageType(bytes);
  if (!type) return null;
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const key = `${prefix}/${wineId}-${randomId(6)}.${ext}`;
  uploads?.push(key);
  await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } });
  return key;
}

async function discardPhotos(env: Env, keys: string[]) {
  if (!keys.length) return;
  try {
    await env.PHOTOS.delete(keys);
  } catch {
    // De nachtelijke opruimtaak probeert het opnieuw als R2 tijdelijk niet bereikbaar is.
    await env.DB.prepare("INSERT OR IGNORE INTO removed_photos (key) SELECT value FROM json_each(?)")
      .bind(JSON.stringify(keys)).run();
  }
}

/** Bij een verloren antwoord kan de schrijfactie al geslaagd zijn.
 * Vergelijk dan de betrokken sleutels met de werkelijk opgeslagen foto's. */
async function withWinePhotos(env: Env, id: string, create: boolean,
  save: (uploads: string[], replaced: string[]) => Promise<void>) {
  const uploads: string[] = [], replaced: string[] = [];
  try {
    await save(uploads, replaced);
  } catch (error) {
    if (uploads.length || replaced.length) {
      const row = await env.DB.prepare("SELECT photo_key, thumb_key, back_photo_key FROM wines WHERE id = ?")
        .bind(id).first<Record<string, string | null>>();
      if (!create || !row) {
        const current = new Set(Object.values(row ?? {}));
        await discardPhotos(env, [...uploads, ...replaced].filter(key => !current.has(key)));
      }
    }
    throw error;
  }
  await discardPhotos(env, replaced);
}

export function insertSql(table: string, data: Record<string, unknown>) {
  const cols = Object.keys(data);
  return { sql: `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, values: Object.values(data) };
}

function updateSql(table: string, data: Record<string, unknown>, id: string) {
  const cols = Object.keys(data);
  return { sql: `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`, values: [...Object.values(data), id] };
}

/** Nieuwe wijn: multipart met velden `data` (JSON: {wine, note, ai}), `photo` en `thumb`. */
export async function createWine(env: Env, user: SessionUser, req: Request) {
  const form = await req.formData();
  let payload: { wine?: Record<string, unknown>; note?: Record<string, unknown>; ai?: unknown; space_id?: string };
  try {
    payload = JSON.parse(String(form.get("data") ?? "{}"));
  } catch {
    throw new HttpError(400, "Ongeldige gegevens");
  }
  const wine = clean(payload.wine ?? {}, WINE_FIELDS);
  if (!wine.producer && !wine.name) throw new HttpError(400, "Vul minimaal producent of naam in");
  const space = await activeSpace(env, user.id, String(payload.space_id || personalSpaceId(user.id)));
  if (!space) throw new HttpError(403, "Je kunt alleen flessen toevoegen aan je eigen omgeving of een groep waar je lid van bent.");
  const note = payload.note ? clean(payload.note, NOTE_FIELDS) : null;
  if (note && "co_tasters" in note) note.co_tasters = await checkCoTasters(env, user.id, note.co_tasters, null, null, space.id);
  const id = crypto.randomUUID();
  const now = Date.now();
  await withEntrySlot(env, user, "wines", id, () => withWinePhotos(env, id, true, async (uploads) => {
    const photoKey = await storePhoto(env, form.get("photo"), "photos", id, uploads);
    const thumbKey = await storePhoto(env, form.get("thumb"), "thumbs", id, uploads);
    const backKey = await storePhoto(env, form.get("back_photo"), "photos", id, uploads);

    const stmts = [];
    const w = insertSql("wines", {
      ...wine, is_private: note?.is_private === 1 ? 1 : 0, space_id: space.id, public_share: space.default_public ? 1 : 0, id, created_by: user.id, created_at: now, updated_at: now, photo_key: photoKey, thumb_key: thumbKey, back_photo_key: backKey,
      ai_data: payload.ai ? JSON.stringify(payload.ai).slice(0, 20000) : null,
    });
    stmts.push(env.DB.prepare(w.sql).bind(...w.values));
    if (note) {
      const n = insertSql("notes", { ...note, id: crypto.randomUUID(), wine_id: id, user_id: user.id, created_at: now, updated_at: now });
      stmts.push(env.DB.prepare(n.sql).bind(...n.values));
    }
    await env.DB.batch(stmts);
  }));
  return getWine(env, id, user.id);
}

async function requireOwnWine(env: Env, user: SessionUser, id: string) {
  const row = await env.DB.prepare("SELECT id, created_by, space_id, photo_key, thumb_key, back_photo_key FROM wines WHERE id = ?")
    .bind(id)
    .first<{ id: string; created_by: string; space_id: string; photo_key: string | null; thumb_key: string | null; back_photo_key: string | null }>();
  if (!row || !(await activeSpace(env, user.id, row.space_id))) throw new HttpError(404, "Wijn niet gevonden");
  if (row.created_by !== user.id) throw new HttpError(403, "Alleen degene die de wijn heeft toegevoegd kan dit wijzigen");
  return row;
}

export async function updateWine(env: Env, user: SessionUser, id: string, body: Record<string, unknown>) {
  await requireOwnWine(env, user, id);
  const data = clean(body, WINE_FIELDS);
  if (Object.keys(data).length) {
    const u = updateSql("wines", { ...data, updated_at: Date.now() }, id);
    await env.DB.prepare(u.sql).bind(...u.values).run();
  }
  return getWine(env, id, user.id);
}

/**
 * Kleine foto toevoegen bij een fles die alleen een grote heeft (uit de wijnkelder); de app van de maker verkleint hem.
 * `for` = de foto waar hij bij hoort: is die intussen vervangen, dan gebeurt er niets.
 */
export async function addThumb(env: Env, user: SessionUser, id: string, req: Request) {
  const row = await requireOwnWine(env, user, id);
  const form = await req.formData();
  if (!row.photo_key || row.thumb_key || form.get("for") !== `/photo/${row.photo_key}`) return getWine(env, id, user.id);
  const key = await storePhoto(env, form.get("thumb"), "thumbs", id);
  if (!key) throw new HttpError(400, "Geen foto ontvangen");
  const res = await env.DB.prepare("UPDATE wines SET thumb_key = ? WHERE id = ? AND photo_key = ? AND thumb_key IS NULL").bind(key, id, row.photo_key).run();
  if (!res.meta.changes) await env.PHOTOS.delete(key);
  return getWine(env, id, user.id);
}

/** Voorkant (`photo` + `thumb`) en/of achterkant (`back_photo`) vervangen; `remove_back=1` verwijdert de achterkant. */
export async function replacePhoto(env: Env, user: SessionUser, id: string, req: Request) {
  const row = await requireOwnWine(env, user, id);
  const form = await req.formData();
  await withWinePhotos(env, id, false, async (uploads, old) => {
    const photoKey = await storePhoto(env, form.get("photo"), "photos", id, uploads);
    const thumbKey = photoKey ? await storePhoto(env, form.get("thumb"), "thumbs", id, uploads) : null;
    const backKey = await storePhoto(env, form.get("back_photo"), "photos", id, uploads);
    const removeBack = form.get("remove_back") === "1";
    if (!photoKey && !backKey && !removeBack) throw new HttpError(400, "Geen foto ontvangen");

    const sets: string[] = [];
    const values: unknown[] = [];
    if (photoKey) {
      sets.push("photo_key = ?", "thumb_key = ?");
      values.push(photoKey, thumbKey);
      old.push(...[row.photo_key, row.thumb_key].filter((k): k is string => !!k));
    }
    if (backKey || removeBack) {
      sets.push("back_photo_key = ?");
      values.push(backKey);
      if (row.back_photo_key) old.push(row.back_photo_key);
    }
    sets.push("updated_at = ?");
    // Bij twee gelijktijdige vervangingen mag alleen de eerste de gelezen versie vervangen.
    const result = await env.DB.prepare(`UPDATE wines SET ${sets.join(", ")} WHERE id = ?
      AND photo_key IS ? AND thumb_key IS ? AND back_photo_key IS ?`)
      .bind(...values, Date.now(), id, row.photo_key, row.thumb_key, row.back_photo_key).run();
    if (!result.meta.changes) throw new HttpError(409, "De foto's zijn intussen gewijzigd. Herlaad de wijn en probeer het opnieuw.");
  });
  return getWine(env, id, user.id);
}

export async function deleteWine(env: Env, user: SessionUser, id: string) {
  const row = await requireOwnWine(env, user, id);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM notes WHERE wine_id = ?").bind(id),
    env.DB.prepare("DELETE FROM wines WHERE id = ?").bind(id),
  ]);
  const keys = [row.photo_key, row.thumb_key, row.back_photo_key].filter((k): k is string => !!k);
  if (keys.length) await env.PHOTOS.delete(keys);
}

/**
 * Mede-proevers controleren: alleen bestaande gebruikers, niet de maker zelf, en niemand die bij deze fles
 * al een eigen notitie heeft of al mede-proever is van een andere notitie (anders telt diegene dubbel).
 * Geeft de opgeschoonde lijst als JSON terug.
 */
async function checkCoTasters(env: Env, authorId: string, raw: unknown, wineId: string | null, noteId: string | null, spaceId: string): Promise<string> {
  let list: string[];
  try {
    list = JSON.parse(String(raw ?? "[]"));
  } catch {
    list = [];
  }
  list = [...new Set(list.map((x) => String(x).toLowerCase()))].filter((x) => x !== authorId);
  if (!list.length) return "[]";
  const users = (await env.DB.prepare("SELECT id, name FROM users").all<{ id: string; name: string }>()).results;
  const names = new Map(users.map((u) => [u.id, u.name]));
  const unknown = list.filter((x) => !names.has(x));
  if (unknown.length) throw new HttpError(400, `Onbekende mede-proever: ${unknown.join(", ")}`);
  const members = new Set(
    (await env.DB.prepare("SELECT user_id FROM space_members WHERE space_id = ? AND status = 'active'").bind(spaceId).all<{ user_id: string }>()).results.map((r) => r.user_id),
  );
  const outside = list.filter((x) => !members.has(x));
  if (outside.length) {
    throw new HttpError(400, `Mede-proevers moeten lid zijn van deze omgeving: ${outside.map((x) => names.get(x)).join(", ")} is dat niet.`);
  }
  if (wineId) {
    for (const id of list) {
      const clash = await env.DB.prepare(`SELECT n.id, n.is_private FROM notes n WHERE n.wine_id = ?2 AND n.id <> ?3 AND ${NOTE_MEMBER("n")} LIMIT 1`)
        .bind(id, wineId, noteId ?? "")
        .first<{ id: string; is_private: number }>();
      if (clash) {
        // Bij een privé-notitie niet verraden dat die bestaat.
        throw new HttpError(409, clash.is_private === 1
          ? `${names.get(id)} kan bij deze fles niet als mede-proever worden toegevoegd.`
          : `${names.get(id)} heeft bij deze fles al een eigen proefnotitie (of staat al bij een andere notitie).`);
      }
    }
  }
  return JSON.stringify(list);
}

/** De notitie van deze gebruiker bij deze wijn: als maker of als mede-proever. */
async function findMyNote(env: Env, userId: string, wineId: string) {
  return env.DB.prepare(`SELECT n.id, n.user_id, n.co_tasters, n.method, n.updated_at FROM notes n WHERE n.wine_id = ?2 AND ${NOTE_MEMBER("n")} LIMIT 1`)
    .bind(userId, wineId)
    .first<{ id: string; user_id: string; co_tasters: string; method: string; updated_at: number }>();
}

function noteConflict(): never {
  throw new HttpError(409, "Deze notitie is intussen gewijzigd of verwijderd. Controleer de laatste versie.", "note_conflict");
}

function checkNoteVersion(current: { id: string; updated_at: number } | null, body: Record<string, unknown>) {
  const expected = current ? `${current.id}:${current.updated_at}` : null;
  if (body.version === undefined) {
    throw new HttpError(409, "Je gebruikt een oude versie van de app. Kopieer je invoer en herlaad de pagina.");
  }
  if (body.version !== expected) noteConflict();
}

/**
 * Proefnotitie aanmaken of bijwerken. Bestaat er al een notitie waar je bij hoort (als maker of mede-proever),
 * dan wordt die bijgewerkt. Alleen de maker past de lijst met proevers (co_tasters, guests) en de privé-instelling aan.
 */
export async function upsertNote(env: Env, user: SessionUser, wineId: string, body: Record<string, unknown>) {
  const wine = await env.DB.prepare(`SELECT w.id, w.created_by, w.is_private, w.space_id FROM wines w WHERE w.id = ?2 AND ${WINE_VISIBLE}`)
    .bind(user.id, wineId)
    .first<{ id: string; created_by: string; is_private: number; space_id: string }>();
  if (!wine) throw new HttpError(404, "Wijn niet gevonden");
  const current = await findMyNote(env, user.id, wineId);
  checkNoteVersion(current, body);
  if (current && body.method && body.method !== current.method) {
    throw new HttpError(409, "Er is al een proefnotitie met de andere methode bij deze fles. Ververs de app en bewerk die notitie.");
  }
  const data = clean({ ...body, method: current?.method ?? body.method }, NOTE_FIELDS);
  const now = Math.max(Date.now(), (current?.updated_at ?? 0) + 1);
  const author = current?.user_id ?? user.id;
  if (current && current.user_id !== user.id) {
    // Mede-proevers bewerken de inhoud, niet wie er bij de notitie horen en ook niet of die privé is.
    delete data.co_tasters;
    delete data.guests;
    delete data.is_private;
  }
  if ("co_tasters" in data) data.co_tasters = await checkCoTasters(env, author, data.co_tasters, wineId, current?.id ?? null, wine.space_id);
  const id = current?.id ?? crypto.randomUUID();
  if (current) {
    const u = updateSql("notes", { ...data, updated_at: now }, id);
    const result = await env.DB.prepare(u.sql + " AND updated_at = ?").bind(...u.values, current.updated_at).run();
    if (!result.meta.changes) noteConflict();
  } else {
    await withEntrySlot(env, user, "notes", id, async () => {
      const fields = { ...data, id, wine_id: wineId, user_id: user.id, created_at: now, updated_at: now };
      // Iemand kan intussen dezelfde notitie hebben aangemaakt of ons als mede-proever hebben toegevoegd.
      const result = await env.DB.prepare(
        `INSERT INTO notes (${Object.keys(fields).join(", ")}) SELECT ${Object.keys(fields).map(() => "?").join(", ")}
         WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = ? AND ${NOTE_MEMBER("n", "?")})`,
      ).bind(...Object.values(fields), wineId, user.id, user.id).run();
      if (!result.meta.changes) noteConflict();
    });
  }
  // Alleen de nog actuele notitie mag de zichtbaarheid van de eigen fles bijwerken.
  if (wine.created_by === author && "is_private" in data) {
    await env.DB.prepare(
      `UPDATE wines SET is_private = ?, updated_at = ? WHERE id = ?
       AND EXISTS (SELECT 1 FROM notes WHERE id = ? AND updated_at = ?)
       AND NOT EXISTS (SELECT 1 FROM notes WHERE wine_id = ? AND user_id <> ?)`,
    ).bind(data.is_private, now, wineId, id, now, wineId, author).run();
  }
  return getWine(env, wineId, user.id);
}

/** Maker: notitie verwijderen. Mede-proever: jezelf uit de notitie halen. */
export async function deleteNote(env: Env, user: SessionUser, wineId: string, body: Record<string, unknown>) {
  const current = await findMyNote(env, user.id, wineId);
  checkNoteVersion(current, body);
  if (!current) noteConflict();
  const { id, updated_at } = current;
  const stmt = current.user_id === user.id
    ? env.DB.prepare("DELETE FROM notes WHERE id = ? AND updated_at = ?").bind(id, updated_at)
    : env.DB.prepare("UPDATE notes SET co_tasters = ?, updated_at = ? WHERE id = ? AND updated_at = ?")
        .bind(JSON.stringify((JSON.parse(current.co_tasters || "[]") as string[]).filter(x => x !== user.id)),
          Math.max(Date.now(), updated_at + 1), id, updated_at);
  if (!(await stmt.run()).meta.changes) noteConflict();
  return getWine(env, wineId, user.id);
}

// ---------- limieten voor nieuwe gebruikers ----------

export const NEW_USER_DAY_LIMIT = 15;
export const NEW_USER_WEEK_LIMIT = 30;

/**
 * Nieuwe gebruikers (niet Angela, Dorien, Tije): maximaal 15 nieuwe flessen/proefnotities per dag en 30 per 7 dagen.
 * Atomisch geteld vóór het opslaan; verwijderen geeft geen ruimte terug.
 */
/**
 * Limieten voor nieuwe proefnotities (incl. nieuwe flessen). Angela, Dorien en Tije: onbeperkt.
 * Anderen: wat de beheerder heeft ingesteld, anders de standaard. null = onbeperkt.
 */
export async function entryLimits(env: Env, user: SessionUser): Promise<{ day: number | null; week: number | null } | null> {
  if (user.legacy) return null;
  const r = await env.DB.prepare("SELECT entry_day_limit AS d, entry_week_limit AS w FROM users WHERE id = ?")
    .bind(user.id)
    .first<{ d: number | null; w: number | null }>();
  const pick = (v: number | null | undefined, def: number) => (v === null || v === undefined ? def : v < 0 ? null : v);
  return { day: pick(r?.d, NEW_USER_DAY_LIMIT), week: pick(r?.w, NEW_USER_WEEK_LIMIT) };
}

const NO_ENTRIES = "Je kunt op dit moment geen proefnotities toevoegen. Vraag de beheerder als je denkt dat dit niet klopt.";

/** Reserveer tot de schrijfactie klaar is. Een latere leesfout maakt de invoer niet ongedaan. */
async function withEntrySlot(env: Env, user: SessionUser, table: "wines" | "notes", id: string, save: () => Promise<void>) {
  const lim = await entryLimits(env, user);
  if (!lim) return save();
  if (lim.day === 0 || lim.week === 0) throw new HttpError(429, NO_ENTRIES);
  const now = Date.now();
  const day = utcDay(now);
  const today = await takeDailySlot(env, "entry", user.id, lim.day ?? 1_000_000_000, day);
  if (today === null) throw new HttpError(429, `Je kunt maximaal ${lim.day} proefnotities per dag toevoegen. Morgen kan het weer.`);
  try {
    if (lim.week !== null) {
      const days = Array.from({ length: 7 }, (_, i) => utcDay(now - i * 86400_000));
      const week = await env.DB.prepare(
        `SELECT COALESCE(SUM(count), 0) AS c FROM daily_counters WHERE kind = 'entry' AND user_id = ? AND day IN (${days.map(() => "?").join(",")})`,
      )
        .bind(user.id, ...days)
        .first<{ c: number }>();
      if ((week?.c ?? 0) > lim.week) {
        throw new HttpError(429, `Je kunt maximaal ${lim.week} proefnotities per 7 dagen toevoegen.`);
      }
    }
    await save();
  } catch (error) {
    // De database kan de opdracht al hebben verwerkt als het antwoord wegvalt.
    const stored = await env.DB.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).bind(id).first();
    if (!stored) await releaseDailySlot(env, "entry", user.id, day);
    throw error;
  }
}

/** Hoeveel heeft deze gebruiker vandaag / deze 7 dagen toegevoegd (voor de app). null-limiet = onbeperkt. */
export async function entryUsage(env: Env, user: SessionUser) {
  const lim = await entryLimits(env, user);
  if (!lim) return null;
  const days = Array.from({ length: 7 }, (_, i) => utcDay(Date.now() - i * 86400_000));
  const rows = (
    await env.DB.prepare(`SELECT day, count FROM daily_counters WHERE kind = 'entry' AND user_id = ? AND day IN (${days.map(() => "?").join(",")})`)
      .bind(user.id, ...days)
      .all<{ day: string; count: number }>()
  ).results;
  return {
    today: rows.find((r) => r.day === days[0])?.count ?? 0,
    week: rows.reduce((s2, r) => s2 + r.count, 0),
    day_limit: lim.day,
    week_limit: lim.week,
  };
}

// ---------- openbare deellink en verplaatsen ----------

/**
 * Openbare deellink aan of uit. Aanzetten alleen door wie de fles heeft toegevoegd (de notities van anderen bij de fles
 * worden dan ook openbaar, tenzij die privé staan); uitzetten mag iedereen die de fles ziet. Niet voor privé-flessen.
 */
export async function setPublicShare(env: Env, user: SessionUser, wineId: string, on: boolean) {
  const wine = await env.DB.prepare(`SELECT w.id, w.is_private, w.created_by FROM wines w WHERE w.id = ?2 AND ${WINE_VISIBLE}`)
    .bind(user.id, wineId)
    .first<{ id: string; is_private: number; created_by: string }>();
  if (!wine) throw new HttpError(404, "Wijn niet gevonden");
  if (on && wine.is_private) throw new HttpError(400, "Een privé fles kan niet openbaar gedeeld worden.");
  if (on && wine.created_by !== user.id) throw new HttpError(403, "Alleen degene die de fles heeft toegevoegd kan een openbare deellink aanzetten.");
  await env.DB.prepare("UPDATE wines SET public_share = ?, updated_at = ? WHERE id = ?").bind(on ? 1 : 0, Date.now(), wineId).run();
  return getWine(env, wineId, user.id);
}

/** Fles naar een andere omgeving verplaatsen (alleen degene die hem toevoegde; alle proevers moeten daar lid zijn). */
export async function moveWine(env: Env, user: SessionUser, wineId: string, targetSpace: string) {
  const row = await requireOwnWine(env, user, wineId);
  const target = await activeSpace(env, user.id, targetSpace);
  if (!target) throw new HttpError(403, "Je bent geen lid van die omgeving.");
  const notes = (await env.DB.prepare("SELECT user_id, co_tasters FROM notes WHERE wine_id = ?").bind(row.id).all<{ user_id: string; co_tasters: string }>()).results;
  const tasters = new Set(notes.flatMap((n) => [n.user_id, ...(JSON.parse(n.co_tasters || "[]") as string[])]));
  const members = new Set(
    (await env.DB.prepare("SELECT user_id FROM space_members WHERE space_id = ? AND status = 'active'").bind(target.id).all<{ user_id: string }>()).results.map((r) => r.user_id),
  );
  if ([...tasters].some((t) => !members.has(t))) {
    throw new HttpError(409, "Niet alle proevers van deze fles zijn lid van die omgeving; dan zouden zij hun notities kwijtraken.");
  }
  await env.DB.prepare("UPDATE wines SET space_id = ?, public_share = CASE WHEN ? = 0 THEN 0 ELSE public_share END, updated_at = ? WHERE id = ?")
    .bind(target.id, target.default_public, Date.now(), row.id)
    .run();
  return getWine(env, row.id, user.id);
}
