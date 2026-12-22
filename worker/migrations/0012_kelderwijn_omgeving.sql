-- Kelderwijnen van gebruikers met een eigen wijnkelder kwamen door de standaardwaarde van space_id in de groep van
-- Angela, Dorien en Tije terecht: zichtbaar voor die groep, maar niet voor de gebruiker zelf. Zet ze in de eigen
-- privé-omgeving. Alleen als de maker geen lid is van die groep en er geen notitie van iemand anders bij staat.
UPDATE wines SET space_id = 'p_' || created_by, public_share = 0
WHERE space_id = 'adt' AND cellar_wine_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM spaces s WHERE s.id = 'p_' || wines.created_by)
  AND NOT EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = 'adt' AND m.user_id = wines.created_by)
  AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.wine_id = wines.id AND n.user_id <> wines.created_by);
