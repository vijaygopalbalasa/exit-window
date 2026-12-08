import test from 'node:test'
import assert from 'node:assert/strict'
import { extractMint, isValidMint } from './parse-token.ts'

const MINT = '8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump'
const SOL = 'So11111111111111111111111111111111111111112'

test('a bare address is accepted', () => {
  assert.equal(extractMint(MINT), MINT)
  assert.equal(extractMint('  ' + MINT + '\n'), MINT)
})

test('shared links from common sites give the mint', () => {
  assert.equal(extractMint('https://pump.fun/coin/' + MINT), MINT)
  assert.equal(extractMint('https://solscan.io/token/' + MINT + '?cluster=mainnet'), MINT)
  assert.equal(extractMint('https://birdeye.so/token/' + MINT + '?chain=solana'), MINT)
  assert.equal(extractMint('https://gmgn.ai/sol/token/' + MINT), MINT)
  assert.equal(extractMint('https://jup.ag/swap/SOL-' + MINT), MINT)
})

test('a tweet that mentions a token pulls the address out of the text', () => {
  assert.equal(extractMint('just aped $FOO, CA: ' + MINT + ' lfg 🚀 https://t.co/abc123'), MINT)
})

test('the wrapped SOL mint in a swap link is skipped in favour of the other token', () => {
  assert.equal(extractMint('https://jup.ag/swap/' + SOL + '-' + MINT), MINT)
  assert.equal(extractMint('https://jup.ag/swap/' + MINT + '-' + SOL), MINT)
})

test('text with no valid address returns null', () => {
  assert.equal(extractMint('hello world'), null)
  assert.equal(extractMint(''), null)
  assert.equal(extractMint(null), null)
  assert.equal(extractMint('0x742d35Cc6634C0532925a3b844Bc454e4438f44e'), null)
  assert.equal(extractMint('1'.repeat(44)), null)
})

test('isValidMint checks length after decoding', () => {
  assert.equal(isValidMint(MINT), true)
  assert.equal(isValidMint('abc'), false)
  assert.equal(isValidMint(MINT.slice(0, -1) + '0'), false)
})
