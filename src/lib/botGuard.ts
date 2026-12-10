/**
 * Keeps bots out of public forms (signup, contact, website chat) without asking people to prove anything:
 *  1. a hidden "trap" field that people never see and bots fill in,
 *  2. a minimum time on the page before a form can be sent.
 * Callers add per-IP rate limits on top. A caught bot is told the form worked, so it has nothing to learn from.
 */
const MIN_FILL_MS = 2500

/** True when the submission looks like a bot by the trap field or by being sent too fast. */
export function looksAutomated(b: Record<string, unknown>): boolean {
  if (typeof b.hp === 'string' && b.hp.trim() !== '') return true
  const t = Number(b.t)
  return Number.isFinite(t) && t < MIN_FILL_MS
}

/** One call for route handlers. `silent` means: pretend it worked. */
export async function humanCheck(b: Record<string, unknown>, _action?: string, _ip?: string) {
  return looksAutomated(b) ? { ok: false as const, silent: true as const } : { ok: true as const, silent: false as const }
}
