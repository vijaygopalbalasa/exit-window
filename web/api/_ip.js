// The client IP comes only from x-real-ip, which Vercel sets itself. Everything else a caller can send is dropped.
const net = require("node:net");

function clientIpFrom(headers) {
  const v = String(headers["x-real-ip"] || "").trim();
  return net.isIP(v) ? v : "";
}

function forwardHeaders(incoming, secret) {
  const out = { "x-exit-proxy-secret": secret };
  const ip = clientIpFrom(incoming);
  if (ip) out["x-client-ip"] = ip;
  if (incoming["content-type"]) out["content-type"] = incoming["content-type"];
  if (incoming.authorization) out.authorization = incoming.authorization;
  return out;
}

module.exports = { clientIpFrom, forwardHeaders };
