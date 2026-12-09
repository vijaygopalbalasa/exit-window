export type AlertContent = { title?: string | null; body?: string | null }
export type AlertRoute = { pathname: '/'; params: { mint: string; alert?: string } } | { pathname: '/watching' }

/** One short line for the banner on the verdict card, from what the notification itself said. */
export function alertBanner(content: AlertContent | undefined): string | null {
  const title = (content?.title ?? '').trim()
  const body = (content?.body ?? '').trim()
  const text = title && body ? title + '. ' + body : title || body
  if (!text) return null
  return text.length > 160 ? text.slice(0, 157) + '...' : text
}

/**
 * Where a tapped notification goes. An alert carries its token, so it opens that verdict with the reason as a banner.
 * Anything without a token (an Android group summary, an old alert) opens the Watching tab.
 */
export function routeForNotification(data: Record<string, unknown> | undefined, content: AlertContent | undefined): AlertRoute {
  const mint = data && typeof data.mint === 'string' && data.mint ? data.mint : null
  if (!mint) return { pathname: '/watching' }
  const alert = alertBanner(content)
  return { pathname: '/', params: alert ? { mint, alert } : { mint } }
}
