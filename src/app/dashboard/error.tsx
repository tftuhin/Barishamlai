'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import { Ic } from '@/components/app/icons'

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') console.error(error) // eslint-disable-line no-console
  }, [error])
  return (
    <div className="card" style={{ maxWidth: 480, margin: '10vh auto 0', padding: 28, textAlign: 'center' }}>
      <span className="alert-ico high" style={{ width: 44, height: 44, margin: '0 auto 14px', borderRadius: 12 }}><Ic.Alert /></span>
      <h2 style={{ fontSize: 19, fontWeight: 650 }}>This page didn’t load</h2>
      <p className="muted mt-8" style={{ fontSize: 13.5 }}>Nothing was saved or changed. Try again — if it keeps happening, note the code below for support.</p>
      {error.digest && <p className="faint mt-8" style={{ fontSize: 12, fontFamily: 'var(--font-mono)' }}>{error.digest}</p>}
      <div className="row mt-16" style={{ justifyContent: 'center' }}>
        <Link className="btn btn-secondary" href="/dashboard">Go to overview</Link>
        <button className="btn btn-primary" onClick={reset}><Ic.Undo />Try again</button>
      </div>
    </div>
  )
}
