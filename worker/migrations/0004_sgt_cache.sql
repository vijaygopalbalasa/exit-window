CREATE TABLE IF NOT EXISTS sgt_cache (
  address TEXT PRIMARY KEY,
  sgt INTEGER,            -- 1 holder, 0 not, NULL lookup failed
  checked_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO sgt_cache (address, sgt, checked_at) SELECT address, sgt, sgt_checked_at FROM devices WHERE sgt_checked_at > 0;
