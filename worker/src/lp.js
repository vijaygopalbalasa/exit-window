// Who created a PumpSwap pool, read from the pool account on Solana. Pools made by pump.fun's own graduation have
// the pump.fun pool-authority address as creator; any other creator is an ordinary wallet.
import { b58encode } from "./siws.js";
import { poolAuthority } from "./pda.js";

const PUMPSWAP = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
const WSOL = "So11111111111111111111111111111111111111112";
const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";

/** { creator, token } of a PumpSwap pool account, or null when it cannot be read. */
export async function readPumpswapPool({ pool, fetchFn = fetch, rpcUrl = DEFAULT_RPC }) {
  try {
    const r = await fetchFn(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [pool, { encoding: "base64", commitment: "confirmed" }] }) });
    if (!r.ok) { console.log(JSON.stringify({ rpc: "getAccountInfo", status: r.status })); return null; }
    const j = await r.json();
    const v = j && j.result && j.result.value;
    if (!v || v.owner !== PUMPSWAP) { console.log(JSON.stringify({ rpc: "getAccountInfo", unusable: !v ? "no account" : "owner", err: j && j.error && j.error.code })); return null; }
    const b = Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0));
    if (b.length < 107) return null;
    const creator = b58encode(b.subarray(11, 43));
    const base = b58encode(b.subarray(43, 75));
    const quote = b58encode(b.subarray(75, 107));
    return { creator, token: base === WSOL ? quote : base };
  } catch {
    return null;
  }
}

/** "migration", "wallet", or null when the account could not be read or does not describe this token. */
export async function readPumpswapCreator({ pool, mint, fetchFn = fetch, rpcUrl = DEFAULT_RPC }) {
  const p = await readPumpswapPool({ pool, fetchFn, rpcUrl });
  if (!p || p.token !== mint) return null;
  return p.creator === (await poolAuthority(mint)) ? "migration" : "wallet";
}
