-- One row for each post a copy of Dross marked. `sender` is a hash, so this table can't be used to change anyone's marks.
CREATE TABLE marks (
  sender TEXT NOT NULL,
  post TEXT NOT NULL,
  slop INTEGER NOT NULL CHECK (slop IN (0, 1)),
  text TEXT NOT NULL,
  reply INTEGER NOT NULL CHECK (reply IN (0, 1)),
  -- What the model made of it, and in which version of Dross.
  score REAL,
  version TEXT NOT NULL,
  day TEXT NOT NULL DEFAULT (date('now')),
  PRIMARY KEY (sender, post)
) STRICT, WITHOUT ROWID;
