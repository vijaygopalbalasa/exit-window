export type SignatureStatus = { confirmationStatus?: string | null; err?: unknown } | null

/**
 * Polls until the network has the transaction at confirmed or finalized. A transaction that landed with an error
 * throws. Never seeing it before the polls run out is reported as 'unconfirmed' (the sale may still land), never as success.
 */
export async function waitForConfirmation({
  getStatus,
  sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  maxPolls = 30,
  intervalMs = 2000,
}: {
  getStatus: () => Promise<SignatureStatus>
  sleep?: (ms: number) => Promise<void>
  maxPolls?: number
  intervalMs?: number
}): Promise<'confirmed' | 'unconfirmed'> {
  for (let i = 0; i < maxPolls; i++) {
    try {
      const s = await getStatus()
      if (s && s.err) throw new Error('The sale did not go through on the network. Nothing was sold.')
      if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return 'confirmed'
    } catch (e) {
      if (e instanceof Error && e.message.includes('did not go through')) throw e
    }
    await sleep(intervalMs)
  }
  return 'unconfirmed'
}
