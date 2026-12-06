import Link from 'next/link'
import { Empty } from './kit'
import { Ic } from './icons'
import { date, money } from './format'

export type StatementLine = { id: string; at: Date | string; kind: 'charge' | 'payment' | 'reversal'; text: string; debit: number; credit: number; balance: number; ref?: string; status?: string }

/** Running-balance account statement, newest first. Positive balance = owes. */
export function StatementTable({ lines, receiptLinks = true }: { lines: StatementLine[]; receiptLinks?: boolean }) {
  if (!lines.length) return <Empty icon={<Ic.Receipt />} title="Nothing on this account yet" />
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead><tr><th>Date</th><th>Description</th><th className="r">Charged</th><th className="r">Paid</th><th className="r">Balance</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(l.at)}</td>
              <td>
                {l.text}
                {l.ref && (receiptLinks && l.kind === 'payment' ? <Link className="link" style={{ marginLeft: 6, fontSize: 12 }} href={`/dashboard/payments/${l.id}`}>{l.ref}</Link> : <span className="faint" style={{ marginLeft: 6, fontSize: 12 }}>{l.ref}</span>)}
                {l.kind === 'reversal' && <span className="pill bad" style={{ marginLeft: 6 }}>Reversed</span>}
              </td>
              <td className="r money">{l.debit ? money(l.debit) : ''}</td>
              <td className="r money" style={{ color: 'var(--ok)' }}>{l.credit ? money(l.credit) : ''}</td>
              <td className="r money" style={{ fontWeight: 600 }}>{l.balance < 0 ? <span style={{ color: 'var(--ok)' }}>{money(-l.balance)} cr</span> : money(l.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
