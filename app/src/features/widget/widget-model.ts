export type WidgetLevel = 'ok' | 'note' | 'warn' | 'bad' | 'unknown'
export type WidgetItem = { mint: string; name: string; level: WidgetLevel; headline: string; liqChangePct: number | null; windowMin: number | null }

type Hex = `#${string}`
export const LEVEL_COLOR: Record<WidgetLevel, Hex> = { ok: '#16A34A', note: '#2563EB', warn: '#D97706', bad: '#DC2626', unknown: '#6B7280' }

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** The deep link a tapped row opens: that token's verdict. Null for anything that is not a plain Solana address. */
export function deepLink(mint: string): string | null {
  return MINT.test(mint) ? 'exitwindow:///?mint=' + mint : null
}

/** Second line of a row: the liquidity change when the watcher has history for this pool. */
export function detailText(i: WidgetItem): string {
  if (i.liqChangePct === null || i.windowMin === null) return 'Liquidity: no history yet'
  if (Math.abs(i.liqChangePct) < 3) return 'Liquidity steady'
  const sign = i.liqChangePct > 0 ? '+' : ''
  return 'Liquidity ' + sign + i.liqChangePct + '% in ' + i.windowMin + ' min'
}

/** The verdict in the card's own words. Anything unknown reads as "not enough data", never as fine. */
export function verdictWord(level: string): string {
  if (level === 'bad') return 'High risk'
  if (level === 'warn') return 'Be careful'
  if (level === 'ok' || level === 'note') return 'No red flags'
  return 'Not enough data'
}

/** A liquidity drop of 30% or more is the only thing the widget paints red in its detail text. */
export function isDrop(i: WidgetItem): boolean {
  return i.liqChangePct !== null && i.liqChangePct <= -30
}

export function levelColor(level: string): Hex {
  return (LEVEL_COLOR as Record<string, Hex>)[level] ?? LEVEL_COLOR.unknown
}

export const emptyText = () => 'Share a token to Exit Window to watch it'

/** True when there is nothing to list: signed out, not fetched yet, or no watches. */
export function isEmpty(items: WidgetItem[] | null, signedIn: boolean): boolean {
  return !signedIn || items === null || items.length === 0
}

/** Footer: when the list was fetched. */
export function footerText(items: WidgetItem[] | null, at: string | null): string {
  const d = at ? new Date(at) : null
  if (!d || Number.isNaN(d.getTime())) return 'Tap a token to open it'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return 'As of ' + hh + ':' + mm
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

/** A stable key for the watch list: it changes when a token is added or removed, so the widget redraws at once. */
export function watchKey(data: { watches?: { mint: string }[] } | undefined | null): string {
  return (data?.watches ?? []).map((w) => w.mint).join(',')
}
