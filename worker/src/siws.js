// Sign-In With Solana verification. No dependencies: base58 and Ed25519 via WebCrypto.
// What this proves: the holder of the address key signed this exact text, for our domain, with a nonce we issued, recently.

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const MAP = new Map([...ALPHABET].map((c, i) => [c, i]));

export function b58decode(s) {
  const bytes = [0];
  for (const ch of s) {
    const v = MAP.get(ch);
    if (v === undefined) throw new Error("bad base58");
    let carry = v;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let zeros = 0;
  while (zeros < s.length && s[zeros] === "1") zeros++;
  const out = new Uint8Array(zeros + bytes.length - (bytes.length === 1 && bytes[0] === 0 ? 1 : 0));
  const body = bytes.slice().reverse();
  if (!(body.length === 1 && body[0] === 0)) out.set(body, zeros);
  return out;
}

export function b58encode(buf) {
  const digits = [0];
  for (const b of buf) {
    let carry = b;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let zeros = 0;
  while (zeros < buf.length && buf[zeros] === 0) zeros++;
  let out = "1".repeat(zeros);
  const body = digits.slice().reverse();
  if (!(body.length === 1 && body[0] === 0 && zeros > 0)) out += body.map((d) => ALPHABET[d]).join("");
  return out;
}

export function parseSiwsMessage(text) {
  const lines = String(text).split("\n");
  const m = /^(.+) wants you to sign in with your Solana account:$/.exec(lines[0] || "");
  if (!m) return null;
  const out = { domain: m[1], address: (lines[1] || "").trim(), resources: [] };
  const keys = { "URI": "uri", "Version": "version", "Chain ID": "chainId", "Nonce": "nonce", "Issued At": "issuedAt", "Expiration Time": "expirationTime", "Not Before": "notBefore", "Request ID": "requestId" };
  let inRes = false;
  for (const line of lines.slice(2)) {
    if (inRes) {
      if (line.startsWith("- ")) out.resources.push(line.slice(2));
      continue;
    }
    if (line === "Resources:") { inRes = true; continue; }
    const i = line.indexOf(": ");
    if (i > 0 && keys[line.slice(0, i)]) out[keys[line.slice(0, i)]] = line.slice(i + 2);
  }
  return out;
}

const SKEW_MS = 30_000;

export async function verifySiws({ address, message, signature, expectedDomain, consumeNonce, now = Date.now() }) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(message);
    const p = parseSiwsMessage(text);
    if (!p) return { ok: false, reason: "bad_message" };
    if (p.domain !== expectedDomain) return { ok: false, reason: "bad_domain" };
    if (p.address !== address) return { ok: false, reason: "address_mismatch" };
    if (!p.expirationTime) return { ok: false, reason: "no_expiry" };
    if (!p.nonce) return { ok: false, reason: "bad_nonce" };
    const exp = Date.parse(p.expirationTime);
    if (!Number.isFinite(exp)) return { ok: false, reason: "no_expiry" };
    if (now > exp) return { ok: false, reason: "expired" };
    const nb = Date.parse(p.notBefore || p.issuedAt || "");
    if (Number.isFinite(nb) && now + SKEW_MS < nb) return { ok: false, reason: "not_yet_valid" };

    const raw = b58decode(address);
    if (raw.length !== 32 || signature.length !== 64) return { ok: false, reason: "bad_signature" };
    const key = await crypto.subtle.importKey("raw", raw, "Ed25519", false, ["verify"]);
    const good = await crypto.subtle.verify("Ed25519", key, signature, message);
    if (!good) return { ok: false, reason: "bad_signature" };

    if (!(await consumeNonce(p.nonce))) return { ok: false, reason: "bad_nonce" };
    return { ok: true, address };
  } catch {
    return { ok: false, reason: "bad_input" };
  }
}
