// Program-derived address for pump.fun's pool authority, the account that creates PumpSwap pools when a pump.fun token graduates.
import { b58decode, b58encode } from "./siws.js";

const P = (1n << 255n) - 19n;
const D = (P - 121665n * modpow(121666n, P - 2n, P) % P) % P; // -121665 / 121666

function modpow(b, e, m) {
  let r = 1n; b %= m;
  while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; }
  return r;
}

/** True when the 32 bytes decode to a point on the ed25519 curve (a wallet-style key). */
export function isOnCurve(bytes) {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? bytes[i] & 0x7f : bytes[i]);
  y %= P;
  const y2 = (y * y) % P;
  const u = (y2 - 1n + P) % P;
  const v = (D * y2 + 1n) % P;
  const x2 = (u * modpow(v, P - 2n, P)) % P;
  if (x2 === 0n) return true;
  return modpow(x2, (P - 1n) / 2n, P) === 1n;
}

export const PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

async function sha256(parts) {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const buf = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  return new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
}

/** The address pump.fun's graduation uses as creator of the PumpSwap pool for this token mint. */
export async function poolAuthority(mint) {
  const enc = new TextEncoder();
  const program = b58decode(PUMP_PROGRAM);
  for (let bump = 255; bump >= 0; bump--) {
    const h = await sha256([enc.encode("pool-authority"), b58decode(mint), Uint8Array.of(bump), program, enc.encode("ProgramDerivedAddress")]);
    if (!isOnCurve(h)) return b58encode(h);
  }
  return null;
}
