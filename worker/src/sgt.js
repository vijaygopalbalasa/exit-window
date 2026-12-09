// Seeker Genesis Token check, done on the server so perks cannot be claimed by a modified app.
// The mint layout follows Solana Mobile's published @solana-mobile/skr-genesis-token logic (Apache-2.0): a Token-2022
// mint whose MetadataPointer and TokenGroupMember extensions both point at the SGT group.
import { b58decode, b58encode } from "./siws.js";

export const SGT_GROUP = "GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te";
export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const MAX_MINTS = 2000;
const DEFAULT_RPC = "https://api.mainnet-beta.solana.com";

export function decodeSgtMint(data) {
  if (!(data instanceof Uint8Array) || data.length < 166 || data[165] !== 1) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let group, pointer, member;
  let off = 166;
  while (off + 4 <= data.length) {
    const type = dv.getUint16(off, true);
    const len = dv.getUint16(off + 2, true);
    const start = off + 4;
    const end = start + len;
    if (type === 0 || end > data.length) break;
    if (type === 18 && len === 64) pointer = b58encode(data.subarray(start + 32, start + 64));
    else if (type === 23 && len === 72) {
      group = b58encode(data.subarray(start + 32, start + 64));
      member = dv.getBigUint64(start + 64, true);
    }
    off = end;
  }
  if (group !== SGT_GROUP || pointer !== SGT_GROUP || member === undefined) return null;
  return { memberNumber: member };
}

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function call(fetchFn, rpcUrl, method, params) {
  const r = await fetchFn(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!r.ok) throw new Error("rpc " + method);
  const j = await r.json();
  if (!j || j.error || !j.result) throw new Error("rpc " + method);
  return j.result;
}

/** true / false, or null when the chain could not be read (callers must treat null as unknown, not as no). */
export async function hasSgt({ address, fetchFn = fetch, rpcUrl = DEFAULT_RPC }) {
  try {
    const accts = await call(fetchFn, rpcUrl, "getTokenAccountsByOwner", [address, { programId: TOKEN_2022 }, { encoding: "jsonParsed", commitment: "confirmed" }]);
    // Candidates are Token-2022 accounts holding exactly one unit of a zero-decimal token (the shape of an SGT),
    // filtered BEFORE any cap so fungible dust never counts. All candidates are read in batches of 100, up to MAX_MINTS.
    // Why this is safe to leave as is: the perk only adds watches. Pushing a wallet past the cap means holding more than
    // MAX_MINTS NFT-shaped Token-2022 mints, and each one costs rent, so filling the cap on purpose is expensive and only
    // ever costs the holder this perk, never anyone else.
    // Beyond MAX_MINTS without a hit the answer is null (unknown). The caller expires a cached yes after 24 hours
    // regardless, so null can never keep a perk longer than a day.
    const all = [...new Set(accts.value.filter((a) => { const t = a.account.data.parsed.info.tokenAmount; return t.amount === "1" && t.decimals === 0; }).map((a) => a.account.data.parsed.info.mint))];
    const mints = all.slice(0, MAX_MINTS);
    for (let i = 0; i < mints.length; i += 100) {
      const batch = mints.slice(i, i + 100);
      const res = await call(fetchFn, rpcUrl, "getMultipleAccounts", [batch, { encoding: "base64", commitment: "confirmed" }]);
      for (const acc of res.value) {
        if (acc && acc.owner === TOKEN_2022 && decodeSgtMint(unb64(acc.data[0]))) return true;
      }
    }
    return all.length > MAX_MINTS ? null : false;
  } catch {
    return null;
  }
}
