/**
 * Een account met alle bijbehorende gegevens verwijderen (AVG: recht op wissing).
 *
 * - Privé-omgeving: alle flessen, notities en foto's weg.
 * - Groepen die je hebt gemaakt: gaan over naar het lid dat het langst in de groep zit; zonder andere leden
 *   wordt de groep met alle flessen verwijderd.
 * - Je flessen in groepen: waar anderen een eigen notitie bij hebben, blijft de fles voor hen bestaan en gaat over
 *   naar degene met de oudste notitie; anders wordt de fles verwijderd.
 * - Je notities: weg. Als mede-proever word je uit notities van anderen gehaald.
 * - Koppeling met de wijnkelder, e-maillinks, inlogcodes, passkeys, dagtellers (ook die per netwerk) en foute pincodes per netwerk: weg.
 */
import { unlink } from "./cellar";
import { SessionUser } from "./auth";
import { Env } from "./util";

interface WineRow {
  id: string;
  space_id: string;
  created_by: string;
  photo_key: string | null;
  thumb_key: string | null;
  back_photo_key: string | null;
  others: number;
}

export async function eraseAccount(env: Env, userId: string): Promise<void> {
  // Wijnkelder: toegang intrekken (best effort; de koppeling verdwijnt hoe dan ook).
  await unlink(env, { id: userId } as SessionUser).catch((e) => console.error("Wijnkelder ontkoppelen mislukt", e));

  // Omgevingen van deze gebruiker: privé altijd weg; een groep gaat over naar het oudste andere actieve lid.
  const owned = (
    await env.DB.prepare(
      `SELECT s.id, s.kind,
         (SELECT m.user_id FROM space_members m WHERE m.space_id = s.id AND m.user_id <> ?1 AND m.status = 'active'
          ORDER BY m.created_at ASC LIMIT 1) AS heir
       FROM spaces s WHERE s.owner_id = ?1`,
    )
      .bind(userId)
      .all<{ id: string; kind: string; heir: string | null }>()
  ).results;
  const dropSpaces = owned.filter((s) => s.kind === "personal" || !s.heir).map((s) => s.id);
  const handOver = owned.filter((s) => s.kind === "group" && s.heir) as { id: string; heir: string }[];

  // Flessen die geraakt worden: alles in de omgevingen die verdwijnen, plus wat deze gebruiker elders heeft toegevoegd.
  const inList = dropSpaces.map((_, i) => `?${i + 2}`).join(",") || "NULL";
  const wines = (
    await env.DB.prepare(
      `SELECT w.id, w.space_id, w.created_by, w.photo_key, w.thumb_key, w.back_photo_key,
         EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id AND n.user_id <> ?1) AS others
       FROM wines w WHERE w.space_id IN (${inList}) OR w.created_by = ?1`,
    )
      .bind(userId, ...dropSpaces)
      .all<WineRow>()
  ).results;
  const drop = new Set(dropSpaces);
  const toDelete = wines.filter((w) => drop.has(w.space_id) || !w.others);
  const toTransfer = wines.filter((w) => !drop.has(w.space_id) && w.others);

  const stmts: D1PreparedStatement[] = [];
  for (const s of handOver) {
    stmts.push(env.DB.prepare("UPDATE spaces SET owner_id = ? WHERE id = ?").bind(s.heir, s.id));
    stmts.push(env.DB.prepare("UPDATE space_members SET role = 'owner' WHERE space_id = ? AND user_id = ?").bind(s.id, s.heir));
  }
  // Per soort één statement met een JSON-lijst van id's (D1 telt elk statement als query).
  const transferIds = JSON.stringify(toTransfer.map((w) => w.id));
  const deleteIds = JSON.stringify(toDelete.map((w) => w.id));
  stmts.push(
    env.DB.prepare(
      `UPDATE wines SET created_by = (SELECT n.user_id FROM notes n WHERE n.wine_id = wines.id AND n.user_id <> ?1 ORDER BY n.created_at ASC LIMIT 1),
         updated_at = ?2 WHERE id IN (SELECT value FROM json_each(?3))`,
    ).bind(userId, Date.now(), transferIds),
    env.DB.prepare("DELETE FROM notes WHERE wine_id IN (SELECT value FROM json_each(?))").bind(deleteIds),
    env.DB.prepare("DELETE FROM wines WHERE id IN (SELECT value FROM json_each(?))").bind(deleteIds),
  );
  for (const id of dropSpaces) stmts.push(env.DB.prepare("DELETE FROM spaces WHERE id = ?").bind(id)); // leden vervallen mee
  stmts.push(
    env.DB.prepare("DELETE FROM notes WHERE user_id = ?").bind(userId),
    env.DB.prepare(
      `UPDATE notes SET updated_at = MAX(updated_at + 1, ?2), co_tasters = (SELECT json_group_array(value) FROM json_each(notes.co_tasters) WHERE value <> ?1)
       WHERE EXISTS (SELECT 1 FROM json_each(notes.co_tasters) WHERE value = ?1)`,
    ).bind(userId, Date.now()),
    env.DB.prepare("UPDATE space_members SET invited_by = NULL WHERE invited_by = ?").bind(userId),
    env.DB.prepare("DELETE FROM space_members WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM group_links WHERE created_by = ?").bind(userId), // een ander lid kan een nieuwe maken
    env.DB.prepare("DELETE FROM group_link_requests WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM cellar_links WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM cellar_link_requests WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM cellar_grants WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM cellar_requests WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM auth_tokens WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM email_codes WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM passkeys WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM passkey_challenges WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM login_attempts WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM daily_counters WHERE user_id = ?1 OR substr(user_id, 1, length(?2)) = ?2").bind(userId, `${userId}|`),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId),
  );
  await env.DB.batch(stmts); // één transactie: alles of niets

  // Foto's pas na het wissen uit de database (zonder database-regel zijn ze nergens meer zichtbaar).
  const keys = toDelete.flatMap((w) => [w.photo_key, w.thumb_key, w.back_photo_key]).filter((k): k is string => !!k);
  for (let i = 0; i < keys.length; i += 1000) await env.PHOTOS.delete(keys.slice(i, i + 1000));
}
