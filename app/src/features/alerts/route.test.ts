import test from 'node:test'
import assert from 'node:assert/strict'
import { routeForNotification, alertBanner } from './route.ts'

test('an alert with a mint opens that token and carries the alert reason', () => {
  const r = routeForNotification({ mint: 'M1', kind: 'liquidity_drop' }, { title: 'Liquidity is leaving', body: 'Pool liquidity is down 40% in the last 5 minutes.' })
  assert.deepEqual(r, { pathname: '/', params: { mint: 'M1', alert: 'Liquidity is leaving. Pool liquidity is down 40% in the last 5 minutes.' } })
})

test('a notification with no mint (a group summary or an old alert) opens the Watching tab', () => {
  assert.deepEqual(routeForNotification({}, { title: 'x', body: 'y' }), { pathname: '/watching' })
  assert.deepEqual(routeForNotification(undefined, undefined), { pathname: '/watching' })
  assert.deepEqual(routeForNotification({ mint: 42 }, {}), { pathname: '/watching' })
})

test('banner text is trimmed, shortened and never empty-looking', () => {
  assert.equal(alertBanner({ title: ' A ', body: ' b ' }), 'A. b')
  assert.equal(alertBanner({ title: 'A', body: '' }), 'A')
  assert.equal(alertBanner({ title: '', body: 'b' }), 'b')
  assert.equal(alertBanner({}), null)
  assert.ok((alertBanner({ title: 'T', body: 'x'.repeat(500) }) as string).length <= 160)
})
