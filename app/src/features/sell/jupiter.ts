import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from '@solana/kit'

// Jupiter's free swap API. Exit Window only asks for a quote and an unsigned transaction. The user's wallet
// reads, signs and sends it; nothing here can move funds on its own.
const BASE = 'https://lite-api.jup.ag/swap/v1'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const SLIPPAGE_BPS = 100

export type Quote = Record<string, unknown> & { inputMint: string; outputMint: string; inAmount: string; outAmount: string }
export type ParsedQuote = { raw: Quote; outSol: number; priceImpactPct: number }

export function quoteUrl({ inputMint, amount }: { inputMint: string; amount: bigint }): string {
  const q = new URLSearchParams({
    inputMint,
    outputMint: SOL_MINT,
    amount: amount.toString(),
    slippageBps: String(SLIPPAGE_BPS),
    restrictIntermediateTokens: 'true',
  })
  return BASE + '/quote?' + q.toString()
}

/** Accept a quote only if it is for exactly the token and amount we asked about, paid out in SOL. */
export function parseQuote(json: unknown, want: { inputMint: string; amount: bigint }): ParsedQuote {
  const q = json as Quote | null
  if (!q || typeof q !== 'object' || q.inputMint !== want.inputMint || q.outputMint !== SOL_MINT || q.inAmount !== want.amount.toString() || typeof q.outAmount !== 'string') {
    throw new Error('Jupiter has no route to sell this token right now.')
  }
  const out = Number(q.outAmount)
  if (!Number.isFinite(out) || out <= 0) throw new Error('Jupiter returned an empty quote.')
  const impact = Number((q as { priceImpactPct?: unknown }).priceImpactPct)
  return { raw: q, outSol: out / 1e9, priceImpactPct: Number.isFinite(impact) ? Math.round(impact * 10000) / 100 : 0 }
}

export function swapBody(quote: Quote, userPublicKey: string) {
  return { quoteResponse: quote, userPublicKey, wrapAndUnwrapSol: true }
}

/** The wallet will show its own prompt, but refuse early any transaction where the user is not the fee payer. */
export function assertSwapTxForUser(base64Tx: string, user: string): void {
  let payer: string
  try {
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(base64Tx))
    payer = getCompiledTransactionMessageDecoder().decode(tx.messageBytes).staticAccounts[0]
  } catch {
    throw new Error('Jupiter returned a transaction this app cannot read.')
  }
  if (payer !== user) throw new Error('Jupiter returned a transaction for a different wallet. Nothing was sent.')
}

export async function fetchQuote(inputMint: string, amount: bigint, fetchFn: typeof fetch = fetch): Promise<ParsedQuote> {
  const r = await fetchFn(quoteUrl({ inputMint, amount }))
  const json = await r.json().catch(() => null)
  return parseQuote(json, { inputMint, amount })
}

export async function fetchSwapTx(quote: Quote, user: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const r = await fetchFn(BASE + '/swap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(swapBody(quote, user)) })
  const json = (await r.json().catch(() => null)) as { swapTransaction?: unknown } | null
  if (!json || typeof json.swapTransaction !== 'string') throw new Error('Jupiter could not build the swap.')
  assertSwapTxForUser(json.swapTransaction, user)
  return json.swapTransaction
}
