import test from 'node:test'
import assert from 'node:assert/strict'
import { formatPrice, formatChange, seriesChange } from './format.ts'

test('prices never use scientific notation', () => {
  for (const p of [5.54e-10, 1e-12, 3.48e-6, 0.00012, 0.5, 12.345, 1234567.891]) assert.doesNotMatch(formatPrice(p), /e[+-]?\d/i, String(p))
})

test('tiny prices are zero-compressed and ordinary ones are plain', () => {
  assert.equal(formatPrice(5.54e-10), '$0.0\u2089554')
  assert.equal(formatPrice(1.2e-15), '$0.0\u2081\u2084120')
  assert.equal(formatPrice(0.00000348), '$0.0\u2085348')
  assert.equal(formatPrice(0.0000348), '$0.0000348')
  assert.equal(formatPrice(0.0123), '$0.0123')
  assert.equal(formatPrice(0.1973), '$0.1973')
  assert.equal(formatPrice(1234.567), '$1,234.57')
  assert.equal(formatPrice(0), '$0')
  assert.equal(formatPrice(NaN), '$0')
})

test('change formatting and the sparkline own change', () => {
  assert.equal(formatChange(8.44), '+8.4%')
  assert.equal(formatChange(-100), '-100.0%')
  assert.equal(seriesChange([2, 1, 1.5]), -25)
  assert.equal(seriesChange([1]), null)
  assert.equal(seriesChange([0, 1]), null)
})

test('the 1 h change: unknown or zero is never green, a real move keeps its colour', async () => {
  const { changeTone, changeText } = await import('./format.ts')
  assert.equal(changeTone(null), 'none')
  assert.equal(changeText(null), null)
  assert.equal(changeTone(0), 'flat')
  assert.equal(changeTone(0.04), 'flat')
  assert.equal(changeTone(-0.04), 'flat')
  assert.equal(changeTone(1.3), 'up')
  assert.equal(changeTone(-23.7), 'down')
  assert.equal(changeText(0), '0.0%')
  assert.equal(changeText(12.34), '+12.3%')
})
