// Relay for three read-only Solana RPC methods, for the Worker only (shared secret, constant-time compare).
const crypto = require("node:crypto");
const { checkRpcRequest } = require("./_rpc.js");

function same(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = async (req, res) => {
  if (req.method !== "POST" || !same(req.headers["x-exit-proxy-secret"], process.env.PROXY_SECRET)) {
    res.statusCode = 404;
    return res.end();
  }
  const chunks = [];
  for await (const c of req) { chunks.push(c); if (Buffer.concat(chunks).length > 16384) break; }
  const check = checkRpcRequest(Buffer.concat(chunks).toString("utf8"));
  if (!check.ok) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "bad_request" }));
  }
  try {
    const r = await fetch("https://api.mainnet-beta.solana.com", { method: "POST", headers: { "content-type": "application/json" }, body: check.body });
    res.statusCode = r.status;
    res.setHeader("content-type", "application/json");
    res.setHeader("cache-control", "no-store");
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: "upstream" }));
  }
};
