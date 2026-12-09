import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { notifySignup } from '../src/lib/signupAlert'

const real = globalThis.fetch
let calls: { url: string; body: any }[] = []
const stub = (status = 200) => { globalThis.fetch = (async (url: any, init: any) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return new Response(JSON.stringify({ message: 'x' }), { status }) }) as typeof fetch }

describe('signup alert email', () => {
  beforeEach(() => { calls = []; process.env.RESEND_API_KEY = 'test'; delete process.env.BREVO_API_KEY })
  afterEach(() => { globalThis.fetch = real; delete process.env.SIGNUP_NOTIFY_EMAIL; delete process.env.RESEND_API_KEY })

  test('emails every address in SIGNUP_NOTIFY_EMAIL with the new user’s details', async () => {
    stub(); process.env.SIGNUP_NOTIFY_EMAIL = 'me@example.com, second@example.com'
    await notifySignup({ kind: 'new_building', name: 'Rahim', email: 'rahim@x.com', phone: '017', role: 'ADMIN', buildingName: 'Sunrise Tower' })
    assert.deepEqual(calls.map((c) => c.body.to[0]), ['me@example.com', 'second@example.com'])
    assert.match(calls[0].body.subject, /New signup: Rahim/)
    for (const s of ['rahim@x.com', '017', 'Sunrise Tower']) assert.ok(calls[0].body.html.includes(s), s)
  })

  test('does nothing when no address is set', async () => {
    stub(); await notifySignup({ kind: 'invitation', name: 'A', email: 'a@x.com', role: 'TENANT' })
    assert.equal(calls.length, 0)
  })

  test('a mail failure never stops the signup, and names are escaped', async () => {
    stub(500); process.env.SIGNUP_NOTIFY_EMAIL = 'me@example.com'
    await assert.doesNotReject(notifySignup({ kind: 'no_building', name: '<script>x</script>', email: 'a@x.com', role: 'TENANT' }))
    assert.ok(!calls[0].body.html.includes('<script>x'), 'html is escaped')
  })
})
