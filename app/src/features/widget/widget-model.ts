export type WidgetLevel = 'ok' | 'note' | 'warn' | 'bad' | 'unknown'
export type WidgetItem = { mint: string; name: string; level: WidgetLevel; headline: string; liqChangePct: number | null; windowMin: number | null }

type Hex = `#${string}`
export const LEVEL_COLOR: Record<WidgetLevel, Hex> = { ok: '#16A34A', note: '#2563EB', warn: '#D97706', bad: '#DC2626', unknown: '#6B7280' }

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** The deep link a tapped row opens: that token's verdict. Null for anything that is not a plain Solana address. */
export function deepLink(mint: string): string | null {
  return MINT.test(mint) ? 'exitwindow:///?mint=' + mint : null
}

/** What a row says on the right: the liquidity change when the watcher has one, otherwise the verdict headline. */
export function detailText(i: WidgetItem): string {
  if (i.liqChangePct === null || i.windowMin === null) return i.headline
  if (Math.abs(i.liqChangePct) < 3) return 'Liquidity steady'
  const sign = i.liqChangePct > 0 ? '+' : ''
  return 'Liquidity ' + sign + i.liqChangePct + '% in ' + i.windowMin + ' min'
}

/** A liquidity drop of 30% or more is the only thing the widget paints red in its detail text. */
export function isDrop(i: WidgetItem): boolean {
  return i.liqChangePct !== null && i.liqChangePct <= -30
}

export function levelColor(level: string): Hex {
  return (LEVEL_COLOR as Record<string, Hex>)[level] ?? LEVEL_COLOR.unknown
}

/** Footer text: when the list was fetched, or a hint when there is nothing to show. */
export function footerText(items: WidgetItem[] | null, signedIn: boolean, at: string | null): string {
  if (!signedIn) return 'Open Exit Window and turn on alerts'
  if (items === null) return 'Open Exit Window to refresh'
  if (items.length === 0) return 'Nothing watched yet. Check a token and tap Watch.'
  const d = at ? new Date(at) : null
  if (!d || Number.isNaN(d.getTime())) return 'Updated when you open the app or an alert arrives'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return 'As of ' + hh + ':' + mm + ' (updates on app open and alerts)'
}

/** Validates what the Worker returned, so a bad response never renders as a green row. */
export function parseWidgetResponse(body: unknown): { items: WidgetItem[]; at: string | null } | null {
  if (!body || typeof body !== 'object') return null
  const b = body as { items?: unknown; at?: unknown }
  if (!Array.isArray(b.items)) return null
  const levels = ['ok', 'note', 'warn', 'bad', 'unknown']
  const items: WidgetItem[] = []
  for (const x of b.items) {
    if (items.length >= 3) break
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    if (typeof r.mint !== 'string' || typeof r.name !== 'string') continue
    items.push({
      mint: r.mint,
      name: r.name.slice(0, 24),
      level: levels.includes(r.level as string) ? (r.level as WidgetLevel) : 'unknown',
      headline: typeof r.headline === 'string' ? r.headline.slice(0, 40) : '',
      liqChangePct: typeof r.liqChangePct === 'number' && Number.isFinite(r.liqChangePct) ? r.liqChangePct : null,
      windowMin: typeof r.windowMin === 'number' && Number.isFinite(r.windowMin) ? r.windowMin : null,
    })
  }
  return { items, at: typeof b.at === 'string' ? b.at : null }
}
