// One place that decides how a token is named in the app, widget and push text, so a symbol like "(R)" never stands alone.

export const shortMint = (m) => (m && m.length > 12 ? m.slice(0, 4) + "..." + m.slice(-4) : m || "this token");

const alnum = (s) => (s.match(/[\p{L}\p{N}]/gu) || []).length;
const glyphs = (s) => Array.from(s).length;
const usable = (s) => typeof s === "string" && s.trim() !== "" && alnum(s) >= 2 && glyphs(s.trim()) >= 2;

/** "JUP" for a normal symbol; "Name (SYM)" when the symbol is one glyph or has no letters or digits; else the short mint. */
export function displayName({ symbol, name, mint }) {
  const sym = typeof symbol === "string" ? symbol.trim() : "";
  const nm = typeof name === "string" ? name.trim() : "";
  if (usable(sym)) return sym;
  if (usable(nm)) return sym ? nm + " (" + sym + ")" : nm;
  return shortMint(mint);
}
