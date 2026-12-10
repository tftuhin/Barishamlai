import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { looksAutomated, humanCheck } from '../src/lib/botGuard'

describe('bot guard', () => {
  test('trap field and too-fast submissions are bots', () => {
    assert.equal(looksAutomated({ hp: 'http://spam' }), true)
    assert.equal(looksAutomated({ hp: '', t: 300 }), true)
    assert.equal(looksAutomated({ hp: '', t: 9000 }), false)
    assert.equal(looksAutomated({}), false)
  })
  test('humanCheck: bots get a silent refusal, people pass', async () => {
    assert.deepEqual(await humanCheck({ hp: 'x' }), { ok: false, silent: true })
    assert.deepEqual(await humanCheck({ hp: '', t: 9000 }), { ok: true, silent: false })
  })
})
