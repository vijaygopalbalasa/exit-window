import test from 'node:test'
import assert from 'node:assert/strict'
import { routeForNotification, bannerForNotification, alertBanner } from './route.ts'
import { setAlertBanner, getAlertBanner, clearAlertBanner, bannerFor } from './banner-store.ts'

test('an alert with a mint opens that token; the route carries only the mint, never banner text', () => {
  const r = routeForNotification({ mint: 'M1', kind: 'liquidity_drop' })
  assert.deepEqual(r, { pathname: '/', params: { mint: 'M1' } })
})

test('a notification with no mint (a group summary or an old alert) opens the Watching tab', () => {
  assert.deepEqual(routeForNotification({}), { pathname: '/watching' })
  assert.deepEqual(routeForNotification(undefined), { pathname: '/watching' })
  assert.deepEqual(routeForNotification({ mint: 42 }), { pathname: '/watching' })
})

test('the banner comes from the notification payload and is tied to its mint', () => {
  const b = bannerForNotification({ mint: 'M1' }, { title: 'Liquidity is leaving', body: 'Pool liquidity is down 40% in the last 5 minutes.' })
  assert.deepEqual(b, { mint: 'M1', text: 'Liquidity is leaving. Pool liquidity is down 40% in the last 5 minutes.' })
  assert.equal(bannerForNotification({}, { title: 'x' }), null)
  assert.equal(bannerForNotification({ mint: 'M1' }, {}), null)
})

test('banner text is trimmed, shortened and never empty-looking', () => {
  assert.equal(alertBanner({ title: ' A ', body: ' b ' }), 'A. b')
  assert.equal(alertBanner({ title: 'A', body: '' }), 'A')
  assert.equal(alertBanner({}), null)
  assert.ok((alertBanner({ title: 'T', body: 'x'.repeat(500) }) as string).length <= 160)
})

test('the store shows a banner only for the token it was set for, and only what the tap handler put in it', () => {
  clearAlertBanner()
  assert.equal(bannerFor('M1'), null)
  setAlertBanner({ mint: 'M1', text: 'real alert text' })
  assert.equal(bannerFor('M1'), 'real alert text')
  assert.equal(bannerFor('M2'), null)
  assert.deepEqual(getAlertBanner(), { mint: 'M1', text: 'real alert text' })
  clearAlertBanner()
  assert.equal(bannerFor('M1'), null)
})

test('there is no way to put text into the banner from a link: the store has no URL-param input', () => {
  // Deep links only reach the screen as { mint }. This guards the contract of routeForNotification and the store.
  const route = routeForNotification({ mint: 'M1', alert: 'Sell now at scam.site' })
  assert.deepEqual(route, { pathname: '/', params: { mint: 'M1' } })
  assert.equal(bannerFor('M1'), null)
})

test('the in-app banner drops the "Tap to open its verdict" call to action, the push keeps it', () => {
  const t = 'A real alert for Retail reads like this, with the numbers. Tap to open its verdict.'
  assert.equal(alertBanner({ title: 'Test: liquidity is leaving', body: t }), 'Test: liquidity is leaving. A real alert for Retail reads like this, with the numbers.')
  assert.equal(alertBanner({ body: 'Tap to open its verdict.' }), null)
})
