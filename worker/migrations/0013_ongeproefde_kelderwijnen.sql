-- De eerste versie van de synchronisatieknop (live sinds 22-12-2026 14:42:33 UTC) zette ook ongeproefde kelderwijnen in
-- de lijst. Die gaan er weer uit; ze staan nog gewoon in de wijnkelder.
--
-- Herkenning. De knop schreef alle wijnen van één verzoek met hetzelfde tijdstip, met created_at = updated_at en met een
-- voorraad. Een wijn die via "Fles uit de wijnkelder" is gekozen begint zonder voorraad; krijgt hij die later, dan
-- verandert updated_at mee. Een rij met voorraad en created_at = updated_at komt dus zeker van de knop, en rijen met
-- precies datzelfde created_at en dezelfde maker uit hetzelfde verzoek (ook als ze later zijn bijgewerkt).
-- Wijnen met een proefnotitie (van wie dan ook, ook privé) of een aangezette deellink blijven staan.
CREATE TABLE removed_photos (key TEXT PRIMARY KEY); -- de Worker haalt deze 's nachts uit R2 (purgeRemovedPhotos)

CREATE TABLE cleanup_0013 AS
SELECT w.id, w.photo_key, w.thumb_key, w.back_photo_key FROM wines w
WHERE w.cellar_wine_id IS NOT NULL AND w.created_at >= 1797950553000 AND w.public_share = 0
  AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = w.id)
  AND EXISTS (SELECT 1 FROM wines s WHERE s.created_at = w.created_at AND s.created_by = w.created_by
    AND s.cellar_wine_id IS NOT NULL AND s.stock IS NOT NULL AND s.updated_at = s.created_at);

INSERT OR IGNORE INTO removed_photos (key)
  SELECT photo_key FROM cleanup_0013 WHERE photo_key IS NOT NULL
  UNION SELECT thumb_key FROM cleanup_0013 WHERE thumb_key IS NOT NULL
  UNION SELECT back_photo_key FROM cleanup_0013 WHERE back_photo_key IS NOT NULL;
DELETE FROM wines WHERE id IN (SELECT id FROM cleanup_0013);
DROP TABLE cleanup_0013;
