-- Eén teller voor alle momentopnamen, ook na opnieuw koppelen.
CREATE TABLE cellar_sync_counter (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL
);
INSERT INTO cellar_sync_counter (id, revision) VALUES (1, 0);
