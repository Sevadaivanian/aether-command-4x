CREATE TABLE IF NOT EXISTS corps (
  user_id TEXT PRIMARY KEY,
  corp_name TEXT NOT NULL DEFAULT 'Aether Corp',
  influence INTEGER NOT NULL DEFAULT 10,
  turn INTEGER NOT NULL DEFAULT 1,
  hexes_owned INTEGER NOT NULL DEFAULT 1,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS market_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  titanium_price REAL NOT NULL DEFAULT 2.2,
  crystal_price REAL NOT NULL DEFAULT 7.5,
  titanium_pool INTEGER NOT NULL DEFAULT 1000,
  crystal_pool INTEGER NOT NULL DEFAULT 350,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO market_state (id, titanium_price, crystal_price, titanium_pool, crystal_pool, updated_at)
VALUES (1, 2.2, 7.5, 1000, 350, 0);

CREATE INDEX IF NOT EXISTS idx_corps_influence ON corps(influence DESC);
