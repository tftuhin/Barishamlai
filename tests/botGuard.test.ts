import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { looksAutomated, passesRecaptcha, humanCheck } from '../src/lib/botGuard'

const real = globalThis.fetch
const google = (body: object) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch }

describe('bot guard', () => {
  afterEach(() => { globalThis.fetch = real; delete process.env.RECAPTCHA_SECRET_KEY })

  test('trap field and too-fast submissions are bots', () => {
    assert.equal(looksAutomated({ hp: 'http://spam' }), true)
    assert.equal(looksAutomated({ hp: '', t: 300 }), true)
    assert.equal(looksAutomated({ hp: '', t: 9000 }), false)
    assert.equal(looksAutomated({}), false)
  })

  test('without a secret key the captcha step passes (forms keep working)', async () => {
    assert.equal(await passesRecaptcha(''), true)
  })

  test('with a key: needs a token, the right action and a good score', async () => {
    process.env.RECAPTCHA_SECRET_KEY = 's'
    assert.equal(await passesRecaptcha('', 'signup'), false)
    google({ success: true, score: 0.9, action: 'signup' }); assert.equal(await passesRecaptcha('tok', 'signup'), true)
    google({ success: true, score: 0.9, action: 'chat' }); assert.equal(await passesRecaptcha('tok', 'signup'), false)
    google({ success: true, score: 0.2, action: 'signup' }); assert.equal(await passesRecaptcha('tok', 'signup'), false)
    google({ success: false }); assert.equal(await passesRecaptcha('tok', 'signup'), false)
    globalThis.fetch = (async () => { throw new Error('offline') }) as typeof fetch
    assert.equal(await passesRecaptcha('tok', 'signup'), true, 'Google down must not lock people out')
  })

  test('humanCheck: trap is silent, failed captcha is not', async () => {
    assert.deepEqual(await humanCheck({ hp: 'x' }, 'chat'), { ok: false, silent: true })
    process.env.RECAPTCHA_SECRET_KEY = 's'
    assert.deepEqual(await humanCheck({ hp: '', t: 9000, captcha: '' }, 'chat'), { ok: false, silent: false })
  })
})
