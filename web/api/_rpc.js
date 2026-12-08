// Validation for the RPC relay: the Worker's own egress is refused by Solana's public RPC, so it asks this function.
const METHODS = new Set(["getAccountInfo", "getTokenAccountsByOwner", "getMultipleAccounts"]);
const MAX_BYTES = 8192;

function checkRpcRequest(text) {
  if (typeof text !== "string" || text.length === 0 || text.length > MAX_BYTES) return { ok: false };
  let j;
  try { j = JSON.parse(text); } catch { return { ok: false }; }
  if (!j || Array.isArray(j) || typeof j !== "object" || !METHODS.has(j.method) || !Array.isArray(j.params)) return { ok: false };
  return { ok: true, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: j.method, params: j.params }) };
}

module.exports = { checkRpcRequest };
