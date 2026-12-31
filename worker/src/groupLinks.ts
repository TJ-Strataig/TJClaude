/**
 * Uitnodigingslink voor een groep, om te delen via bijvoorbeeld WhatsApp.
 *
 * - Elk actief lid van de groep kan de link maken en delen. Er is er hooguit één per groep; meer mensen kunnen hem
 *   gebruiken, tot hij na LINK_TTL verloopt of de maker van de groep hem intrekt. Wordt een lid verwijderd of vertrekt er een lid, dan vervalt de link ook (zie removeMember en leaveGroup).
 * - Wie een account heeft, wordt na bevestigen meteen lid. Wie nog geen account heeft, meldt zich via de link aan; de
 *   beheerder keurt die aanmelding goed zoals elke andere, en pas dan wordt het account lid (group_link_requests).
 * - De link laat alleen de naam van de groep en de voornaam van de maker zien, geen leden of flessen.
 */
import { SessionUser } from "./auth";
import { decryptText, encryptText, tokenHash } from "./crypto";
import { appLink } from "./mail";
import { MAX_MEMBERS, activeSpace, mySpaces, requireOwnedGroup } from "./spaces";
import { Env, HttpError } from "./util";

const LINK_TTL = 7 * 86400_000;
const PURPOSE = "group-link";
const INVALID = "Deze uitnodigingslink is verlopen of ingetrokken. Vraag degene van wie je hem kreeg om een nieuwe.";
const FULL = `Deze groep is vol (maximaal ${MAX_MEMBERS} leden).`;

const hashOf = (env: Env, token: unknown) => tokenHash(env, `${PURPOSE}:${String(token ?? "")}`);

/** Alleen cijfers en a-f: WhatsApp laat een _ of - aan het eind van een link soms weg. */
const newToken = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** De geldige links van de groepen waar deze gebruiker actief lid van is, per groep. */
export async function visibleGroupLinks(env: Env, userId: string) {
  const rows = await env.DB.prepare(
    `SELECT l.space_id, l.token_enc, l.expires_at FROM group_links l
       JOIN space_members m ON m.space_id = l.space_id AND m.user_id = ? AND m.status = 'active'
       JOIN users c ON c.id = l.created_by AND c.status = 'active'
     WHERE l.expires_at > ?`,
  )
    .bind(userId, Date.now())
    .all<{ space_id: string; token_enc: string; expires_at: number }>();
  const links = new Map<string, { url: string; expires_at: number }>();
  for (const r of rows.results) {
    // Niet te ontcijferen (SESSION_SECRET is gewijzigd): dan werkt de link ook niet meer.
    const token = await decryptText(env, PURPOSE, r.token_enc).catch(() => null);
    if (token) links.set(r.space_id, { url: appLink(env, `uitnodiging/${token}`), expires_at: r.expires_at });
  }
  return links;
}

/** Link maken; is er al een geldige, dan blijft die staan. */
export async function createGroupLink(env: Env, user: SessionUser, spaceId: string) {
  const space = await activeSpace(env, user.id, spaceId);
  if (space?.kind !== "group") throw new HttpError(404, "Groep niet gevonden");
  if (!(await visibleGroupLinks(env, user.id)).has(spaceId)) {
    const token = newToken();
    const now = Date.now();
    await env.DB.prepare(
      "INSERT OR REPLACE INTO group_links (space_id, token_hash, token_enc, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(spaceId, await hashOf(env, token), await encryptText(env, PURPOSE, token), user.id, now, now + LINK_TTL)
      .run();
  }
  return mySpaces(env, user.id);
}

/** Link intrekken (alleen de maker van de groep). Aanmeldingen via de link die nog op goedkeuring wachten, worden daarna geen lid meer van de groep. */
export async function revokeGroupLink(env: Env, user: SessionUser, spaceId: string) {
  await requireOwnedGroup(env, user, spaceId);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM group_links WHERE space_id = ?").bind(spaceId),
    env.DB.prepare("DELETE FROM group_link_requests WHERE space_id = ?").bind(spaceId),
  ]);
  return mySpaces(env, user.id);
}

/** De groep bij een geldige link; een link werkt niet als de maker van de groep of van de link is geblokkeerd. */
export async function findGroupLink(env: Env, token: unknown) {
  const row = await env.DB.prepare(
    `SELECT s.id, s.name, o.name AS owner_name FROM group_links l
       JOIN spaces s ON s.id = l.space_id JOIN users o ON o.id = s.owner_id AND o.status = 'active'
       JOIN users c ON c.id = l.created_by AND c.status = 'active'
     WHERE l.token_hash = ? AND l.expires_at > ?`,
  )
    .bind(await hashOf(env, token), Date.now())
    .first<{ id: string; name: string; owner_name: string }>();
  if (!row) throw new HttpError(404, INVALID, "link_invalid");
  return row;
}

/** Openbaar: waarvoor is deze link? */
export async function groupLinkInfo(env: Env, body: Record<string, unknown>) {
  const { name, owner_name } = await findGroupLink(env, body.token);
  return { name, owner_name };
}

/** Lid worden via de link. */
export async function joinWithLink(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const group = await findGroupLink(env, body.token);
  const [accepted, joined] = await env.DB.batch([
    // Al per e-mail uitgenodigd: die uitnodiging is hiermee geaccepteerd.
    env.DB.prepare("UPDATE space_members SET status = 'active' WHERE space_id = ? AND user_id = ? AND status = 'invited'").bind(group.id, user.id),
    addMember(env, group.id, user.id),
  ]);
  if (!accepted.meta.changes && !joined.meta.changes) {
    const member = await env.DB.prepare("SELECT 1 FROM space_members WHERE space_id = ? AND user_id = ?").bind(group.id, user.id).first();
    if (!member) throw new HttpError(429, FULL);
  }
  return { ...(await mySpaces(env, user.id)), joined: group.name };
}

/** Lid toevoegen, tenzij de groep vol is of de gebruiker er al in zit (tellen en toevoegen in één opdracht). */
function addMember(env: Env, spaceId: string, userId: string) {
  return env.DB.prepare(
    `INSERT OR IGNORE INTO space_members (space_id, user_id, role, status, invited_by, created_at)
     SELECT s.id, ?2, 'member', 'active', s.owner_id, ?3 FROM spaces s
     WHERE s.id = ?1 AND (SELECT COUNT(*) FROM space_members m WHERE m.space_id = s.id) < ?4`,
  ).bind(spaceId, userId, Date.now(), MAX_MEMBERS);
}

// ---------- nieuwe aanmeldingen via de link ----------

export const saveGroupRequest = (env: Env, userId: string, spaceId: string) =>
  env.DB.prepare("INSERT INTO group_link_requests (user_id, space_id, created_at) VALUES (?, ?, ?)").bind(userId, spaceId, Date.now());

export const getGroupRequest = (env: Env, userId: string) =>
  env.DB.prepare(
    `SELECT s.id, s.name, o.name AS owner_name FROM group_link_requests r
       JOIN spaces s ON s.id = r.space_id JOIN users o ON o.id = s.owner_id WHERE r.user_id = ?`,
  )
    .bind(userId)
    .first<{ id: string; name: string; owner_name: string }>();

/** Na goedkeuring door de beheerder: lid maken. Geeft de naam van de groep terug, of null (geen aanvraag, of de groep is vol). */
export async function completeGroupRequest(env: Env, userId: string): Promise<string | null> {
  const request = await getGroupRequest(env, userId);
  if (!request) return null;
  const [added] = await env.DB.batch([
    addMember(env, request.id, userId),
    env.DB.prepare("DELETE FROM group_link_requests WHERE user_id = ?").bind(userId),
  ]);
  return added.meta.changes ? request.name : null;
}
