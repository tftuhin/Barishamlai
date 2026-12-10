'use client'
/** Browser side of reCAPTCHA v3. Returns '' when no site key is set, so forms work without it. */
const KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? ''
let loading: Promise<void> | null = null

declare global { interface Window { grecaptcha?: { ready(cb: () => void): void; execute(key: string, o: { action: string }): Promise<string> } } }

function load() {
  if (!loading) loading = new Promise<void>((res, rej) => {
    const s = document.createElement('script')
    s.src = `https://www.google.com/recaptcha/api.js?render=${KEY}`
    s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('recaptcha'))
    document.head.appendChild(s)
  })
  return loading
}

export const recaptchaOn = !!KEY

/** Call at submit time with the form's action name ("signup", "contact", "chat"). */
export async function recaptchaToken(action: string): Promise<string> {
  if (!KEY) return ''
  try {
    await load()
    return await new Promise<string>((res, rej) => window.grecaptcha!.ready(() => window.grecaptcha!.execute(KEY, { action }).then(res, rej)))
  } catch { return '' }
}
