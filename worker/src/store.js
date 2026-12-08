// D1-backed store. Same method names as the in-memory store used in tests.
export function d1Store(db, nowFn = Date.now) {
  return {
    async issueNonce(nonce, exp) {
      await db.batch([db.prepare("DELETE FROM nonces WHERE exp < ?").bind(nowFn() - 3_600_000), db.prepare("INSERT INTO nonces (nonce, exp) VALUES (?, ?)").bind(nonce, exp)]);
    },
    async consumeNonce(nonce, now) {
      const r = await db.prepare("UPDATE nonces SET used = 1 WHERE nonce = ? AND used = 0 AND exp >= ?").bind(nonce, now).run();
      return r.meta.changes === 1;
    },
    async upsertDevice(address, fcmToken, now) {
      await db.prepare("INSERT INTO devices (address, fcm_token, updated_at) VALUES (?, ?, ?) ON CONFLICT(address) DO UPDATE SET fcm_token = excluded.fcm_token, updated_at = excluded.updated_at").bind(address, fcmToken, now).run();
    },
    async getDevice(address) {
      const r = await db.prepare("SELECT address, fcm_token FROM devices WHERE address = ?").bind(address).first();
      return r ? { address: r.address, fcmToken: r.fcm_token } : null;
    },
    async getSgt(address) {
      const r = await db.prepare("SELECT sgt, checked_at FROM sgt_cache WHERE address = ?").bind(address).first();
      return r ? { sgt: r.sgt === null ? null : r.sgt === 1, checkedAt: r.checked_at } : null;
    },
    async setSgt(address, sgt, ts) {
      await db.prepare("INSERT INTO sgt_cache (address, sgt, checked_at) VALUES (?, ?, ?) ON CONFLICT(address) DO UPDATE SET sgt = excluded.sgt, checked_at = excluded.checked_at").bind(address, sgt === null ? null : sgt ? 1 : 0, ts).run();
    },
    async addWatch(address, mint, pool, label) {
      await db.prepare("INSERT INTO watches (address, mint, pool, label, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(address, mint) DO UPDATE SET pool = excluded.pool, label = excluded.label").bind(address, mint, pool, label, nowFn()).run();
    },
    async removeWatch(address, mint) {
      await db.prepare("DELETE FROM watches WHERE address = ? AND mint = ?").bind(address, mint).run();
    },
    async listWatches(address) {
      const r = await db.prepare("SELECT mint, pool, label FROM watches WHERE address = ? ORDER BY created_at DESC").bind(address).all();
      return r.results;
    },
    async countWatches(address) {
      const r = await db.prepare("SELECT COUNT(*) AS n FROM watches WHERE address = ?").bind(address).first();
      return r ? r.n : 0;
    },
    async watchedPools() {
      const r = await db.prepare("SELECT w.pool AS pool, w.mint AS mint, d.address AS address, d.fcm_token AS token, COALESCE(c.sgt, 0) AS sgt FROM watches w JOIN devices d ON d.address = w.address LEFT JOIN sgt_cache c ON c.address = w.address").all();
      const m = new Map();
      for (const row of r.results) {
        const key = row.pool;
        if (!m.has(key)) m.set(key, { pool: row.pool, mint: row.mint, devices: [] });
        m.get(key).devices.push({ address: row.address, fcmToken: row.token, sgt: !!row.sgt });
      }
      return [...m.values()];
    },
    async getState(pool) {
      const r = await db.prepare("SELECT json FROM pool_state WHERE pool = ?").bind(pool).first();
      return r ? JSON.parse(r.json) : null;
    },
    async putState(pool, state) {
      await db.prepare("INSERT INTO pool_state (pool, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(pool) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at").bind(pool, JSON.stringify(state), nowFn()).run();
    },
    async repoint(from, to) {
      await db.batch([db.prepare("UPDATE watches SET pool = ? WHERE pool = ?").bind(to, from), db.prepare("DELETE FROM pool_state WHERE pool = ?").bind(from)]);
    },
    async dropToken(token) {
      await db.prepare("DELETE FROM devices WHERE fcm_token = ?").bind(token).run();
    },
    async getHolders(mint) {
      const r = await db.prepare("SELECT json FROM holders WHERE mint = ?").bind(mint).first();
      return r ? JSON.parse(r.json) : null;
    },
    async putHolders(mint, list) {
      await db.prepare("INSERT INTO holders (mint, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(mint) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at").bind(mint, JSON.stringify(list), nowFn()).run();
    },
    async bumpUsage(bucket) {
      const r = await db.prepare("INSERT INTO usage (bucket, calls) VALUES (?, 1) ON CONFLICT(bucket) DO UPDATE SET calls = calls + 1 RETURNING calls").bind(bucket).first();
      return r ? r.calls : 0;
    },
    async logAlert(a) {
      await db.prepare("INSERT INTO alert_log (at, mint, pool, kind, body) VALUES (?, ?, ?, ?, ?)").bind(nowFn(), a.mint || null, a.pool || null, a.kind, a.body || null).run();
    },
  };
}
