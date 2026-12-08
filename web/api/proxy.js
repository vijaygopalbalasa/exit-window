// Public entry point for the app: forwards /v1/* to the Worker. The Worker is the only place a CoinGecko key exists.
// It trusts x-client-ip only when this function proves itself with the shared secret.
const ALLOWED_METHODS = new Set(["GET", "POST", "DELETE"]);

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

module.exports = async (req, res) => {
  if (!ALLOWED_METHODS.has(req.method)) {
    res.statusCode = 405;
    return res.end();
  }
  const p = String(req.query.p || "");
  if (!/^[A-Za-z0-9_\-./%]{0,200}$/.test(p) || p.includes("..")) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "bad_path" }));
  }
  const headers = {
    "x-exit-proxy-secret": process.env.PROXY_SECRET || "",
    "x-client-ip": String(req.headers["x-vercel-forwarded-for"] || req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim(),
  };
  if (req.headers["content-type"]) headers["content-type"] = req.headers["content-type"];
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  const init = { method: req.method, headers };
  if (req.method === "POST") init.body = await readBody(req);
  try {
    const r = await fetch(process.env.WORKER_URL + "/v1/" + p, init);
    res.statusCode = r.status;
    res.setHeader("content-type", r.headers.get("content-type") || "application/json");
    res.setHeader("cache-control", "no-store");
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: "upstream" }));
  }
};
