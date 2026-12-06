/**
 * PDF layout of a combined money receipt (A4). Rendered on the server with @react-pdf/renderer.
 * Uses the built-in Helvetica, which has no ৳ glyph, so amounts are written as "Tk 1,250.00".
 */
import React from 'react'
import path from 'node:path'
import fs from 'node:fs'
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import type { CombinedReceipt } from './receipts'

const tk = (paisa: number) => {
  const neg = paisa < 0, abs = Math.abs(Math.round(paisa))
  const s = `${Math.floor(abs / 100).toLocaleString('en-IN')}.${String(abs % 100).padStart(2, '0')}`
  return `${neg ? '-' : ''}Tk ${s}`
}
const date = (iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', ...opts })
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' })

const INK = '#13201C', MUTED = '#5E6E68', LINE = '#DCE5E1', BRAND = '#1D9E75', SOFT = '#F3F7F5', BAD = '#C0392B'
const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9.5, color: INK, fontFamily: 'Helvetica' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 14, borderBottom: `1pt solid ${LINE}` },
  logo: { height: 26, marginBottom: 8, objectFit: 'contain', alignSelf: 'flex-start' },
  bname: { fontSize: 14, fontFamily: 'Helvetica-Bold' },
  muted: { color: MUTED },
  title: { fontSize: 9, color: MUTED, letterSpacing: 1.2, textAlign: 'right' },
  ref: { fontSize: 16, fontFamily: 'Helvetica-Bold', textAlign: 'right', marginTop: 2 },
  meta: { flexDirection: 'row', marginTop: 14, marginBottom: 6 },
  metaCol: { flex: 1 },
  k: { color: MUTED, fontSize: 8.5, marginBottom: 2 },
  v: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', marginBottom: 8 },
  h2: { fontSize: 10, fontFamily: 'Helvetica-Bold', marginTop: 14, marginBottom: 6 },
  dayBar: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: SOFT, paddingVertical: 5, paddingHorizontal: 8, marginTop: 6, borderRadius: 3 },
  dayTxt: { fontFamily: 'Helvetica-Bold', fontSize: 9.5 },
  pay: { paddingVertical: 6, paddingHorizontal: 8, borderBottom: `0.5pt solid ${LINE}` },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  sub: { flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 12, marginTop: 2, color: MUTED },
  bold: { fontFamily: 'Helvetica-Bold' },
  total: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingVertical: 8, paddingHorizontal: 8, borderTop: `1.2pt solid ${INK}` },
  totalTxt: { fontSize: 12, fontFamily: 'Helvetica-Bold' },
  th: { flexDirection: 'row', borderBottom: `1pt solid ${LINE}`, paddingVertical: 4, paddingHorizontal: 8, color: MUTED, fontSize: 8.5 },
  td: { flexDirection: 'row', borderBottom: `0.5pt solid ${LINE}`, paddingVertical: 4, paddingHorizontal: 8 },
  c1: { flex: 3 }, c2: { flex: 1.5 }, c3: { flex: 1.2, textAlign: 'right' },
  dueBox: { marginTop: 4, padding: 8, borderRadius: 3, backgroundColor: '#FDF1EF', flexDirection: 'row', justifyContent: 'space-between' },
  okBox: { marginTop: 4, padding: 8, borderRadius: 3, backgroundColor: '#E8F6F0', color: BRAND },
  foot: { position: 'absolute', bottom: 28, left: 36, right: 36, borderTop: `0.5pt solid ${LINE}`, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between', color: MUTED, fontSize: 7.5 },
})

function logo() {
  try { return fs.readFileSync(path.join(process.cwd(), 'public', 'brand', 'logo-horizontal.png')) } catch { return null }
}

function ReceiptDoc({ r }: { r: CombinedReceipt }) {
  const img = logo()
  const byDay = r.days.map((d) => ({ day: d, items: r.payments.filter((p) => p.day === d) }))
  return (
    <Document title={`Receipt ${r.ref} · Flat ${r.flat.number}`} author={r.building.name} creator="Bari Shamlai">
      <Page size="A4" style={s.page}>
        <View style={s.head}>
          <View>
            {img && <Image src={img} style={s.logo} />}
            <Text style={s.bname}>{r.building.name}</Text>
            {r.building.address ? <Text style={s.muted}>{r.building.address}</Text> : null}
          </View>
          <View>
            <Text style={s.title}>MONEY RECEIPT</Text>
            <Text style={s.ref}>{r.ref}</Text>
            <Text style={[s.muted, { textAlign: 'right', marginTop: 2 }]}>Issued {date(r.issuedAt)}</Text>
          </View>
        </View>

        <View style={s.meta}>
          <View style={s.metaCol}><Text style={s.k}>Received from</Text><Text style={s.v}>{r.flat.name ?? '—'}</Text></View>
          <View style={s.metaCol}><Text style={s.k}>Flat</Text><Text style={s.v}>{r.flat.number}</Text></View>
          <View style={s.metaCol}><Text style={s.k}>Payments</Text><Text style={s.v}>{r.payments.length}{r.multipleDays ? ` on ${r.days.length} dates` : ''}</Text></View>
        </View>

        <Text style={s.h2}>Payments received</Text>
        {byDay.map((g) => (
          <View key={g.day} wrap={false}>
            <View style={s.dayBar}>
              <Text style={s.dayTxt}>{date(g.items[0].at, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</Text>
              <Text style={s.dayTxt}>{tk(g.items.reduce((x, p) => x + p.amount, 0))}</Text>
            </View>
            {g.items.map((p) => (
              <View key={p.id} style={s.pay}>
                <View style={s.row}>
                  <Text><Text style={s.bold}>#{p.receiptNo}</Text>  {p.type ? `${p.type} · ` : ''}{p.method}{p.reference ? ` · Ref ${p.reference}` : ''}  <Text style={s.muted}>{time(p.at)}</Text></Text>
                  <Text style={s.bold}>{tk(p.amount)}</Text>
                </View>
                {p.paid.map((a, i) => <View key={i} style={s.sub}><Text>{a.label}</Text><Text>{p.paid.length === 1 && a.amount === p.amount ? '' : tk(a.amount)}</Text></View>)}
                {p.advance > 0 && <View style={s.sub}><Text>Kept as advance{p.type ? ` for ${p.type.toLowerCase()}` : ''}</Text><Text>{tk(p.advance)}</Text></View>}
              </View>
            ))}
          </View>
        ))}
        <View style={s.total}>
          <Text style={s.totalTxt}>Total received</Text>
          <Text style={s.totalTxt}>{tk(r.total)}</Text>
        </View>

        <Text style={s.h2}>Dues for flat {r.flat.number} as of {date(r.issuedAt)}</Text>
        {r.dues.length === 0 ? (
          <Text style={s.okBox}>Nothing is due. Thank you!</Text>
        ) : (
          <View>
            <View style={s.th}><Text style={s.c1}>Bill</Text><Text style={s.c2}>Due date</Text><Text style={s.c3}>Amount</Text><Text style={s.c3}>Paid</Text><Text style={s.c3}>Still due</Text></View>
            {r.dues.map((d, i) => (
              <View key={i} style={s.td} wrap={false}>
                <Text style={s.c1}>{d.label}</Text>
                <View style={s.c2}><Text style={d.overdue ? { color: BAD } : {}}>{date(d.due)}</Text>{d.overdue ? <Text style={{ color: BAD, fontSize: 7.5 }}>overdue</Text> : null}</View>
                <Text style={s.c3}>{tk(d.amount)}</Text>
                <Text style={s.c3}>{d.paid ? tk(d.paid) : '—'}</Text>
                <Text style={[s.c3, s.bold]}>{tk(d.outstanding)}</Text>
              </View>
            ))}
            <View style={s.dueBox}><Text style={[s.bold, { color: BAD }]}>Total still due</Text><Text style={[s.bold, { color: BAD }]}>{tk(r.dueTotal)}</Text></View>
          </View>
        )}

        <View style={s.foot} fixed>
          <Text>Computer-generated receipt — no signature needed. {r.building.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}

export function receiptPdf(r: CombinedReceipt) {
  return renderToBuffer(<ReceiptDoc r={r} />)
}
