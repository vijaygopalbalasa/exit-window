const SUB = ['\u2080', '\u2081', '\u2082', '\u2083', '\u2084', '\u2085', '\u2086', '\u2087', '\u2088', '\u2089']

/** A price in dollars. Tiny prices are zero-compressed (0.0\u2089554), never scientific notation. */
export function formatPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return '$0'
  if (p >= 1) return '$' + p.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (p >= 0.01) return '$' + p.toFixed(4)
  const [mant, exp] = p.toExponential(2).split('e')
  const digits = mant.replace('.', '')
  const zeros = -Number(exp) - 1
  if (zeros <= 4) return '$0.' + '0'.repeat(zeros) + digits
  return '$0.0' + String(zeros).split('').map((d) => SUB[Number(d)]).join('') + digits
}

/** Percent change with a sign, one decimal. */
export function formatChange(c: number): string {
  return (c >= 0 ? '+' : '') + c.toFixed(1) + '%'
}

/** Change from the first to the last point of a series, or null when it cannot be computed. */
export function seriesChange(points: number[]): number | null {
  if (points.length < 2 || !(points[0] > 0)) return null
  return (points[points.length - 1] / points[0] - 1) * 100
}
