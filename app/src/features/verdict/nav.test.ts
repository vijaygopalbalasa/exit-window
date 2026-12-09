import test from 'node:test'
import assert from 'node:assert/strict'
import { onCheckTop, requestCheckTop } from './nav.ts'

test('the Check tab and the Back button reach the screen through one small signal', () => {
  let n = 0
  const off = onCheckTop(() => n++)
  requestCheckTop()
  requestCheckTop()
  assert.equal(n, 2)
  off()
  requestCheckTop()
  assert.equal(n, 2)
})
