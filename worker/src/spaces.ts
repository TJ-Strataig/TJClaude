/**
 * Omgevingen: ieder heeft een privé-omgeving (alleen jij) en kan groepen aanmaken.
 * De eigenaar nodigt bestaande, actieve gebruikers uit (op e-mailadres); de uitgenodigde moet accepteren. Uitnodigen met
 * een link kan ook, zie groupLinks.ts.
 * Flessen en notities in een groep zijn zichtbaar voor alle actieve leden van die groep.
 */
import { SessionUser, releaseDailySlot, takeDailySlot } from "./auth";
import { visibleGroupLinks } from "./groupLinks";
import { appLink, mailReady, sendMail } from "./mail";
import { Env, HttpError, randomId } from "./util";

const MAX_GROUPS_OWNED = 20;
export const MAX_MEMBERS = 30;
const INVITES_PER_DAY = 20; // uitnodigingen per gebruiker per dag (elke uitnodiging is een mail)

export const personalSpaceId = (userId: string) => `p_${userId}`;

export async function ensurePersonalSpace(env: Env, userId: string) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO spaces (id, name, kind, owner_id, default_public, created_at) VALUES (?, 'Privé', 'personal', ?, 0, ?)")
      .bind(personalSpaceId(userId), userId, now),
    env.DB.prepare("INSERT OR IGNORE INTO space_members (space_id, user_id, role, status, created_at) VALUES (?, ?, 'owner', 'active', ?)")
      .bind(personalSpaceId(userId), userId, now),
  ]);
}

/** Is deze gebruiker actief lid van de omgeving? Geeft de omgeving terug, of null. */
export async function activeSpace(env: Env, userId: string, spaceId: string) {
  return env.DB.prepare(
    `SELECT s.id, s.kind, s.owner_id, s.default_public, m.role FROM spaces s
       JOIN space_members m ON m.space_id = s.id AND m.user_id = ? AND m.status = 'active'
     WHERE s.id = ?`,
  )
    .bind(userId, spaceId)
    .first<{ id: string; kind: string; owner_id: string; default_public: number; role: string }>();
}

/** Mijn omgevingen (met leden), openstaande uitnodigingen, en de namen van iedereen met wie ik een omgeving deel. */
export async function mySpaces(env: Env, userId: string) {
  const [[spaces, members, invites], links] = await Promise.all([env.DB.batch([
    env.DB.prepare(
      `SELECT s.id, s.name, s.kind, s.owner_id, s.default_public, m.role FROM spaces s
         JOIN space_members m ON m.space_id = s.id AND m.user_id = ?1 AND m.status = 'active'
       ORDER BY s.kind = 'personal' DESC, s.created_at ASC`,
    ).bind(userId),
    env.DB.prepare(
      `SELECT m.space_id, m.user_id, m.role, m.status, u.name FROM space_members m JOIN users u ON u.id = m.user_id
       WHERE m.space_id IN (SELECT space_id FROM space_members WHERE user_id = ?1 AND status = 'active')
       ORDER BY m.created_at ASC`,
    ).bind(userId),
    env.DB.prepare(
      `SELECT s.id, s.name, s.owner_id, o.name AS owner_name, m.invited_by, i.name AS invited_by_name FROM space_members m
         JOIN spaces s ON s.id = m.space_id JOIN users o ON o.id = s.owner_id LEFT JOIN users i ON i.id = m.invited_by
       WHERE m.user_id = ?1 AND m.status = 'invited'`,
    ).bind(userId),
  ]), visibleGroupLinks(env, userId)]);
  const people: Record<string, string> = {};
  const bySpace = new Map<string, unknown[]>();
  for (const m of members.results as { space_id: string; user_id: string; role: string; status: string; name: string }[]) {
    if (m.status === "active") people[m.user_id] = m.name;
    const list = bySpace.get(m.space_id) ?? [];
    list.push({ id: m.user_id, name: m.name, role: m.role, status: m.status });
    bySpace.set(m.space_id, list);
  }
  return {
    spaces: (spaces.results as Record<string, unknown>[]).map((s) => ({ ...s, members: bySpace.get(s.id as string) ?? [], link: links.get(s.id as string) ?? null })),
    invites: invites.results,
    people,
  };
}

function cleanName(v: unknown): string {
  const n = String(v ?? "").replace(/\s+/g, " ").trim();
  if (n.length < 1 || n.length > 50 || /[\u0000-\u001f<>]/.test(n)) throw new HttpError(400, "Geef de groep een naam van 1 tot 50 tekens");
  return n;
}

export async function requireOwnedGroup(env: Env, user: SessionUser, spaceId: string) {
  const s = await activeSpace(env, user.id, spaceId);
  if (!s) throw new HttpError(404, "Groep niet gevonden");
  if (s.kind !== "group") throw new HttpError(400, "Dit is je privé-omgeving; daar kun je niemand uitnodigen.");
  if (s.owner_id !== user.id) throw new HttpError(403, "Alleen de maker van de groep kan dit.");
  return s;
}

export async function createGroup(env: Env, user: SessionUser, body: Record<string, unknown>) {
  const name = cleanName(body.name);
  const owned = await env.DB.prepare("SELECT COUNT(*) AS c FROM spaces WHERE owner_id = ? AND kind = 'group'").bind(user.id).first<{ c: number }>();
  if ((owned?.c ?? 0) >= MAX_GROUPS_OWNED) throw new HttpError(429, `Je kunt maximaal ${MAX_GROUPS_OWNED} groepen aanmaken.`);
  const id = `g_${randomId(9).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO spaces (id, name, kind, owner_id, default_public, created_at) VALUES (?, ?, 'group', ?, 0, ?)").bind(id, name, user.id, now),
    env.DB.prepare("INSERT INTO space_members (space_id, user_id, role, status, created_at) VALUES (?, ?, 'owner', 'active', ?)").bind(id, user.id, now),
  ]);
  return mySpaces(env, user.id);
}

export async function renameGroup(env: Env, user: SessionUser, spaceId: string, body: Record<string, unknown>) {
  await requireOwnedGroup(env, user, spaceId);
  await env.DB.prepare("UPDATE spaces SET name = ? WHERE id = ?").bind(cleanName(body.name), spaceId).run();
  return mySpaces(env, user.id);
}

export async function inviteToGroup(env: Env, user: SessionUser, spaceId: string, body: Record<string, unknown>) {
  await requireOwnedGroup(env, user, spaceId);
  const email = String(body.email ?? "").trim().toLowerCase();
  const target = await env.DB.prepare("SELECT id, name, email FROM users WHERE email = ? AND status = 'active'").bind(email).first<{ id: string; name: string; email: string }>();
  if (!target) throw new HttpError(404, "Er is geen actieve gebruiker met dit e-mailadres. Alleen goedgekeurde gebruikers kunnen worden uitgenodigd.");
  if (target.id === user.id) throw new HttpError(400, "Je zit zelf al in deze groep.");
  const count = await env.DB.prepare("SELECT COUNT(*) AS c FROM space_members WHERE space_id = ?").bind(spaceId).first<{ c: number }>();
  if ((count?.c ?? 0) >= MAX_MEMBERS) throw new HttpError(429, `Een groep kan maximaal ${MAX_MEMBERS} leden hebben.`);
  if ((await takeDailySlot(env, "invite", user.id, INVITES_PER_DAY)) === null) {
    throw new HttpError(429, `Je kunt maximaal ${INVITES_PER_DAY} uitnodigingen per dag versturen. Probeer het morgen opnieuw.`);
  }
  const res = await env.DB.prepare(
    "INSERT OR IGNORE INTO space_members (space_id, user_id, role, status, invited_by, created_at) VALUES (?, ?, 'member', 'invited', ?, ?)",
  )
    .bind(spaceId, target.id, user.id, Date.now())
    .run();
  if (!res.meta.changes) {
    await releaseDailySlot(env, "invite", user.id);
    throw new HttpError(409, `${target.name} is al lid of al uitgenodigd.`);
  }
  if (mailReady(env)) {
    const group = await env.DB.prepare("SELECT name FROM spaces WHERE id = ?").bind(spaceId).first<{ name: string }>();
    await sendMail(env, target.email, `Uitnodiging voor de groep "${group?.name}" in Wijnproefnotities`, [
      `Hallo ${target.name},`,
      "",
      `${user.name} nodigt je uit voor de proefnotitie-groep "${group?.name}".`,
      `Accepteer of weiger de uitnodiging in de app: ${appLink(env, "groepen")}`,
    ].join("\n")).catch((e) => console.error("Uitnodigingsmail mislukt", e));
  }
  return mySpaces(env, user.id);
}

export async function respondToInvite(env: Env, user: SessionUser, spaceId: string, accept: boolean) {
  const res = accept
    ? await env.DB.prepare("UPDATE space_members SET status = 'active' WHERE space_id = ? AND user_id = ? AND status = 'invited'").bind(spaceId, user.id).run()
    : await env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND user_id = ? AND status = 'invited'").bind(spaceId, user.id).run();
  if (!res.meta.changes) throw new HttpError(404, "Uitnodiging niet gevonden");
  return mySpaces(env, user.id);
}

export async function leaveGroup(env: Env, user: SessionUser, spaceId: string) {
  const s = await activeSpace(env, user.id, spaceId);
  if (!s || s.kind !== "group") throw new HttpError(404, "Groep niet gevonden");
  if (s.owner_id === user.id) throw new HttpError(400, "Je hebt deze groep gemaakt. Verwijder de groep, of verwijder eerst de andere leden.");
  const moved = await takeOwnWinesHome(env, spaceId, user.id);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND user_id = ?").bind(spaceId, user.id),
    // Net als bij verwijderen (removeMember): anders kan wie vertrekt met dezelfde uitnodigingslink weer terugkomen.
    env.DB.prepare("DELETE FROM group_links WHERE space_id = ?").bind(spaceId),
  ]);
  return { ...(await mySpaces(env, user.id)), moved };
}

export async function removeMember(env: Env, user: SessionUser, spaceId: string, memberId: string) {
  await requireOwnedGroup(env, user, spaceId);
  if (memberId === user.id) throw new HttpError(400, "Je kunt jezelf niet verwijderen.");
  await takeOwnWinesHome(env, spaceId, memberId);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM space_members WHERE space_id = ? AND user_id = ?").bind(spaceId, memberId),
    // Anders kan het verwijderde lid met dezelfde uitnodigingslink meteen weer terugkomen.
    env.DB.prepare("DELETE FROM group_links WHERE space_id = ?").bind(spaceId),
  ]);
  return mySpaces(env, user.id);
}

/**
 * Bij vertrekken uit (of verwijderd worden uit) een groep: je eigen flessen waar alleen jij een notitie bij hebt
 * (geen notities of mede-proevers van anderen) gaan mee naar je privé-omgeving, zonder openbare deellink.
 * Flessen waar anderen ook bij hebben geproefd blijven in de groep. Geeft het aantal verplaatste flessen terug.
 */
async function takeOwnWinesHome(env: Env, spaceId: string, userId: string): Promise<number> {
  const member = await env.DB.prepare("SELECT status FROM space_members WHERE space_id = ? AND user_id = ?").bind(spaceId, userId).first<{ status: string }>();
  if (member?.status !== "active") return 0;
  await ensurePersonalSpace(env, userId);
  const res = await env.DB.prepare(
    `UPDATE wines SET space_id = ?3, public_share = 0, updated_at = ?4
     WHERE space_id = ?1 AND created_by = ?2
       AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = wines.id AND (n.user_id <> ?2 OR json_array_length(n.co_tasters) > 0))`,
  )
    .bind(spaceId, userId, personalSpaceId(userId), Date.now())
    .run();
  return res.meta.changes ?? 0;
}

export async function deleteGroup(env: Env, user: SessionUser, spaceId: string) {
  await requireOwnedGroup(env, user, spaceId);
  if (spaceId === "adt") throw new HttpError(400, "De oorspronkelijke groep kan niet worden verwijderd.");
  const wines = await env.DB.prepare("SELECT COUNT(*) AS c FROM wines WHERE space_id = ?").bind(spaceId).first<{ c: number }>();
  if (wines?.c) throw new HttpError(409, `Er staan nog ${wines.c} flessen in deze groep. Verplaats of verwijder die eerst.`);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM space_members WHERE space_id = ?").bind(spaceId),
    env.DB.prepare("DELETE FROM spaces WHERE id = ?").bind(spaceId),
  ]);
  return mySpaces(env, user.id);
}
