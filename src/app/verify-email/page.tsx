'use client'
import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'

function Verify() {
  const token = useSearchParams().get('token') ?? ''
  const [state, setState] = useState<'working' | 'done' | 'bad'>(token ? 'working' : 'bad')
  const [msg, setMsg] = useState(token ? '' : 'This activation link is incomplete.')

  useEffect(() => {
    if (!token) return
    fetch('/api/auth/verify-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (r.ok) setState('done'); else { setMsg(d.error || 'Something went wrong.'); setState('bad') } })
      .catch(() => { setMsg('Could not reach the server. Try again.'); setState('bad') })
  }, [token])

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>{state === 'done' ? '✅' : state === 'bad' ? '⚠️' : '⏳'}</div>
      <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1A2E2A', marginBottom: '8px' }}>
        {state === 'done' ? 'Account activated' : state === 'bad' ? 'Link not valid' : 'Activating…'}
      </h1>
      <p style={{ color: '#64748B', fontSize: '14px', marginBottom: '1.5rem' }}>
        {state === 'done' ? 'Your email is confirmed. You can sign in now.' : state === 'bad' ? msg : 'One moment.'}
      </p>
      {state !== 'working' && (
        <Link href="/login" style={{ display: 'inline-block', padding: '12px 32px', borderRadius: '10px', background: '#1D9E75', color: '#fff', fontWeight: 700, fontSize: '15px', textDecoration: 'none' }}>
          {state === 'done' ? 'Sign in' : 'Back to login'}
        </Link>
      )}
    </div>
  )
}

export default function VerifyEmailPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F8FAFC', padding: '1rem' }}>
      <div style={{ background: '#fff', borderRadius: '20px', padding: '2.5rem', maxWidth: '420px', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.08)' }}>
        <Suspense fallback={<div style={{ textAlign: 'center', color: '#94A3B8' }}>Loading…</div>}><Verify /></Suspense>
      </div>
    </div>
  )
}
