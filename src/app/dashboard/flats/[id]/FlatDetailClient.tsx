'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BillPill } from '@/components/app/kit'
import { Drawer, Field, MoneyInput, ReasonDialog, Seg, useAction } from '@/components/app/ui'
import { PaymentDrawer, type PayBill } from '@/components/app/PaymentDrawer'
import { Ic } from '@/components/app/icons'
import { date, money } from '@/components/app/format'
import { useActiveModules, useLabels } from '@/components/app/modules'
import { addChargeAction, deleteFlatAction, voidBillAction } from '../../actions'
import { AmendDialog } from '../../receivables/ReceivablesClient'
import { FlatDrawer, type Account, type FlatRow } from '../FlatsClient'

export function FlatActions({ canWrite, flat, units, accounts, bills, credit }: { canWrite: boolean; flat: FlatRow; units: { id: string; number: string }[]; accounts: Account[]; bills: PayBill[]; credit: number }) {
  const [pay, setPay] = useState(false)
  const [charge, setCharge] = useState(false)
  const [edit, setEdit] = useState(false)
  const [del, setDel] = useState(false)
  const router = useRouter()
  const delA = useAction(deleteFlatAction, { onDone: () => router.push('/dashboard/flats') })
  if (!canWrite) return <button className="btn btn-secondary" onClick={() => window.print()}><Ic.Print />Print</button>
  return (
    <>
      <button className="btn btn-ghost" onClick={() => window.print()} aria-label="Print statement"><Ic.Print /></button>
      <button className="btn btn-secondary" onClick={() => setEdit(true)}><Ic.Edit />Edit flat</button>
      <button className="btn btn-secondary" onClick={() => setCharge(true)}><Ic.Plus />Add charge</button>
      <button className="btn btn-primary" onClick={() => setPay(true)}><Ic.Plus />Record payment</button>
      <PaymentDrawer open={pay} onClose={() => setPay(false)} flats={[{ id: flat.id, number: flat.number, who: flat.tenantContactName ?? flat.ownerContactName }]} bills={bills} unitId={flat.id} />
      <ChargeDrawer open={charge} onClose={() => setCharge(false)} unitId={flat.id} number={flat.number} credit={credit} />
      {edit && <FlatDrawer flat={flat} onClose={() => setEdit(false)} units={units} accounts={accounts} />}
      {edit && (
        <div className="no-print" style={{ position: 'fixed', left: 16, bottom: 16, zIndex: 80 }}>
          <button className="btn btn-danger btn-sm" onClick={() => setDel(true)}><Ic.Trash />Delete flat</button>
        </div>
      )}
      <ReasonDialog open={del} onClose={() => setDel(false)} title={`Delete flat ${flat.number}?`} body="Only flats with no bills or payments can be deleted. Otherwise mark it vacant." confirm="Delete flat" pending={delA.pending} onConfirm={() => delA.run(flat.id)} />
    </>
  )
}

function ChargeDrawer({ open, onClose, unitId, number, credit }: { open: boolean; onClose: () => void; unitId: string; number: string; credit: number }) {
  const mods = useActiveModules()
  const L = useLabels()
  const [f, setF] = useState({ kind: 'adhoc' as 'adhoc' | 'opening', type: mods[0]?.code ?? 'SERVICE_CHARGE', amount: '', note: '' })
  const a = useAction(addChargeAction, { onDone: () => { setF({ ...f, amount: '', note: '' }); onClose() } })
  const opening = f.kind === 'opening'
  return (
    <Drawer open={open} onClose={onClose} title={`Add a charge · flat ${number}`} sub={opening ? 'Money the flat already owed before you started using the app.' : 'A one-off charge, e.g. a repair or a late fee.'}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending || !f.amount || (!opening && !f.note)} onClick={() => a.run({ unitId, type: f.type, amount: f.amount, note: f.note, opening })}>{a.pending ? 'Saving…' : 'Add charge'}</button></>}>
      <div className="form-grid">
        <Field label="What is it?" className="full"><Seg value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[{ value: 'adhoc', label: 'One-off charge' }, { value: 'opening', label: 'Old dues (opening)' }]} /></Field>
        <Field label="Charge to" className="full">
          <select className="select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {mods.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Amount" className="full"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
        <Field label={opening ? 'Note (optional)' : 'Reason'} className="full"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={opening ? 'e.g. dues up to June 2026' : 'e.g. broken window repair'} /></Field>
      </div>
      {credit > 0 && <p className="pill info mt-16" style={{ height: 'auto', padding: '8px 12px' }}><Ic.Info />This flat has {money(credit)} advance. Any advance paid for {L.type(f.type)} is used against the new charge.</p>}
    </Drawer>
  )
}

type OB = { id: string; type: string; kind: string; label: string; outstanding: number; amount: number; paid: number; dueDate: string }

export function OpenBills({ canWrite, unit, bills }: { canWrite: boolean; unit: string; bills: OB[] }) {
  const [voiding, setVoiding] = useState<OB | null>(null)
  const [amending, setAmending] = useState<OB | null>(null)
  const voidA = useAction(voidBillAction)
  const L = useLabels()
  const now = Date.now()
  return (
    <>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Bill</th><th>Due</th><th>Status</th><th className="r">Left to pay</th>{canWrite && <th />}</tr></thead>
          <tbody>
            {bills.map((b) => {
              const overdue = new Date(b.dueDate).getTime() < now
              return (
                <tr key={b.id}>
                  <td>{b.label}</td>
                  <td className="muted">{date(b.dueDate)}</td>
                  <td><BillPill status={b.paid ? 'PARTIAL' : 'OPEN'} overdue={overdue} /></td>
                  <td className="r money" style={{ fontWeight: 600 }}>{money(b.outstanding)}</td>
                  {canWrite && (
                    <td className="r" style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => setAmending(b)} aria-label="Change amount"><Ic.Edit /></button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setVoiding(b)} aria-label="Cancel bill"><Ic.X /></button>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <ReasonDialog open={!!voiding} onClose={() => setVoiding(null)} title={`Cancel this ${voiding ? L.type(voiding.type) : ''} bill?`} body={voiding && <>{voiding.label} · {money(voiding.outstanding)}. Bills with payments on them can’t be cancelled — change the amount instead.</>} confirm="Cancel bill" pending={voidA.pending} onConfirm={async (r) => { if (voiding && (await voidA.run(voiding.id, r))) setVoiding(null) }} />
      <AmendDialog bill={amending && { id: amending.id, type: amending.type, amount: amending.amount, paid: amending.paid, unit }} onClose={() => setAmending(null)} />
    </>
  )
}
