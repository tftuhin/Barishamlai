'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'

type Row = { id: string; name: string; email: string | null; status: string; unread: number; lastMessageAt: string; messages: { body: string; fromStaff: boolean }[] }
type Thread = { id: string; name: string; email: string | null; status: string; messages: { id: string; fromStaff: boolean; body: string; createdAt: string }[] }

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function ChatInbox() {
  const [rows, setRows] = useState<Row[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [thread, setThread] = useState<Thread | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  const loadList = useCallback(async () => { const r = await fetch('/api/developer/chat', { cache: 'no-store' }); if (r.ok) setRows(await r.json()) }, [])
  const loadThread = useCallback(async (id: string) => { const r = await fetch(`/api/developer/chat/${id}`, { cache: 'no-store' }); if (r.ok) setThread(await r.json()) }, [])

  useEffect(() => { loadList(); const t = setInterval(() => { if (!document.hidden) loadList() }, 10000); return () => clearInterval(t) }, [loadList])
  useEffect(() => {
    if (!sel) { setThread(null); return }
    loadThread(sel)
    const t = setInterval(() => { if (!document.hidden) loadThread(sel) }, 6000)
    return () => clearInterval(t)
  }, [sel, loadThread])
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [thread?.messages.length])

  async function reply(e: React.FormEvent) {
    e.preventDefault()
    if (!sel || !text.trim() || busy) return
    setBusy(true); setErr('')
    const r = await fetch(`/api/developer/chat/${sel}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text }) })
    if (r.ok) { setText(''); await Promise.all([loadThread(sel), loadList()]) } else setErr((await r.json().catch(() => ({}))).error || 'Could not send')
    setBusy(false)
  }
  async function setStatus(status: 'OPEN' | 'CLOSED') {
    if (!sel) return
    await fetch(`/api/developer/chat/${sel}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
    await Promise.all([loadThread(sel), loadList()])
  }

  const card: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14 }
  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '2rem 1.25rem', color: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
        <Link href="/developer" style={{ color: '#a5b4fc', textDecoration: 'none', fontSize: 13 }}>← Developer console</Link>
        <h1 style={{ margin: 0, fontSize: '1.6rem' }}>Website chat</h1>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 340px) 1fr', gap: 16, alignItems: 'start' }}>
        <div style={{ ...card, maxHeight: '70vh', overflowY: 'auto' }}>
          {rows.length === 0 && <p style={{ padding: 16, color: 'rgba(255,255,255,0.5)', margin: 0 }}>No conversations yet.</p>}
          {rows.map((r) => (
            <button key={r.id} onClick={() => setSel(r.id)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '12px 14px', border: 0, borderBottom: '1px solid rgba(255,255,255,0.06)', background: sel === r.id ? 'rgba(99,102,241,0.18)' : 'transparent', color: '#fff', cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ opacity: r.status === 'CLOSED' ? 0.5 : 1 }}>{r.name}</strong>
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>{when(r.lastMessageAt)}</span>
              </div>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', marginTop: 3, display: 'flex', gap: 8, justifyContent: 'space-between' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.messages[0]?.fromStaff ? 'You: ' : ''}{r.messages[0]?.body}</span>
                {r.unread > 0 && <span style={{ background: '#F59E0B', color: '#111', borderRadius: 999, fontSize: 11, fontWeight: 700, padding: '1px 7px' }}>{r.unread}</span>}
              </div>
            </button>
          ))}
        </div>
        <div style={{ ...card, display: 'flex', flexDirection: 'column', height: '70vh' }}>
          {!thread ? <p style={{ padding: 16, color: 'rgba(255,255,255,0.5)', margin: 0 }}>Pick a conversation.</p> : (
            <>
              <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <strong>{thread.name}</strong>
                  <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.55)' }}>{thread.email ? <a href={`mailto:${thread.email}`} style={{ color: '#a5b4fc' }}>{thread.email}</a> : 'No email left, they only see replies on this device'}</div>
                </div>
                <button onClick={() => setStatus(thread.status === 'OPEN' ? 'CLOSED' : 'OPEN')} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#fff', cursor: 'pointer' }}>
                  {thread.status === 'OPEN' ? 'Close' : 'Reopen'}
                </button>
              </div>
              <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {thread.messages.map((m) => (
                  <div key={m.id} style={{ alignSelf: m.fromStaff ? 'flex-end' : 'flex-start', maxWidth: '75%', background: m.fromStaff ? '#1D9E75' : 'rgba(255,255,255,0.1)', padding: '8px 12px', borderRadius: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {m.body}
                    <div style={{ fontSize: 10.5, opacity: 0.6, marginTop: 3 }}>{when(m.createdAt)}</div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <form onSubmit={reply} style={{ padding: 12, borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} placeholder="Write a reply…"
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}
                  style={{ flex: 1, padding: '9px 11px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(0,0,0,0.25)', color: '#fff', font: 'inherit', resize: 'none' }} />
                <button disabled={busy || !text.trim()} style={{ padding: '10px 18px', borderRadius: 10, border: 0, background: busy || !text.trim() ? '#475569' : '#1D9E75', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>Send</button>
              </form>
              {err && <div style={{ color: '#fca5a5', fontSize: 13, padding: '0 12px 10px' }}>{err}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
