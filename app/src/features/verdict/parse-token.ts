const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'

function b58Length(s: string): number {
  const bytes: number[] = [0]
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch)
    if (v < 0) return -1
    let carry = v
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58
      bytes[i] = carry & 0xff
      carry >>= 8
    }
    while (carry > 0) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }
  let zeros = 0
  while (zeros < s.length && s[zeros] === '1') zeros++
  const significant = bytes.length === 1 && bytes[0] === 0 ? 0 : bytes.length
  return zeros + significant
}

export function isValidMint(s: string): boolean {
  return s.length >= 32 && s.length <= 44 && b58Length(s) === 32
}

/** Pulls the first plausible Solana token address out of shared text or a link. Wrapped SOL is skipped. */
export function extractMint(text: string | null | undefined): string | null {
  if (!text) return null
  const candidates = text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []
  for (const c of candidates) {
    if (c !== WRAPPED_SOL && isValidMint(c)) return c
  }
  return null
}
