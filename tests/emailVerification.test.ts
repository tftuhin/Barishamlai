import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/lib/prisma'
import { sendVerification, verifyEmailToken } from '../src/lib/emailVerification'

const real = globalThis.fetch
let sent: any[] = []
const email = `verify-${Date.now()}@test.local`

describe('email activation', () => {
  beforeEach(() => { sent = []; process.env.RESEND_API_KEY = 'test'; process.env.NEXTAUTH_URL = 'https://app.example.com'
    globalThis.fetch = (async (_u: any, init: any) => { sent.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }) }) as typeof fetch })
  afterEach(async () => { globalThis.fetch = real; delete process.env.RESEND_API_KEY; await prisma.user.deleteMany({ where: { email } }) })

  test('link activates the account once; stored token is hashed; reuse and expiry are refused', async () => {
    const u = await prisma.user.create({ data: { name: 'T', email, password: 'x' } })
    assert.equal(u.emailVerifiedAt, null)
    assert.ok(await sendVerification(u))
    const raw = /verify-email\?token=([0-9a-f]+)/.exec(sent[0].html)![1]
    const stored = await prisma.user.findUnique({ where: { id: u.id } })
    assert.notEqual(stored!.emailVerifyToken, raw)
    assert.equal(await verifyEmailToken('nope'), null)
    assert.deepEqual(await verifyEmailToken(raw), { email })
    assert.ok((await prisma.user.findUnique({ where: { id: u.id } }))!.emailVerifiedAt)
    assert.equal(await verifyEmailToken(raw), null)

    await sendVerification(u)
    const raw2 = /token=([0-9a-f]+)/.exec(sent[1].html)![1]
    await prisma.user.update({ where: { id: u.id }, data: { emailVerifyExpiry: new Date(Date.now() - 1000) } })
    assert.equal(await verifyEmailToken(raw2), null)
  })
})
