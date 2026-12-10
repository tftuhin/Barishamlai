/**
 * Keeps bots out of public forms (signup, contact, website chat). Three layers:
 *  1. a hidden "trap" field that people never see and bots fill in,
 *  2. a minimum time on the page before a form can be sent,
 *  3. Google reCAPTCHA v3 (invisible, score based), checked here with the secret key.
 * Layer 3 switches on when RECAPTCHA_SECRET_KEY is set (with NEXT_PUBLIC_RECAPTCHA_SITE_KEY for the browser).
 * A caught bot is told the form worked, so it has nothing to learn from.
 */
const MIN_FILL_MS = 2500
const MIN_SCORE = 0.5

export const recaptchaEnabled = () => !!process.env.RECAPTCHA_SECRET_KEY

/** True when the submission looks like a bot by the trap field or by being sent too fast. */
export function looksAutomated(b: Record<string, unknown>): boolean {
  if (typeof b.hp === 'string' && b.hp.trim() !== '') return true
  const t = Number(b.t)
  return Number.isFinite(t) && t < MIN_FILL_MS
}

/** reCAPTCHA v3 check. With no secret configured this passes, so forms keep working until keys are added. */
export async function passesRecaptcha(token: unknown, action: string, ip?: string): Promise<boolean> {
  const secret = process.env.RECAPTCHA_SECRET_KEY
  if (!secret) return true
  if (typeof token !== 'string' || !token) return false
  try {
    const r = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, ...(ip && ip !== 'unknown' ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(5000),
    })
    const d = await r.json() as { success?: boolean; score?: number; action?: string }
    return !!d.success && d.action === action && (d.score ?? 0) >= MIN_SCORE
  } catch (e) {
    // Google being unreachable must not lock real people out; the trap and rate limits still apply.
    console.error('[recaptcha] check failed, letting the request through:', e instanceof Error ? e.message : e)
    return true
  }
}

/** One call for route handlers: true means "let it through". */
export async function humanCheck(b: Record<string, unknown>, action: string, ip?: string) {
  if (looksAutomated(b)) return { ok: false as const, silent: true }
  if (!(await passesRecaptcha(b.captcha, action, ip))) return { ok: false as const, silent: false }
  return { ok: true as const, silent: false }
}
