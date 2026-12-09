// Mirrors the worker's label rules: a symbol like "(R)" or "R" never stands alone as a token name.

export const shortMint = (m: string | null | undefined): string => (m && m.length > 12 ? m.slice(0, 4) + '...' + m.slice(-4) : m || 'this token')

const alnum = (s: string) => (s.match(/[\p{L}\p{N}]/gu) || []).length
const usable = (s: string) => s.trim() !== '' && alnum(s) >= 2 && Array.from(s.trim()).length >= 2

export function displayName({ symbol, name, mint }: { symbol?: string | null; name?: string | null; mint?: string | null }): string {
  const sym = (symbol ?? '').trim()
  const nm = (name ?? '').trim()
  if (usable(sym)) return sym
  if (usable(nm)) return sym ? nm + ' (' + sym + ')' : nm
  return shortMint(mint)
}
