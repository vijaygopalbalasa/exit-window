CREATE TABLE IF NOT EXISTS devices (
  address TEXT PRIMARY KEY,
  fcm_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_token ON devices (fcm_token);

CREATE TABLE IF NOT EXISTS nonces (
  nonce TEXT PRIMARY KEY,
  exp INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS watches (
  address TEXT NOT NULL,
  mint TEXT NOT NULL,
  pool TEXT NOT NULL,
  label TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (address, mint)
);
CREATE INDEX IF NOT EXISTS watches_pool ON watches (pool);

CREATE TABLE IF NOT EXISTS pool_state (
  pool TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS holders (
  mint TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  mint TEXT,
  pool TEXT,
  kind TEXT NOT NULL,
  body TEXT
);
