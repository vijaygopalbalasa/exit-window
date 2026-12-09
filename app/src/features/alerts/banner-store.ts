// The reason a card was opened from a push. Set only by the notification tap handler, never from a link.
import { useSyncExternalStore } from 'react'

export type AlertBanner = { mint: string; text: string }

let current: AlertBanner | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function setAlertBanner(b: AlertBanner) {
  current = b
  emit()
}
export function clearAlertBanner() {
  current = null
  emit()
}
export function getAlertBanner(): AlertBanner | null {
  return current
}
/** The banner text, only when it belongs to this token. */
export function bannerFor(mint: string | null): string | null {
  return mint && current && current.mint === mint ? current.text : null
}
export function useAlertBanner(mint: string | null): string | null {
  const subscribe = (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }
  return useSyncExternalStore(subscribe, () => bannerFor(mint), () => null)
}
