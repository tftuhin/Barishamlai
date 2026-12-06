'use client'
/** Interactive app primitives: toasts, server-action runner, drawer, modal, form fields. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { Ic } from './icons'

export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string }

// ── Toasts ─────────────────────────────────────────────────────────────────
type Toast = { id: number; text: string; tone: 'ok' | 'bad' }
const ToastCtx = createContext<(text: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x, { id, text, tone }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === 'bad' ? 6500 : 3800)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} className={`toast ${t.tone}`} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
              {t.tone === 'ok' ? <Ic.Check /> : <Ic.Alert />}
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}

/** Runs a server action, shows the result, refreshes server data on success. */
export function useAction<A extends unknown[], T>(action: (...a: A) => Promise<ActionResult<T>>, opts: { success?: string | ((d: T | undefined) => string); onDone?: (d: T | undefined) => void } = {}) {
  const toast = useToast()
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // A second click before the first save finishes is ignored, so money is never recorded twice
  const inFlight = useRef(false)
  const run = useCallback(async (...args: A) => {
    if (inFlight.current) return null
    inFlight.current = true
    setError(null); setBusy(true)
    try {
      const r = await action(...args)
      if (!r.ok) { setError(r.error); toast(r.error, 'bad'); return null }
      const msg = r.message ?? (typeof opts.success === 'function' ? opts.success(r.data) : opts.success)
      if (msg) toast(msg)
      opts.onDone?.(r.data)
      start(() => router.refresh())
      return r
    } catch {
      const m = 'Something went wrong. Please try again.'
      setError(m); toast(m, 'bad'); return null
    } finally { inFlight.current = false; setBusy(false) }
  }, [action, opts, router, toast])
  return { run, pending: busy || pending, error, setError }
}

// ── Overlays ───────────────────────────────────────────────────────────────
function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = '' }
  }, [open, onClose])
}

function Portal({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  useEffect(() => setEl(document.querySelector('.app') as HTMLElement ?? document.body), [])
  return el ? createPortal(children, el) : null
}

export function Drawer({ open, onClose, title, sub, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEsc(open, onClose)
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.aside className="drawer" role="dialog" aria-modal initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
              <div className="drawer-h">
                <div style={{ flex: 1, minWidth: 0 }}><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
                <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><Ic.X /></button>
              </div>
              <div className="drawer-b">{children}</div>
              {footer && <div className="drawer-f">{footer}</div>}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </Portal>
  )
}

export function Modal({ open, onClose, children, label, className }: { open: boolean; onClose: () => void; children: ReactNode; label?: string; className?: string }) {
  useEsc(open, onClose)
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.div className={`modal${className ? ` ${className}` : ''}`} role="dialog" aria-modal aria-label={label} initial={{ opacity: 0, y: -12, scale: 0.98, x: '-50%' }} animate={{ opacity: 1, y: 0, scale: 1, x: '-50%' }} exit={{ opacity: 0, y: -8, scale: 0.98, x: '-50%' }} transition={{ duration: 0.18 }}>
              {children}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </Portal>
  )
}

/** Small confirm-with-reason dialog used for every destructive money action. */
export function ReasonDialog({ open, onClose, title, body, confirm = 'Confirm', danger = true, onConfirm, pending }: {
  open: boolean; onClose: () => void; title: string; body?: ReactNode; confirm?: string; danger?: boolean; pending?: boolean
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  useEffect(() => { if (open) setReason('') }, [open])
  return (
    <Modal open={open} onClose={onClose} label={title}>
      <form onSubmit={(e) => { e.preventDefault(); onConfirm(reason) }}>
        <div style={{ padding: '20px 22px 8px' }}>
          <h3 style={{ fontSize: 17, fontWeight: 650 }}>{title}</h3>
          {body && <div className="muted mt-8" style={{ fontSize: 13.5 }}>{body}</div>}
          <label className="field mt-16">
            <span>Reason <span className="hint">— kept in the audit log</span></span>
            <input className="input" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. bKash payment bounced" />
          </label>
        </div>
        <div className="drawer-f" style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={reason.trim().length < 3 || pending}>{pending ? 'Working…' : confirm}</button>
        </div>
      </form>
    </Modal>
  )
}

// ── Fields ─────────────────────────────────────────────────────────────────
export function Field({ label, hint, children, className, error }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string; error?: string | null }) {
  return (
    <label className={`field ${className ?? ''}`}>
      <span>{label}{hint && <span className="hint"> — {hint}</span>}</span>
      {children}
      {error && <span className="err">{error}</span>}
    </label>
  )
}

export function MoneyInput({ value, onChange, placeholder = '0', autoFocus, name, small, disabled }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; name?: string; small?: boolean; disabled?: boolean }) {
  return (
    <div className="input-affix">
      <b>৳</b>
      <input
        className={`input money${small ? ' sm' : ''}`} inputMode="decimal" autoComplete="off" name={name} autoFocus={autoFocus}
        value={value} placeholder={placeholder} disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
      />
    </div>
  )
}

export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
}
