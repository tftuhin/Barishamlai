/** Wrapper that turns a service call into a safe server-action result. */
import { revalidatePath } from 'next/cache'
import { Prisma } from '@prisma/client'
import { DomainError, tx, type Tx } from './core'
import { requireWriter, type Actor } from './actor'
import { parsePeriod, type Period } from './domain/periods'

export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string }

/** BigInt → Number (paisa are far below 2^53), Dates stay Dates. */
export function plain<T>(v: T): any {
  if (typeof v === 'bigint') return Number(v)
  if (Array.isArray(v)) return v.map(plain)
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  return v
}

function message(e: unknown): string {
  if (e instanceof DomainError) return e.message
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2034') return 'Someone else saved a change at the same moment. Please try again.'
    if (e.code === 'P2002') return 'That already exists.'
    if (e.code === 'P2025') return 'That record no longer exists. Refresh the page.'
  }
  console.error('[action]', e)
  return 'Something went wrong. Please try again.'
}

/** Runs `fn` for the signed-in admin inside a serializable transaction (retried once on conflict). */
export async function act<T>(fn: (t: Tx, a: Actor) => Promise<T>, msg?: string | ((d: T) => string)): Promise<ActionResult<any>> {
  try {
    const actor = await requireWriter()
    let data: T
    try {
      data = await tx((t) => fn(t, actor))
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034') data = await tx((t) => fn(t, actor))
      else throw e
    }
    revalidatePath('/dashboard', 'layout')
    return { ok: true, data: plain(data), message: typeof msg === 'function' ? msg(data) : msg }
  } catch (e) {
    return { ok: false, error: message(e) }
  }
}

export function period(key: string): Period {
  const p = parsePeriod(key)
  if (!p) throw new DomainError('Invalid month')
  return p
}

/** 'YYYY-MM-DD' from a date input → a moment on that Dhaka day (now if today). */
export function dhakaDate(s: string | null | undefined): Date {
  if (!s) return new Date()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new DomainError('Pick a valid date')
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
  return s === today ? new Date() : new Date(`${s}T12:00:00+06:00`)
}
