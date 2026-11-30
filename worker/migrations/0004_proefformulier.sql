-- Proefnotities volgens het proefformulier: Kleur, Geur, Smaak, Oordeel.
ALTER TABLE notes ADD COLUMN clarity TEXT;            -- helder / troebel
ALTER TABLE notes ADD COLUMN color_intensity TEXT;    -- bleek / gemiddeld / diep
ALTER TABLE notes ADD COLUMN color_hue TEXT;          -- kleur (tint), vrij veld
ALTER TABLE notes ADD COLUMN color_note TEXT;         -- toelichting kleur

ALTER TABLE notes ADD COLUMN nose_condition TEXT;     -- zuiver / onzuiver
ALTER TABLE notes ADD COLUMN nose_intensity TEXT;     -- licht / gemiddeld / hoog
ALTER TABLE notes ADD COLUMN nose_aromas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN oak TEXT;                -- geen / lichte houttonen / sterke houttonen
ALTER TABLE notes ADD COLUMN development TEXT;        -- jong / ontwikkeld / geoxideerd
ALTER TABLE notes ADD COLUMN nose_note TEXT;          -- toelichting geur

ALTER TABLE notes ADD COLUMN sweetness_level TEXT;    -- droog / iets zoet / halfzoet / zoet
ALTER TABLE notes ADD COLUMN acidity_level TEXT;      -- laag / gemiddeld / hoog
ALTER TABLE notes ADD COLUMN palate_aromas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE notes ADD COLUMN alcohol_level TEXT;      -- laag / gemiddeld / hoog / versterkt
ALTER TABLE notes ADD COLUMN tannin_level TEXT;       -- geen / laag / gemiddeld / hoog
ALTER TABLE notes ADD COLUMN mouthfeel TEXT;          -- strak / stroef / rond / filmend
ALTER TABLE notes ADD COLUMN body_level TEXT;         -- dun / gemiddeld / vol
ALTER TABLE notes ADD COLUMN flavor_intensity TEXT;   -- laag / gemiddeld / hoog
ALTER TABLE notes ADD COLUMN finish_level TEXT;       -- kort / gemiddeld / lang
ALTER TABLE notes ADD COLUMN palate_note TEXT;        -- toelichting smaak

ALTER TABLE notes ADD COLUMN quality TEXT;            -- slecht / voldoende / goed / uitstekend
ALTER TABLE notes ADD COLUMN conclusion_note TEXT;    -- toelichting oordeel

-- Bestaande notities overzetten naar de nieuwe indeling (oude kolommen blijven bewaard).
UPDATE notes SET
  color_note = NULLIF(TRIM(appearance), ''),
  nose_aromas = COALESCE(aromas, '[]'),
  nose_note = NULLIF(TRIM(nose), ''),
  palate_note = NULLIF(TRIM(
    COALESCE(palate, '') ||
    CASE WHEN finish IS NOT NULL AND TRIM(finish) <> ''
      THEN CASE WHEN palate IS NOT NULL AND TRIM(palate) <> '' THEN char(10) ELSE '' END || 'Afdronk: ' || finish
      ELSE '' END
  ), ''),
  sweetness_level = CASE sweetness WHEN 1 THEN 'droog' WHEN 2 THEN 'iets zoet' WHEN 3 THEN 'halfzoet' WHEN 4 THEN 'zoet' WHEN 5 THEN 'zoet' END,
  acidity_level = CASE WHEN acidity IN (1, 2) THEN 'laag' WHEN acidity = 3 THEN 'gemiddeld' WHEN acidity IN (4, 5) THEN 'hoog' END,
  tannin_level = CASE WHEN tannin IN (1, 2) THEN 'laag' WHEN tannin = 3 THEN 'gemiddeld' WHEN tannin IN (4, 5) THEN 'hoog' END,
  body_level = CASE WHEN body IN (1, 2) THEN 'dun' WHEN body = 3 THEN 'gemiddeld' WHEN body IN (4, 5) THEN 'vol' END,
  finish_level = CASE WHEN finish_length IN (1, 2) THEN 'kort' WHEN finish_length = 3 THEN 'gemiddeld' WHEN finish_length IN (4, 5) THEN 'lang' END;
