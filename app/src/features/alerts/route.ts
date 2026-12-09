export type AlertContent = { title?: string | null; body?: string | null }
export type AlertRoute = { pathname: '/'; params: { mint: string } } | { pathname: '/watching' }

/** One short line for the banner on the verdict card, from what the notification itself said. */
export function alertBanner(content: AlertContent | undefined): string | null {
  const title = (content?.title ?? '').trim()
  const body = (content?.body ?? '').trim()
  // The banner sits on the card the tap already opened, so the push's "Tap to open ..." call to action is dropped.
  const cleanBody = body.replace(/\s*Tap to open (its|the) verdict\.?\s*$/i, '').trim()
  const text = title && cleanBody ? title + '. ' + cleanBody : title || cleanBody
  if (!text) return null
  return text.length > 160 ? text.slice(0, 157) + '...' : text
}

function mintOf(data: Record<string, unknown> | undefined): string | null {
  return data && typeof data.mint === 'string' && data.mint ? data.mint : null
}

/**
 * Where a tapped notification goes. An alert carries its token, so it opens that verdict. Only the mint travels in the
 * route: no text from a link is ever shown. Anything without a token (an Android group summary, an old alert) opens the Watching tab.
 */
export function routeForNotification(data: Record<string, unknown> | undefined): AlertRoute {
  const mint = mintOf(data)
  return mint ? { pathname: '/', params: { mint } } : { pathname: '/watching' }
}

/** The banner for a tapped notification, taken from the notification payload (our own push), tied to its token. */
export function bannerForNotification(data: Record<string, unknown> | undefined, content: AlertContent | undefined): { mint: string; text: string } | null {
  const mint = mintOf(data)
  const text = alertBanner(content)
  return mint && text ? { mint, text } : null
}
