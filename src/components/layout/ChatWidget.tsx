'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLang } from '@/components/layout/LanguageContext'
import { BotTrap, RecaptchaNotice, useBotFields } from '@/components/ui/BotTrap'
import { recaptchaToken } from '@/lib/recaptcha'

/** Digits only, country code included. Optional: when set, the panel also offers WhatsApp. */
const WA = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '').replace(/\D/g, '')
const KEY = 'bs_chat'
type Msg = { id: string; fromStaff: boolean; body: string; createdAt: string }
type Saved = { id: string; secret: string }

const T = {
  open: { en: 'Chat with us', bn: 'আমাদের সাথে চ্যাট করুন' },
  title: { en: 'Chat with Bari Shamlai', bn: 'বাড়ি সামলাই-এর সাথে চ্যাট' },
  hello: { en: 'Hi! Ask us anything about Bari Shamlai. We usually reply within a few hours.', bn: 'হ্যালো! বাড়ি সামলাই সম্পর্কে যা জানতে চান লিখুন। সাধারণত কয়েক ঘণ্টার মধ্যে উত্তর দিই।' },
  name: { en: 'Your name', bn: 'আপনার নাম' },
  email: { en: 'Email (so we can reply if you leave)', bn: 'ইমেইল (চলে গেলে উত্তর পাঠাতে)' },
  msg: { en: 'Type your message…', bn: 'আপনার বার্তা লিখুন…' },
  send: { en: 'Send', bn: 'পাঠান' },
  start: { en: 'Start chat', bn: 'চ্যাট শুরু করুন' },
  close: { en: 'Close', bn: 'বন্ধ' },
  wa: { en: 'Prefer WhatsApp? Chat there', bn: 'WhatsApp পছন্দ? সেখানে চ্যাট করুন' },
  err: { en: 'Could not send. Try again.', bn: 'পাঠানো যায়নি। আবার চেষ্টা করুন।' },
  newMsg: { en: 'New reply', bn: 'নতুন উত্তর' },
}

/** Floating chat on the marketing site. Talks to /api/chat; the team answers from the developer inbox. */
export function ChatWidget() {
  const { lang } = useLang()
  const tr = (k: keyof typeof T) => T[k][lang === 'bn' ? 'bn' : 'en']
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [seen, setSeen] = useState(0)
  const [trap, setTrap] = useState('')
  const bot = useBotFields()
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s?.id && s?.secret) setSaved(s) } catch {} }, [])

  const load = useCallback(async (s: Saved) => {
    const r = await fetch(`/api/chat/${s.id}`, { headers: { 'x-chat-secret': s.secret }, cache: 'no-store' })
    if (r.status === 404) { localStorage.removeItem(KEY); setSaved(null); setMsgs([]); return }
    if (!r.ok) return
    const d = await r.json(); setMsgs(d.messages)
  }, [])

  // Poll quickly while the panel is open, slowly (for the unread dot) while it is closed.
  useEffect(() => {
    if (!saved) return
    load(saved)
    const t = setInterval(() => { if (!document.hidden) load(saved) }, open ? 5000 : 30000)
    return () => clearInterval(t)
  }, [saved, open, load])

  const staffCount = msgs.filter((m) => m.fromStaff).length
  useEffect(() => { if (open) setSeen(staffCount) }, [open, staffCount])
  useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'end' }) }, [open, msgs.length])
  const unread = !open && saved && staffCount > seen

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim(); if (!body || busy) return
    setBusy(true); setError('')
    try {
      if (saved) {
        const r = await fetch(`/api/chat/${saved.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-chat-secret': saved.secret }, body: JSON.stringify({ message: body }) })
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'x')
        setText(''); await load(saved)
      } else {
        if (!name.trim()) { setError(lang === 'bn' ? 'আপনার নাম লিখুন' : 'Please enter your name'); setBusy(false); return }
        const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, message: body, hp: trap, t: bot.elapsed(), captcha: await recaptchaToken('chat') }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || 'x')
        const s = { id: d.id, secret: d.secret }
        localStorage.setItem(KEY, JSON.stringify(s)); setSaved(s); setText('')
      }
    } catch (err) { setError(err instanceof Error && err.message !== 'x' ? err.message : tr('err')) }
    setBusy(false)
  }

  return (
    <>
      {open && (
        <div className="chat-panel" role="dialog" aria-label={tr('title')}>
          <div className="chat-head">
            <strong>{tr('title')}</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label={tr('close')}>×</button>
          </div>
          <div className="chat-body">
            <div className="chat-msg staff">{tr('hello')}</div>
            {msgs.map((m) => <div key={m.id} className={`chat-msg ${m.fromStaff ? 'staff' : 'me'}`}>{m.body}</div>)}
            <div ref={endRef} />
          </div>
          <form className="chat-form" onSubmit={submit}>
            <BotTrap onChange={setTrap} />
            {!saved && (
              <>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('name')} maxLength={80} required />
                <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr('email')} type="email" maxLength={200} />
              </>
            )}
            <div className="chat-row">
              <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={tr('msg')} rows={2} maxLength={2000} required
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} />
              <button type="submit" disabled={busy || !text.trim()}>{saved ? tr('send') : tr('start')}</button>
            </div>
            {error && <div className="chat-err">{error}</div>}
            {!saved && <RecaptchaNotice style={{ margin: 0 }} />}
            {WA.length >= 8 && <a className="chat-wa" href={`https://wa.me/${WA}`} target="_blank" rel="noopener noreferrer">{tr('wa')} →</a>}
          </form>
        </div>
      )}
      <button type="button" className="chat-fab" onClick={() => setOpen((v) => !v)} aria-label={tr('open')} aria-expanded={open}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /></svg>
        <span className="chat-fab-label">{unread ? tr('newMsg') : tr('open')}</span>
        {unread && <i className="chat-dot" />}
      </button>
    </>
  )
}
