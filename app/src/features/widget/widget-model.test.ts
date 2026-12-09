import test from 'node:test'
import assert from 'node:assert/strict'
import { watchKey, deepLink, detailText, emptyText, footerText, isDrop, isEmpty, levelColor, parseWidgetResponse, verdictWord } from './widget-model.ts'

const item = (o = {}) => ({ mint: 'M', name: 'T', level: 'bad' as const, headline: 'High risk', liqChangePct: -40, windowMin: 10, ...o })

test('a row shows the liquidity change as its second line, a plain fallback when there is no history', () => {
  assert.equal(detailText(item()), 'Liquidity -40% in 10 min')
  assert.equal(detailText(item({ liqChangePct: 12 })), 'Liquidity +12% in 10 min')
  assert.equal(detailText(item({ liqChangePct: null, windowMin: null })), 'Liquidity: no history yet')
  assert.equal(detailText(item({ liqChangePct: 0 })), 'Liquidity steady')
  assert.equal(detailText(item({ liqChangePct: -2 })), 'Liquidity steady')
  assert.equal(detailText(item({ liqChangePct: 3 })), 'Liquidity +3% in 10 min')
})

test('the verdict word matches the card, and unknown levels never read as fine', () => {
  assert.equal(verdictWord('bad'), 'High risk')
  assert.equal(verdictWord('warn'), 'Be careful')
  assert.equal(verdictWord('ok'), 'No red flags')
  assert.equal(verdictWord('note'), 'No red flags')
  assert.equal(verdictWord('unknown'), 'Not enough data')
  assert.equal(verdictWord('purple'), 'Not enough data')
})

test('only a real liquidity drop is red text; growth and steady are neutral', () => {
  assert.equal(isDrop(item({ liqChangePct: -40 })), true)
  assert.equal(isDrop(item({ liqChangePct: -29 })), false)
  assert.equal(isDrop(item({ liqChangePct: 61 })), false)
  assert.equal(isDrop(item({ liqChangePct: null })), false)
})

test('the deep link carries only a plain Solana address, nothing else', () => {
  const mint = '8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump'
  assert.equal(deepLink(mint), 'exitwindow:///?mint=' + mint)
  assert.equal(deepLink('x&alert=boom'), null)
  assert.equal(deepLink(mint + '/../evil'), null)
  assert.equal(deepLink(''), null)
})

test('unknown or missing levels are grey, never green', () => {
  assert.equal(levelColor('ok'), '#16A34A')
  assert.equal(levelColor('bad'), '#DC2626')
  assert.equal(levelColor('weird'), '#6B7280')
  assert.equal(levelColor(''), '#6B7280')
})

test('footer is just the time; the empty state is one line that opens the app', () => {
  assert.match(footerText([item()], '2026-12-09T10:05:00Z'), /^As of \d\d:\d\d$/)
  assert.equal(footerText([item()], 'garbage'), 'Tap a token to open it')
  assert.equal(emptyText(), 'Share a token to Exit Window to watch it')
  assert.equal(isEmpty(null, false), true)
  assert.equal(isEmpty(null, true), true)
  assert.equal(isEmpty([], true), true)
  assert.equal(isEmpty([item()], true), false)
})

test('the Worker response is validated: bad shapes give null, bad levels become unknown, at most 3 rows, names are capped', () => {
  assert.equal(parseWidgetResponse(null), null)
  assert.equal(parseWidgetResponse({ items: 'x' }), null)
  const r = parseWidgetResponse({ items: [{ mint: 'A', name: 'n'.repeat(80), level: 'purple', headline: 'h', liqChangePct: 'NaN', windowMin: 5 }, { nope: 1 }, { mint: 'B', name: 'b' }, { mint: 'C', name: 'c' }, { mint: 'D', name: 'd' }], at: '2026-12-09T10:00:00Z' })!
  assert.equal(r.items.length, 3)
  assert.equal(r.items[0].level, 'unknown')
  assert.equal(r.items[0].name.length, 24)
  assert.equal(r.items[0].liqChangePct, null)
  assert.equal(r.at, '2026-12-09T10:00:00Z')
})

test('watchKey changes when a token is added or removed, not when the same list is fetched again', () => {
  const a = { watches: [{ mint: 'A' }, { mint: 'B' }] }
  assert.equal(watchKey(a), watchKey({ watches: [{ mint: 'A' }, { mint: 'B' }] }))
  assert.notEqual(watchKey(a), watchKey({ watches: [{ mint: 'C' }, { mint: 'A' }, { mint: 'B' }] }))
  assert.notEqual(watchKey(a), watchKey({ watches: [{ mint: 'A' }] }))
  assert.equal(watchKey(undefined), '')
  assert.equal(watchKey({ watches: [] }), '')
})
