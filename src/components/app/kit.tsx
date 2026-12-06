/** Presentational building blocks usable from server and client components. */
import type { ReactNode } from 'react'
import { Ic } from './icons'
import { money } from './format'

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ph">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  )
}

export function Card({ title, sub, right, children, footer, pad = true, className, id }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; footer?: ReactNode; pad?: boolean; className?: string; id?: string
}) {
  return (
    <section className={`card ${className ?? ''}`} id={id}>
      {(title || right) && (
        <div className="card-h">
          <div><h3>{title}</h3>{sub && <div className="sub">{sub}</div>}</div>
          {right && <div className="r">{right}</div>}
        </div>
      )}
      {pad ? <div className="card-b">{children}</div> : <div style={{ marginTop: title ? 12 : 0 }}>{children}</div>}
      {footer && <div className="card-f">{footer}</div>}
    </section>
  )
}

const BILL_PILL: Record<string, [string, string]> = {
  OPEN: ['warn', 'Unpaid'], PARTIAL: ['info', 'Part paid'], PAID: ['ok', 'Paid'], VOID: ['neutral', 'Cancelled'],
}
export function BillPill({ status, overdue }: { status: string; overdue?: boolean }) {
  if (overdue && (status === 'OPEN' || status === 'PARTIAL')) return <span className="pill bad"><Ic.Clock />{status === 'PARTIAL' ? 'Part paid · overdue' : 'Overdue'}</span>
  const [tone, label] = BILL_PILL[status] ?? ['neutral', status]
  return <span className={`pill ${tone}`}>{tone === 'ok' && <Ic.Check />}{label}</span>
}

export function Money({ v, exact, sign, tone }: { v: number; exact?: boolean; sign?: boolean; tone?: 'auto' | 'debt' }) {
  const cls = tone === 'debt' ? (v > 0 ? 'amt-pos' : v < 0 ? 'amt-neg' : '') : tone === 'auto' ? (v < 0 ? 'amt-pos' : '') : ''
  return <span className={`money ${cls}`}>{money(v, { exact, sign })}</span>
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon ?? <Ic.Inbox />}
      <h4>{title}</h4>
      {children && <div style={{ fontSize: 13 }}>{children}</div>}
    </div>
  )
}

export function Meter({ value }: { value: number | null }) {
  return <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((value ?? 0) * 100)}><i style={{ width: `${Math.max(0, Math.min(1, value ?? 0)) * 100}%` }} /></div>
}

export function Delta({ now, prev, invert, format = 'pct' }: { now: number | null; prev: number | null; invert?: boolean; format?: 'pct' | 'pts' }) {
  if (now == null || prev == null) return null
  const d = format === 'pts' ? (now - prev) * 100 : prev === 0 ? 0 : ((now - prev) / Math.abs(prev)) * 100
  if (!Number.isFinite(d)) return null
  const good = invert ? d < 0 : d > 0
  const cls = Math.abs(d) < 0.5 ? 'flat' : good ? 'up' : 'down'
  return <span className={`delta ${cls}`}>{d > 0 ? '▲' : d < 0 ? '▼' : '•'} {Math.abs(d).toFixed(format === 'pts' ? 1 : 0)}{format === 'pts' ? ' pts' : '%'}</span>
}
