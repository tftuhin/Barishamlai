import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getActor } from '@/server/actor'
import { prisma } from '@/lib/prisma'
import { Card } from '@/components/app/kit'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { Ic } from '@/components/app/icons'
import { date, METHOD_LABEL, money } from '@/components/app/format'
import { getModules, hiddenCodes, typeLabelOf } from '@/server/modules'
import { periodLabel } from '@/server/domain/periods'
import { ReceiptActions } from './ReceiptActions'

/** Printable receipt. Residents can open receipts for their own flats. */
export default async function ReceiptPage({ params }: { params: { id: string } }) {
  const actor = await getActor()
  if (!actor) redirect('/login')
  const p = await prisma.payment.findFirst({
    where: { id: params.id, buildingId: actor.buildingId },
    include: {
      building: { select: { name: true, address: true } },
      unit: { select: { id: true, number: true, ownerId: true, tenantId: true, tenantContactName: true, ownerContactName: true } },
      allocations: { include: { bill: { select: { type: true, kind: true, year: true, month: true, amountPaisa: true, paidPaisa: true } } }, orderBy: { effectiveAt: 'asc' } },
    },
  })
  if (!p) notFound()
  if (!actor.isCommittee && p.unit?.ownerId !== actor.userId && p.unit?.tenantId !== actor.userId) notFound()
  const active = p.allocations.filter((a) => !a.voidedAt)
  const applied = active.reduce((s, a) => s + Number(a.amountPaisa), 0)
  const amount = Number(p.amountPaisa)
  const reversed = p.verificationStatus === 'REVERSED'
  const [receivedBy, mods] = await Promise.all([
    p.receivedByUserId ? prisma.user.findUnique({ where: { id: p.receivedByUserId }, select: { name: true } }) : null,
    getModules(actor.buildingId),
  ])
  if (p.billType && hiddenCodes(mods).includes(p.billType)) notFound()
  const typeName = (c: string) => typeLabelOf(mods, c)

  return (
    <>
      <div className="row no-print" style={{ marginBottom: 16 }}>
        <Link href={actor.isCommittee ? '/dashboard/receivables' : '/dashboard/statement'} className="btn btn-ghost btn-sm"><Ic.Chevron style={{ transform: 'rotate(180deg)' }} />Back</Link>
        <div style={{ marginLeft: 'auto' }}><ReceiptActions canPdf={!reversed && !!p.unitId} id={p.id} canReverse={actor.canWrite && !reversed && p.method !== 'LEGACY_IMPORT'} amount={amount} receiptNo={p.receiptNo} /></div>
      </div>
      <Card className="receipt" pad={false}>
        <div style={{ padding: '28px 32px', borderBottom: '1px solid var(--line)', display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          <BrandLogo height={56} />
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: 20 }}>{p.building.name}</h1>
            <p className="muted" style={{ fontSize: 13 }}>{p.building.address ?? ''}</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted" style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 600 }}>Money receipt</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700 }} className="num">#{p.receiptNo}</div>
            {reversed && <span className="pill bad mt-4"><Ic.Undo />Reversed</span>}
          </div>
        </div>
        <div style={{ padding: '22px 32px' }} className="grid g-2">
          <dl className="dl">
            <dt>Received from</dt><dd>{p.payerName ?? p.unit?.tenantContactName ?? p.unit?.ownerContactName ?? '—'}</dd>
            <dt>Flat</dt><dd>{p.unit?.number ?? '—'}</dd>
            <dt>Date</dt><dd>{date(p.receivedAt, 'long')}</dd>
          </dl>
          <dl className="dl">
            {p.billType && <><dt>Payment for</dt><dd>{typeName(p.billType)}</dd></>}
            <dt>Method</dt><dd>{METHOD_LABEL[p.method]}</dd>
            {p.externalReference && <><dt>Transaction ID</dt><dd className="num">{p.externalReference}</dd></>}
            <dt>Received by</dt><dd>{receivedBy?.name ?? (p.method === 'LEGACY_IMPORT' ? 'Imported record' : '—')}</dd>
          </dl>
        </div>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>For</th><th className="r">Bill amount</th><th className="r">Paid now</th><th className="r">Still due on bill</th></tr></thead>
          <tbody>
            {p.allocations.map((a) => (
              <tr key={a.id} style={a.voidedAt ? { opacity: 0.5, textDecoration: 'line-through' } : undefined}>
                <td>{typeName(a.bill.type)} — {a.bill.kind === 'OPENING' ? 'opening balance' : periodLabel({ year: a.bill.year, month: a.bill.month })}</td>
                <td className="r money">{money(Number(a.bill.amountPaisa))}</td>
                <td className="r money" style={{ fontWeight: 600 }}>{money(Number(a.amountPaisa))}</td>
                <td className="r money muted">{money(Number(a.bill.amountPaisa - a.bill.paidPaisa))}</td>
              </tr>
            ))}
            {amount - applied > 0 && !reversed && <tr><td>Advance (held for future bills)</td><td /><td className="r money" style={{ fontWeight: 600 }}>{money(amount - applied)}</td><td /></tr>}
          </tbody>
          <tfoot><tr><td colSpan={2}>Total received</td><td className="r money" style={{ fontSize: 16 }}>{money(amount, { exact: true })}</td><td /></tr></tfoot>
        </table></div>
        <div style={{ padding: '18px 32px', borderTop: '1px solid var(--line)' }} className="row between wrap">
          <span className="faint" style={{ fontSize: 12 }}>Generated by Bari Shamlai · {p.id}</span>
          {reversed && <span className="amt-pos" style={{ fontSize: 12.5 }}>Reversed {date(p.reversedAt, 'long')}: {p.reversalReason}</span>}
        </div>
      </Card>
    </>
  )
}
