'use client'
/**
 * Small SVG charts for the dashboard. Thin bars with 4px rounded data ends anchored to the
 * baseline, 2px gaps between adjacent bars, recessive grid, one y-axis, hover tooltip per column,
 * and a legend (identity never by colour alone). Palette validated with the dataviz validator.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { money, pct } from './format'

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(640)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function niceMax(v: number) {
  if (v <= 0) return 1
  const e = Math.pow(10, Math.floor(Math.log10(v)))
  const m = v / e
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e
}

/** Rounded-top bar path: 4px radius on the data end, square at the baseline. */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

interface Series { key: string; label: string; color: string }
interface ColumnChartProps<D> {
  data: D[]
  label: (d: D) => string
  series: Series[]
  value: (d: D, key: string) => number
  /** 'grouped' = side by side; 'overlay' = second series drawn inside the first (part of whole) */
  mode?: 'grouped' | 'overlay'
  height?: number
  tooltip?: (d: D) => ReactNode
  ariaLabel: string
}

export function ColumnChart<D>({ data, label, series, value, mode = 'grouped', height = 230, tooltip, ariaLabel }: ColumnChartProps<D>) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { l: 56, r: 8, t: 10, b: 26 }
  const iw = width - pad.l - pad.r, ih = height - pad.t - pad.b
  const max = niceMax(Math.max(0, ...data.flatMap((d) => series.map((s) => value(d, s.key)))))
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  const slot = iw / Math.max(1, data.length)
  // Thin the x labels when columns get narrow (phones): every 2nd/3rd month instead of an unreadable run.
  const labelEvery = Math.max(1, Math.ceil(30 / Math.max(1, slot)))
  const groupW = Math.min(slot * 0.62, mode === 'grouped' ? 34 : 22)
  const y = (v: number) => pad.t + ih - (v / max) * ih

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setHover(null)}>
      <svg height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} />
            <text className="axis" x={pad.l - 8} y={y(t) + 4} textAnchor="end">{money(t * 100, { compact: true })}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + slot * i + slot / 2
          const on = hover === i
          return (
            <g key={i} opacity={hover == null || on ? 1 : 0.45} style={{ transition: 'opacity .15s' }}>
              {mode === 'grouped'
                ? series.map((s, k) => {
                    const bw = (groupW - 2 * (series.length - 1)) / series.length
                    const x = cx - groupW / 2 + k * (bw + 2)
                    const v = value(d, s.key)
                    return <path key={s.key} d={barPath(x, y(v), bw, pad.t + ih - y(v))} fill={s.color} />
                  })
                : series.map((s) => {
                    const v = value(d, s.key)
                    return <path key={s.key} d={barPath(cx - groupW / 2, y(v), groupW, pad.t + ih - y(v))} fill={s.color} />
                  })}
              {(i % labelEvery === 0 || on) && <text className="axis" x={cx} y={height - 8} textAnchor="middle">{label(d)}</text>}
              <rect x={cx - slot / 2} y={pad.t} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
            </g>
          )
        })}
        <line x1={pad.l} x2={width - pad.r} y1={pad.t + ih} y2={pad.t + ih} stroke="var(--line-2)" />
      </svg>
      {hover != null && tooltip && (
        <div className="tip" style={{ left: Math.min(Math.max(pad.l + slot * hover + slot / 2, 90), width - 90), top: y(Math.max(...series.map((s) => value(data[hover], s.key)))) }}>
          {tooltip(data[hover])}
        </div>
      )}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return <div className="legend">{items.map((i) => <span key={i.label}><i style={{ background: i.color }} />{i.label}</span>)}</div>
}

type Trend = { key: string; label: string; billed: number; settled: number; rate: number | null; operatingIn: number; rentIn: number; spent: number }

export function BilledCollectedChart({ data }: { data: Trend[] }) {
  return (
    <>
      <ColumnChart
        ariaLabel="Billed versus collected, last 12 months"
        data={data} label={(d) => d.label.slice(0, 3)} mode="overlay"
        series={[{ key: 'billed', label: 'Billed', color: 'var(--seq-1)' }, { key: 'settled', label: 'Collected', color: 'var(--seq-4)' }]}
        value={(d, k) => (k === 'billed' ? d.billed : d.settled) / 100}
        tooltip={(d) => (
          <>
            <b>{d.label}</b>
            <div className="r"><span><i className="swatch" style={{ background: 'var(--seq-1)', border: '1px solid var(--seq-2)' }} />Billed</span><span className="money">{money(d.billed)}</span></div>
            <div className="r"><span><i className="swatch" style={{ background: 'var(--seq-4)' }} />Collected</span><span className="money">{money(d.settled)}</span></div>
            <div className="r"><span>Collection rate</span><b className="money" style={{ margin: 0 }}>{pct(d.rate)}</b></div>
          </>
        )}
      />
    </>
  )
}

export function CashFlowChart({ data }: { data: Trend[] }) {
  return (
    <ColumnChart
      ariaLabel="Money in versus money spent, last 12 months"
      data={data} label={(d) => d.label.slice(0, 3)}
      series={[{ key: 'in', label: 'Collected', color: 'var(--series-in)' }, { key: 'out', label: 'Spent', color: 'var(--series-out)' }]}
      value={(d, k) => (k === 'in' ? d.operatingIn : Math.max(0, d.spent)) / 100}
      tooltip={(d) => (
        <>
          <b>{d.label}</b>
          <div className="r"><span><i className="swatch" style={{ background: 'var(--series-in)' }} />Collected (operating)</span><span className="money">{money(d.operatingIn)}</span></div>
          <div className="r"><span><i className="swatch" style={{ background: 'var(--series-out)' }} />Spent</span><span className="money">{money(d.spent)}</span></div>
          <div className="r"><span>Net</span><b className="money" style={{ margin: 0 }}>{money(d.operatingIn - d.spent, { sign: true })}</b></div>
          {d.rentIn > 0 && <div className="r faint"><span>Rent collected for owners</span><span className="money">{money(d.rentIn)}</span></div>}
        </>
      )}
    />
  )
}

/** Horizontal magnitude bars with labels — sequential single hue, darker = older/heavier. */
export function BarList({ items, total }: { items: { label: string; amount: number; color: string; href?: string }[]; total?: number }) {
  const max = Math.max(1, ...items.map((i) => i.amount))
  return (
    <div className="barlist">
      {items.map((i) => {
        const body = (
          <>
            <span className="ink2" style={{ fontSize: 12.5 }}>{i.label}</span>
            <span className="track"><i style={{ width: `${(i.amount / max) * 100}%`, background: i.color }} /></span>
            <span className="money" style={{ fontWeight: 600, minWidth: 84, textAlign: 'right' }}>{money(i.amount)}{total ? <span className="faint" style={{ fontWeight: 400, marginLeft: 6, fontSize: 11.5 }}>{pct(total ? i.amount / total : 0)}</span> : null}</span>
          </>
        )
        return i.href ? <a key={i.label} href={i.href} className="it">{body}</a> : <div key={i.label} className="it">{body}</div>
      })}
    </div>
  )
}
