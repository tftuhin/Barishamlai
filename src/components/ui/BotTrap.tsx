'use client'
import { useRef } from 'react'

/** Fields for the bot checks: the hidden trap input, and how long the form has been on screen. */
export function useBotFields() {
  const shown = useRef(Date.now())
  return { elapsed: () => Date.now() - shown.current }
}

/** The trap: invisible to people and to screen readers, tempting to bots. Keep it inside the <form>. */
export function BotTrap({ onChange }: { onChange: (v: string) => void }) {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' }}>
      <label>Leave this empty<input type="text" name="website" tabIndex={-1} autoComplete="off" onChange={(e) => onChange(e.target.value)} /></label>
    </div>
  )
}

/** Google's terms require this notice when the reCAPTCHA badge is hidden. Shown only when reCAPTCHA is on. */
export function RecaptchaNotice({ style }: { style?: React.CSSProperties }) {
  if (!process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY) return null
  return (
    <p style={{ fontSize: 11, opacity: 0.65, margin: '8px 0 0', lineHeight: 1.4, ...style }}>
      Protected by reCAPTCHA. Google’s <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a> and <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer">Terms</a> apply.
    </p>
  )
}
