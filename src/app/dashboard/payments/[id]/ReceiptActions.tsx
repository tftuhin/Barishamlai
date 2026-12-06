'use client'
import { useState } from 'react'
import { Ic } from '@/components/app/icons'
import { ReasonDialog, useAction } from '@/components/app/ui'
import { money } from '@/components/app/format'
import { reversePaymentAction } from '../../actions'

export function ReceiptActions({ id, canReverse, amount, receiptNo, canPdf = true }: { id: string; canReverse: boolean; amount: number; receiptNo: number; canPdf?: boolean }) {
  const [open, setOpen] = useState(false)
  const a = useAction(reversePaymentAction)
  return (
    <div className="row" style={{ gap: 8 }}>
      {canReverse && <button className="btn btn-ghost" onClick={() => setOpen(true)}><Ic.Undo />Reverse</button>}
      {canPdf && <a className="btn btn-secondary" href={`/api/receipts/pdf?ids=${id}`} download><Ic.Download />PDF</a>}
      <button className="btn btn-secondary" onClick={() => window.print()}><Ic.Print />Print</button>
      <ReasonDialog
        open={open} onClose={() => setOpen(false)} title={`Reverse receipt #${receiptNo}?`} confirm="Reverse payment" pending={a.pending}
        body={<>The {money(amount)} comes back out of the funds and the bills it paid become unpaid again. The receipt stays on record, marked reversed.</>}
        onConfirm={async (r) => { if (await a.run(id, r)) setOpen(false) }}
      />
    </div>
  )
}
