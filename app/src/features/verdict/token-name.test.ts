import test from 'node:test'
import assert from 'node:assert/strict'
import { displayName, shortMint } from './token-name.ts'

const M = 'Hn8xXfkZEhqeKxkeLK5BjisUWiXFANhKHzWYs7aRpump'

test('a normal symbol is shown as it is', () => {
  assert.equal(displayName({ symbol: 'JUP', name: 'Jupiter', mint: M }), 'JUP')
})

test('a single glyph or a symbol with no letters or digits shows Name (SYM), else the short mint', () => {
  assert.equal(displayName({ symbol: '(R)', name: 'Retail', mint: M }), 'Retail ((R))')
  assert.equal(displayName({ symbol: 'R', name: 'Retail', mint: M }), 'Retail (R)')
  assert.equal(displayName({ symbol: '(R)', name: null, mint: M }), shortMint(M))
  assert.equal(displayName({ symbol: null, name: null, mint: M }), shortMint(M))
  assert.equal(shortMint(M), 'Hn8x...pump')
})
