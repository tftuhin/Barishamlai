'use client'
import { useEffect, useState } from 'react'
import { getProviders, signIn } from 'next-auth/react'

/** "Continue with Google". Renders nothing unless Google sign-in is configured on the server. */
export function GoogleButton({ label = 'Continue with Google', divider = 'or', callbackUrl = '/dashboard', dividerPosition = 'after' }: {
  label?: string; divider?: string; callbackUrl?: string; dividerPosition?: 'before' | 'after'
}) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { getProviders().then((p) => setEnabled(!!p?.google)).catch(() => {}) }, [])
  if (!enabled) return null

  const rule = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '1.1rem 0', color: '#94a3b8', fontSize: 12 }}>
      <span style={{ flex: 1, height: 1, background: '#e2e8f0' }} />{divider}<span style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
    </div>
  )
  return (
    <>
      {dividerPosition === 'before' && rule}
      <button
        type="button"
        disabled={busy}
        onClick={() => { setBusy(true); signIn('google', { callbackUrl }) }}
        style={{
          width: '100%', padding: '11px', borderRadius: 10, border: '1.5px solid #dadce0', background: '#fff',
          color: '#1f2937', fontSize: 14, fontWeight: 500, cursor: busy ? 'wait' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontFamily: 'inherit',
          opacity: busy ? 0.7 : 1, transition: 'background .15s',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
        onMouseLeave={(e) => (e.currentTarget.style.background = '#fff')}
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
        </svg>
        {busy ? 'Opening Google…' : label}
      </button>
      {dividerPosition === 'after' && rule}
    </>
  )
}

/** Messages for the `?error=` codes NextAuth and our sign-in callback send back to /login. */
export const AUTH_ERRORS: Record<string, string> = {
  EmailNotVerified: 'Activate your account first: open the link we emailed you.',
  NoAccount: 'There is no account for that Google email. Ask your building committee to invite you, or create an account first.',
  GoogleUnverified: 'Google did not confirm that email address. Try another Google account.',
  OAuthAccountNotLinked: 'That email is already registered. Sign in with your password.',
  AccessDenied: 'Sign-in was refused.',
  OAuthSignin: 'Could not reach Google. Try again.',
  OAuthCallback: 'Google sign-in did not finish. Try again.',
  Callback: 'Google sign-in did not finish. Try again.',
}
