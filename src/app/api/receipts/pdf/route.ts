import { NextRequest, NextResponse } from 'next/server'
import { getActor } from '@/server/actor'
import { combinedReceipt } from '@/server/receipts'
import { receiptPdf } from '@/server/receiptPdf'
import { DomainError } from '@/server/core'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** GET /api/receipts/pdf?ids=p1,p2 — one PDF receipt for one or more payments of the same flat. */
export async function GET(req: NextRequest) {
  const actor = await getActor()
  if (!actor) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const ids = (req.nextUrl.searchParams.get('ids') ?? '').split(',').map((x) => x.trim()).filter((x) => /^[a-z0-9]{10,40}$/i.test(x))
  try {
    const r = await combinedReceipt(actor.buildingId, ids)
    // Residents may only download receipts for their own flat
    if (!actor.isCommittee && r.flat.ownerId !== actor.userId && r.flat.tenantId !== actor.userId) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const pdf = await receiptPdf(r)
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' })
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="receipt-flat-${r.flat.number.replace(/[^A-Za-z0-9-]/g, '')}-${day}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (e) {
    if (e instanceof DomainError) return NextResponse.json({ error: e.message }, { status: (e as DomainError & { status?: number }).status ?? 400 })
    console.error('receipt pdf failed', e)
    return NextResponse.json({ error: 'Could not make the PDF' }, { status: 500 })
  }
}
