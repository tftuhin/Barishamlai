/** Skeleton shaped like a typical page: header, KPI row, two cards. */
export default function DashboardLoading() {
  const bar = (w: string | number, h = 12) => <div className="sk" style={{ width: w, height: h }} />
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="ph"><div className="stack" style={{ gap: 8 }}>{bar(220, 22)}{bar(340)}</div></div>
      <div className="grid g-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="card kpi stack" style={{ gap: 12 }}>{bar('45%')}{bar('70%', 26)}{bar('60%')}</div>)}
      </div>
      <div className="grid g-main mt-16">
        <div className="card stack" style={{ padding: 18, gap: 14, minHeight: 300 }}>{bar('30%', 14)}<div className="sk" style={{ flex: 1, borderRadius: 10 }} /></div>
        <div className="card stack" style={{ padding: 18, gap: 14 }}>{bar('40%', 14)}{[0, 1, 2, 3, 4].map((i) => <div key={i}>{bar('100%', 30)}</div>)}</div>
      </div>
    </div>
  )
}
