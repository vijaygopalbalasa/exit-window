function rawMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error) return String(error.message)
  if (typeof error === 'string') return error
  return ''
}

/** Plain words for the wallet errors people actually hit; never a raw Java or library message. */
export function formatError(error: unknown) {
  const raw = rawMessage(error).trim()
  const m = raw.toLowerCase()
  if (m.includes('timeout') || m.includes('timed out')) {
    return 'Your wallet did not answer in time. Try again and approve in the wallet within a minute.'
  }
  if (m.includes('declined') || m.includes('rejected') || m.includes('cancel') || m.includes('not authorized')) {
    return 'You declined in the wallet. Nothing was signed.'
  }
  if (m.includes('no installed wallet') || m.includes('found no installed') || m.includes('activitynotfound')) {
    return 'No wallet app answered. Open your wallet app once, then try again.'
  }
  if (!raw || /exception|java\.|kotlin\.|com\.solana|\bat [a-z]+\./i.test(raw)) {
    return 'Something went wrong with the wallet. Please try again.'
  }
  return raw
}
