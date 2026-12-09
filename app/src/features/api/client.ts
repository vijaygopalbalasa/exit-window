import { API_BASE } from '@/config'
import { loadSession } from '@/features/api/session'

export type VerdictLevel = 'ok' | 'note' | 'warn' | 'bad' | 'unknown'
export type VerdictLine = { id: string; level: VerdictLevel; text: string; source: string }
export type Verdict = {
  level: VerdictLevel
  headline: string
  lines: VerdictLine[]
  token: { mint: string | null; name: string | null; symbol: string | null; imageUrl: string | null }
  pool: string | null
  market: { priceUsd: number | null; change1h: number | null; spark: number[] | null } | null
}
export type Watch = { mint: string; pool: string; label: string | null }

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(friendly(status, code))
    this.status = status
    this.code = code
  }
}

function friendly(status: number, code: string): string {
  if (code === 'not_found' || code === 'no_pool') return 'CoinGecko has no data for this token yet.'
  if (code === 'bad_mint') return 'That is not a valid Solana token address.'
  if (code === 'rate_limited') return 'Too many checks in a minute. Try again shortly.'
  if (code === 'busy') return 'Exit Window is at its daily data limit. Try again tomorrow, or check a token you already looked at.'
  if (code === 'daily_limit') return 'You have used today\'s share of checks. Try again tomorrow.'
  if (code === 'none_live') return 'No pool with that warning is live right now. Try again in a few minutes, or use the other examples.'
  if (code === 'upstream') return 'CoinGecko did not answer. Try again in a moment.'
  if (code === 'watch_limit') return 'You are watching the maximum number of tokens.'
  if (code === 'siws_failed') return 'Wallet sign-in was rejected. Try again.'
  if (status === 401) return 'Sign in with your wallet first.'
  return 'Something went wrong (' + (code || status) + ').'
}

async function call<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (auth) {
    const s = loadSession()
    if (!s) throw new ApiError(401, 'unauthorized')
    headers.authorization = 'Bearer ' + s.session
  }
  // Android can briefly block a backgrounded app's network right after it returns from the wallet, so a failed
  // fetch is retried a few times before it is reported.
  let res: Response | null = null
  for (let attempt = 0; attempt < 4 && !res; attempt++) {
    try {
      res = await fetch(API_BASE + path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } })
    } catch {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
    }
  }
  if (!res) throw new ApiError(0, 'network')
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new ApiError(res.status, String(body.error ?? ''))
  return body as T
}

export const api = {
  me: () => call<{ sgt: boolean; maxWatches: number; fastChecks: boolean }>('/v1/me', {}, true),
  fresh: (kind?: 'withdraw') => call<{ mint: string; name: string | null; withdraw?: boolean }>('/v1/fresh' + (kind ? '/' + kind : '')),
  verdict: (mint: string) => call<Verdict>('/v1/verdict/' + encodeURIComponent(mint)),
  nonce: () => call<{ nonce: string; domain: string; expiresAt: string }>('/v1/nonce'),
  register: (b: { address: string; signedMessage: string; signature: string; fcmToken: string }) =>
    call<{ address: string; session: string }>('/v1/register', { method: 'POST', body: JSON.stringify(b) }),
  watches: () => call<{ watches: Watch[] }>('/v1/watches', {}, true),
  watch: (mint: string) => call<{ ok: true; mint: string; pool: string }>('/v1/watch', { method: 'POST', body: JSON.stringify({ mint }) }, true),
  unwatch: (mint: string) => call<{ ok: true }>('/v1/watch/' + encodeURIComponent(mint), { method: 'DELETE' }, true),
  deviceToken: (fcmToken: string) => call<{ ok: true }>('/v1/device-token', { method: 'POST', body: JSON.stringify({ fcmToken }) }, true),
  widget: () => call<unknown>('/v1/widget', {}, true),
  testAlert: () => call<{ sent: true }>('/v1/test-alert', { method: 'POST' }, true),
}
