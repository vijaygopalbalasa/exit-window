const test = require("node:test");
const assert = require("node:assert/strict");
const { checkRpcRequest } = require("../api/_rpc.js");

const ok = (o) => checkRpcRequest(JSON.stringify(o));

test("only the three read methods the Worker needs are relayed", () => {
  assert.equal(ok({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: ["x"] }).ok, true);
  assert.equal(ok({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: ["x"] }).ok, true);
  assert.equal(ok({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [["x"]] }).ok, true);
  for (const m of ["sendTransaction", "requestAirdrop", "getProgramAccounts", "simulateTransaction", "getBalance"]) assert.equal(ok({ jsonrpc: "2.0", id: 1, method: m, params: [] }).ok, false, m);
});

test("batches, junk and oversized bodies are refused", () => {
  assert.equal(ok([{ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [] }]).ok, false);
  assert.equal(checkRpcRequest("not json").ok, false);
  assert.equal(checkRpcRequest("").ok, false);
  assert.equal(checkRpcRequest(JSON.stringify({ method: "getAccountInfo", params: ["x".repeat(20000)] })).ok, false);
});

test("the forwarded body is rebuilt from known fields only", () => {
  const r = ok({ jsonrpc: "2.0", id: 7, method: "getAccountInfo", params: ["x"], extra: "drop me" });
  assert.deepEqual(JSON.parse(r.body), { jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: ["x"] });
});
