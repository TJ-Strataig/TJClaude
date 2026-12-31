-- De laatste afgeronde overdracht van proefnotities per koppeling.
ALTER TABLE cellar_links ADD COLUMN sync_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cellar_links ADD COLUMN sync_failed INTEGER NOT NULL DEFAULT 0;
