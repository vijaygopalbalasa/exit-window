import test from 'node:test'
import assert from 'node:assert/strict'
import {
  address,
  compileTransaction,
  createTransactionMessage,
  getBase64Decoder,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { assertSwapTxForUser, parseQuote, quoteUrl, SOL_MINT, swapBody } from './jupiter.ts'

const MINT = '8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump'
const USER = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const OTHER = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'

const quote = (o = {}) => ({ inputMint: MINT, outputMint: SOL_MINT, inAmount: '5000000', outAmount: '120000000', priceImpactPct: '0.0123', slippageBps: 100, routePlan: [{}], ...o })

test('the sell quote sells exactly the held amount for SOL with a tight slippage', () => {
  const u = new URL(quoteUrl({ inputMint: MINT, amount: 5000000n }))
  assert.equal(u.origin + u.pathname, 'https://lite-api.jup.ag/swap/v1/quote')
  assert.equal(u.searchParams.get('inputMint'), MINT)
  assert.equal(u.searchParams.get('outputMint'), SOL_MINT)
  assert.equal(u.searchParams.get('amount'), '5000000')
  assert.equal(u.searchParams.get('slippageBps'), '100')
})

test('a quote for a different token, output or amount is rejected', () => {
  assert.doesNotThrow(() => parseQuote(quote(), { inputMint: MINT, amount: 5000000n }))
  assert.throws(() => parseQuote(quote({ inputMint: OTHER }), { inputMint: MINT, amount: 5000000n }))
  assert.throws(() => parseQuote(quote({ outputMint: OTHER }), { inputMint: MINT, amount: 5000000n }))
  assert.throws(() => parseQuote(quote({ inAmount: '9999999' }), { inputMint: MINT, amount: 5000000n }))
  assert.throws(() => parseQuote({ error: 'no route' }, { inputMint: MINT, amount: 5000000n }))
})

test('the parsed quote reports what you get and the price impact in plain numbers', () => {
  const q = parseQuote(quote(), { inputMint: MINT, amount: 5000000n })
  assert.equal(q.outSol, 0.12)
  assert.equal(q.priceImpactPct, 1.23)
})

test('the swap request asks for the user wallet only and nothing else', () => {
  const b = swapBody(quote(), USER)
  assert.equal(b.userPublicKey, USER)
  assert.equal(b.wrapAndUnwrapSol, true)
  assert.deepEqual(Object.keys(b).sort(), ['quoteResponse', 'userPublicKey', 'wrapAndUnwrapSol'])
})

function txFor(feePayer: string): string {
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(feePayer), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: '4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4' as never, lastValidBlockHeight: 1n }, m),
  )
  return getBase64Decoder().decode(getTransactionEncoder().encode(compileTransaction(msg)))
}

test('a swap transaction is only accepted if the user pays the fee', () => {
  assert.doesNotThrow(() => assertSwapTxForUser(txFor(USER), USER))
  assert.throws(() => assertSwapTxForUser(txFor(OTHER), USER))
  assert.throws(() => assertSwapTxForUser('not a transaction', USER))
})
