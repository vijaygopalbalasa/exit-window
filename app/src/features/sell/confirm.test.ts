import test from 'node:test'
import assert from 'node:assert/strict'
import { waitForConfirmation } from './confirm.ts'

const noSleep = async () => {}

test('returns confirmed once the signature is confirmed or finalized without an error', async () => {
  const answers = [null, { confirmationStatus: 'processed', err: null }, { confirmationStatus: 'confirmed', err: null }]
  let i = 0
  const r = await waitForConfirmation({ getStatus: async () => answers[Math.min(i++, answers.length - 1)], sleep: noSleep, maxPolls: 10 })
  assert.equal(r, 'confirmed')
  assert.equal(i, 3)
  assert.equal(await waitForConfirmation({ getStatus: async () => ({ confirmationStatus: 'finalized', err: null }), sleep: noSleep, maxPolls: 2 }), 'confirmed')
})

test('a transaction that landed with an error is reported as failed, not sent', async () => {
  await assert.rejects(
    waitForConfirmation({ getStatus: async () => ({ confirmationStatus: 'confirmed', err: { InstructionError: [0, 'Custom'] } }), sleep: noSleep, maxPolls: 3 }),
    /did not go through/,
  )
})

test('never seeing the signature is a timeout the user is told about, not a success', async () => {
  const r = await waitForConfirmation({ getStatus: async () => null, sleep: noSleep, maxPolls: 4 })
  assert.equal(r, 'unconfirmed')
})

test('a flaky status call does not end the wait early', async () => {
  let n = 0
  const r = await waitForConfirmation({
    getStatus: async () => {
      if (n++ < 2) throw new Error('rpc blip')
      return { confirmationStatus: 'confirmed', err: null }
    },
    sleep: noSleep,
    maxPolls: 6,
  })
  assert.equal(r, 'confirmed')
})
