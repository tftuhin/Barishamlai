import { afterEach, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../src/lib/prisma'
import { cleanBody, cleanEmail, startThread, threadFor, visitorSays, staffSays } from '../src/lib/chat'

const real = globalThis.fetch
let mails: any[] = []
const made: string[] = []

describe('website chat', () => {
  beforeEach(() => { mails = []; process.env.RESEND_API_KEY = 't'; process.env.CHAT_NOTIFY_EMAIL = 'team@x.com'
    globalThis.fetch = (async (_u: any, init: any) => { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 200 }) }) as typeof fetch })
  afterEach(async () => { globalThis.fetch = real; delete process.env.RESEND_API_KEY; delete process.env.CHAT_NOTIFY_EMAIL
    await prisma.chatThread.deleteMany({ where: { id: { in: made.splice(0) } } }) })

  test('input cleaning', () => {
    assert.equal(cleanBody('  hi\r\nthere  '), 'hi\nthere')
    assert.equal(cleanBody('x'.repeat(5000)).length, 2000)
    assert.equal(cleanEmail('A@B.com'), 'a@b.com'); assert.equal(cleanEmail('nope'), null)
  })

  test('only the secret holder can open a thread; team is emailed once per burst; replies email the away visitor', async () => {
    const { id, secret } = await startThread({ name: 'Rina', email: 'rina@x.com', body: 'Hello <b>there</b>' })
    made.push(id)
    assert.ok(await threadFor(id, secret)); assert.equal(await threadFor(id, 'wrong'), null); assert.equal(await threadFor(id, ''), null)
    const stored = await prisma.chatThread.findUnique({ where: { id } })
    assert.notEqual(stored!.secretHash, secret)
    assert.equal(mails.length, 1); assert.deepEqual(mails[0].to, ['team@x.com'])
    assert.ok(!mails[0].html.includes('<b>there</b>'), 'message html is escaped')

    const t = (await threadFor(id, secret))!
    await visitorSays(t, 'second'); assert.equal(mails.length, 1, 'throttled')
    assert.equal((await prisma.chatThread.findUnique({ where: { id } }))!.unread, 2)

    await staffSays(id, 'Thanks Rina')
    assert.equal(mails.length, 2); assert.deepEqual(mails[1].to, ['rina@x.com'])
    await prisma.chatThread.update({ where: { id }, data: { visitorSeenAt: new Date() } })
    await staffSays(id, 'and one more'); assert.equal(mails.length, 2, 'no email while the visitor is looking')
    assert.equal(await prisma.chatMessage.count({ where: { threadId: id } }), 4)
  })
})
