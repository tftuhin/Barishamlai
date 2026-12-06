'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Card, Empty, PageHeader } from '@/components/app/kit'
import { Drawer, Field, MoneyInput, Seg, Switch, useAction } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { money, OCC_LABEL, takaInput } from '@/components/app/format'
import { bulkCreateFlatsAction, saveFlatAction } from '../actions'

export type FlatRow = {
  id: string; number: string; floor: number; area: number | null; occupancy: string; rent: number; serviceCharge: number | null; rentManaged: boolean
  ownerContactName: string | null; ownerPhone: string | null; ownerEmail: string | null; tenantContactName: string | null; tenantPhone: string | null
  tenantEmail: string | null; tenantNid: string | null; tenantMoveInDate: string | null; mergedWithUnitId: string | null; mergedWith: string | null
  ownerId: string | null; tenantId: string | null; ownerAccount: string | null; tenantAccount: string | null; due: number; overdue: boolean
}
export type Account = { id: string; name: string; email: string; role: string }

const OCC_TONE: Record<string, string> = { TENANT_OCCUPIED: 'var(--seq-4)', OWNER_OCCUPIED: 'var(--seq-2)', VACANT: 'var(--line-2)', MERGED: 'var(--faint)' }

export function FlatsClient({ units, accounts, canWrite }: { units: FlatRow[]; accounts: Account[]; canWrite: boolean }) {
  const [view, setView] = useState<'map' | 'list'>('map')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<FlatRow | 'new' | null>(null)
  const [bulk, setBulk] = useState(false)
  const shown = units.filter((u) => !q || u.number.toLowerCase().includes(q.toLowerCase()) || [u.tenantContactName, u.ownerContactName].some((x) => x?.toLowerCase().includes(q.toLowerCase())))
  const floors = useMemo(() => Array.from(new Set(shown.map((u) => u.floor))).sort((a, b) => b - a), [shown])
  const count = (o: string) => units.filter((u) => u.occupancy === o).length

  return (
    <>
      <PageHeader
        title="Flats & residents"
        sub={`${units.length} flats · ${count('TENANT_OCCUPIED')} tenant · ${count('OWNER_OCCUPIED')} owner-occupied · ${count('VACANT')} vacant`}
        actions={canWrite && (<>
          <button className="btn btn-secondary" onClick={() => setBulk(true)}><Ic.Grid />Add many</button>
          <button className="btn btn-primary" onClick={() => setEdit('new')}><Ic.Plus />Add flat</button>
        </>)}
      />
      {units.length === 0 ? (
        <Card><Empty icon={<Ic.Building />} title="No flats yet">{canWrite && <button className="btn btn-primary mt-16" onClick={() => setBulk(true)}>Create all flats at once</button>}</Empty></Card>
      ) : (
        <Card pad={false}>
          <div className="toolbar">
            <div className="input-affix" style={{ width: 240 }}><b><Ic.Search size={14} /></b><input className="input sm" placeholder="Flat or resident" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div className="legend" style={{ marginLeft: 8 }}>
              {['TENANT_OCCUPIED', 'OWNER_OCCUPIED', 'VACANT'].map((o) => <span key={o}><i style={{ background: OCC_TONE[o] }} />{OCC_LABEL[o]}</span>)}
            </div>
            <div style={{ marginLeft: 'auto' }}><Seg value={view} onChange={setView} options={[{ value: 'map', label: 'Floor map' }, { value: 'list', label: 'List' }]} /></div>
          </div>
          {view === 'map' ? (
            <div className="card-b floors">
              {floors.map((f) => (
                <div className="floor" key={f}>
                  <div className="fl">{f === 0 ? 'G' : `F${f}`}</div>
                  <div className="flats">
                    {shown.filter((u) => u.floor === f).sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true })).map((u) => (
                      <Link key={u.id} href={`/dashboard/flats/${u.id}`} className={`flat ${u.occupancy === 'VACANT' ? 'vacant' : ''} ${u.occupancy === 'MERGED' ? 'merged' : ''}`}>
                        <div className="stripe" style={{ background: OCC_TONE[u.occupancy] }} />
                        <div className="row between"><span className="no">{u.number}</span>{u.tenantId || u.ownerId ? <Ic.User size={13} className="faint" /> : null}</div>
                        <div className="who">{u.occupancy === 'MERGED' ? `Merged into ${u.mergedWith}` : u.occupancy === 'VACANT' ? 'Vacant' : u.tenantContactName ?? u.ownerContactName ?? '—'}</div>
                        <div className="due money" style={{ color: u.due ? (u.overdue ? 'var(--bad)' : 'var(--warn)') : 'var(--ok)' }}>{u.due ? money(u.due) : 'Paid up'}</div>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Flat</th><th>Occupancy</th><th>Resident</th><th>Owner</th><th className="r">Rent</th><th className="r">Owes</th><th /></tr></thead>
                <tbody>
                  {[...shown].sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number, 'en', { numeric: true })).map((u) => (
                    <tr key={u.id}>
                      <td><Link href={`/dashboard/flats/${u.id}`} className="flat-chip">{u.number}</Link></td>
                      <td><span className="pill neutral"><span className="swatch" style={{ background: OCC_TONE[u.occupancy] }} />{OCC_LABEL[u.occupancy]}</span></td>
                      <td className="ink2">{u.tenantContactName ?? '—'}{u.tenantPhone && <div className="faint" style={{ fontSize: 11.5 }}>{u.tenantPhone}</div>}</td>
                      <td className="ink2">{u.ownerContactName ?? '—'}{u.ownerPhone && <div className="faint" style={{ fontSize: 11.5 }}>{u.ownerPhone}</div>}</td>
                      <td className="r money muted">{u.rent ? money(u.rent) : '—'}</td>
                      <td className="r money" style={{ fontWeight: 600, color: u.due ? (u.overdue ? 'var(--bad)' : undefined) : 'var(--ok)' }}>{u.due ? money(u.due) : '—'}</td>
                      <td className="r">{canWrite && <button className="btn btn-ghost btn-sm" onClick={() => setEdit(u)} aria-label={`Edit ${u.number}`}><Ic.Edit /></button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      <FlatDrawer key={edit === 'new' ? 'new' : edit?.id ?? 'none'} flat={edit} onClose={() => setEdit(null)} units={units} accounts={accounts} />
      <BulkDrawer open={bulk} onClose={() => setBulk(false)} />
    </>
  )
}

export function FlatDrawer({ flat, onClose, units, accounts }: { flat: FlatRow | 'new' | null; onClose: () => void; units: { id: string; number: string }[]; accounts: Account[] }) {
  const u = flat && flat !== 'new' ? flat : null
  const [f, setF] = useState({
    number: u?.number ?? '', floor: String(u?.floor ?? 1), area: u?.area ? String(u.area) : '', occupancy: u?.occupancy ?? 'TENANT_OCCUPIED',
    rent: takaInput(u?.rent || null), serviceCharge: takaInput(u?.serviceCharge ?? null), rentManaged: u?.rentManaged ?? true,
    ownerContactName: u?.ownerContactName ?? '', ownerPhone: u?.ownerPhone ?? '', ownerEmail: u?.ownerEmail ?? '',
    tenantContactName: u?.tenantContactName ?? '', tenantPhone: u?.tenantPhone ?? '', tenantEmail: u?.tenantEmail ?? '', tenantNid: u?.tenantNid ?? '',
    tenantMoveInDate: u?.tenantMoveInDate?.slice(0, 10) ?? '', mergedWithUnitId: u?.mergedWithUnitId ?? '', ownerId: u?.ownerId ?? '', tenantId: u?.tenantId ?? '',
  })
  const a = useAction(saveFlatAction, { onDone: onClose })
  const s = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const tenant = f.occupancy === 'TENANT_OCCUPIED'
  return (
    <Drawer open={!!flat} onClose={onClose} title={u ? `Flat ${u.number}` : 'Add a flat'} sub="Occupancy decides what gets billed each month."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending || !f.number} onClick={() => a.run(u?.id ?? null, f)}>{a.pending ? 'Saving…' : 'Save flat'}</button></>}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="form-grid">
          <Field label="Flat number"><input className="input" value={f.number} onChange={s('number')} placeholder="e.g. 3B" autoFocus={!u} /></Field>
          <Field label="Floor"><input className="input" inputMode="numeric" value={f.floor} onChange={s('floor')} /></Field>
          <Field label="Occupancy" className="full">
            <Seg value={f.occupancy} onChange={(v) => setF({ ...f, occupancy: v })} options={[{ value: 'TENANT_OCCUPIED', label: 'Tenant' }, { value: 'OWNER_OCCUPIED', label: 'Owner lives here' }, { value: 'VACANT', label: 'Vacant' }, { value: 'MERGED', label: 'Merged' }]} />
          </Field>
          {f.occupancy === 'MERGED' && (
            <Field label="Merged into" className="full"><select className="select" value={f.mergedWithUnitId} onChange={s('mergedWithUnitId')}><option value="">Choose flat…</option>{units.filter((x) => x.id !== u?.id).map((x) => <option key={x.id} value={x.id}>{x.number}</option>)}</select></Field>
          )}
          <Field label="Monthly rent" hint={tenant ? 'billed to the tenant' : 'used when let'}><MoneyInput value={f.rent} onChange={(v) => setF({ ...f, rent: v })} /></Field>
          <Field label="Service charge" hint="blank = building rate"><MoneyInput value={f.serviceCharge} onChange={(v) => setF({ ...f, serviceCharge: v })} placeholder="Building rate" /></Field>
          <div className="row full" style={{ gap: 10 }}><Switch on={f.rentManaged} onChange={(v) => setF({ ...f, rentManaged: v })} label="Committee collects rent" /><span style={{ fontSize: 13 }}>Committee collects rent for the owner <span className="muted">(held in the Rent fund until paid out)</span></span></div>
        </div>

        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 650, fontSize: 13.5, marginBottom: 10 }}>Owner</legend>
          <div className="form-grid">
            <Field label="Name"><input className="input" value={f.ownerContactName} onChange={s('ownerContactName')} /></Field>
            <Field label="Phone"><input className="input" value={f.ownerPhone} onChange={s('ownerPhone')} inputMode="tel" /></Field>
            <Field label="Email" className="full"><input className="input" value={f.ownerEmail} onChange={s('ownerEmail')} type="email" /></Field>
            <Field label="App account" hint="lets the owner see this flat" className="full"><select className="select" value={f.ownerId} onChange={s('ownerId')}><option value="">Not linked</option>{accounts.filter((x) => x.role === 'OWNER').map((x) => <option key={x.id} value={x.id}>{x.name} · {x.email}</option>)}</select></Field>
          </div>
        </fieldset>

        {tenant && (
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 650, fontSize: 13.5, marginBottom: 10 }}>Tenant</legend>
            <div className="form-grid">
              <Field label="Name"><input className="input" value={f.tenantContactName} onChange={s('tenantContactName')} /></Field>
              <Field label="Phone"><input className="input" value={f.tenantPhone} onChange={s('tenantPhone')} inputMode="tel" /></Field>
              <Field label="Email"><input className="input" value={f.tenantEmail} onChange={s('tenantEmail')} type="email" /></Field>
              <Field label="NID" hint="optional"><input className="input" value={f.tenantNid} onChange={s('tenantNid')} /></Field>
              <Field label="Moved in"><input className="input" type="date" value={f.tenantMoveInDate} onChange={s('tenantMoveInDate')} /></Field>
              <Field label="App account"><select className="select" value={f.tenantId} onChange={s('tenantId')}><option value="">Not linked</option>{accounts.filter((x) => x.role === 'TENANT').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            </div>
          </fieldset>
        )}
      </div>
    </Drawer>
  )
}

function BulkDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ floors: '6', perFloor: '4', startFloor: '1', scheme: 'letters' as 'letters' | 'numbers' })
  const a = useAction(bulkCreateFlatsAction, { onDone: onClose })
  const per = Math.min(26, Number(f.perFloor) || 0), start = Number(f.startFloor) || 1
  const sample = Array.from({ length: Math.min(per, 4) }, (_, k) => (f.scheme === 'numbers' ? `${start}${String(k + 1).padStart(2, '0')}` : `${start}${String.fromCharCode(65 + k)}`))
  return (
    <Drawer open={open} onClose={onClose} title="Add many flats" sub="Creates every flat as vacant. Existing numbers are skipped."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={a.pending} onClick={() => a.run(f)}>{a.pending ? 'Creating…' : `Create ${(Number(f.floors) || 0) * per} flats`}</button></>}>
      <div className="form-grid">
        <Field label="Floors"><input className="input" inputMode="numeric" value={f.floors} onChange={(e) => setF({ ...f, floors: e.target.value })} /></Field>
        <Field label="Flats per floor"><input className="input" inputMode="numeric" value={f.perFloor} onChange={(e) => setF({ ...f, perFloor: e.target.value })} /></Field>
        <Field label="First floor number"><input className="input" inputMode="numeric" value={f.startFloor} onChange={(e) => setF({ ...f, startFloor: e.target.value })} /></Field>
        <Field label="Numbering"><Seg value={f.scheme} onChange={(v) => setF({ ...f, scheme: v })} options={[{ value: 'letters', label: '1A, 1B…' }, { value: 'numbers', label: '101, 102…' }]} /></Field>
      </div>
      <p className="muted mt-16" style={{ fontSize: 13 }}>Floor {start}: {sample.join(', ')}{per > 4 ? '…' : ''}</p>
    </Drawer>
  )
}
