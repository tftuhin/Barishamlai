'use client'
import { useEffect, useRef, useState } from 'react'
import { motion, useInView } from 'framer-motion'
import { useLang } from '@/components/layout/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'
import { CountUp, EASE, I, Reveal, SpotCard } from '../primitives'
import { FEATURES } from './copy'

type FC = (typeof FEATURES)['en']

/* ── Floor map: dues get paid off live ────────────────────────────────── */
const FLOORS = ['6F', '5F', '4F', '3F', '2F']
const INITIAL: string[] = [
  'paid', 'due', 'paid', 'paid', '',
  'paid', 'paid', 'due', 'paid', 'paid',
  'due', 'paid', 'paid', '', 'due',
  'paid', 'paid', 'due', 'paid', 'paid',
  'paid', 'due', 'paid', 'paid', 'paid',
]
function MapVisual({ c }: { c: FC }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { margin: '-80px' })
  const [cells, setCells] = useState(INITIAL)
  useEffect(() => {
    if (!inView) return
    const id = setInterval(() => {
      setCells((prev) => {
        const dues = prev.map((s, i) => (s === 'due' ? i : -1)).filter((i) => i >= 0)
        if (dues.length === 0) return INITIAL
        const next = [...prev]
        next[dues[Math.floor(Math.random() * dues.length)]] = 'paid'
        return next
      })
    }, 1300)
    return () => clearInterval(id)
  }, [inView])
  return (
    <div className="v-map" ref={ref}>
      {FLOORS.map((f, r) => (
        <div className="v-map-row" key={f}>
          <span className="fl">{f}</span>
          {cells.slice(r * 5, r * 5 + 5).map((s, i) => (
            <motion.div
              key={i}
              className={`v-cell ${s}`}
              animate={s === 'paid' ? { scale: [1, 1.12, 1] } : { scale: 1 }}
              transition={{ duration: 0.4 }}
            >
              {String.fromCharCode(65 + i)}
            </motion.div>
          ))}
        </div>
      ))}
      <div className="v-legend">
        <span><i style={{ background: 'var(--brand)' }} />{c.legend[0]}</span>
        <span><i style={{ background: 'var(--danger)' }} />{c.legend[1]}</span>
        <span><i style={{ background: 'var(--line-2)' }} />{c.legend[2]}</span>
      </div>
    </div>
  )
}

/* ── Meter split ──────────────────────────────────────────────────────── */
const SPLIT = [['1A', 38, 1206], ['2B', 61, 1937], ['3C', 24, 762], ['4A', 52, 1651], ['5B', 45, 1428]] as const
function SplitVisual({ c }: { c: FC }) {
  const total = SPLIT.reduce((s, r) => s + r[2], 0)
  return (
    <div className="v-split">
      <div className="v-split-total">
        <span>{c.splitTitle}</span>
        <span>৳<CountUp to={total} /></span>
      </div>
      {SPLIT.map(([u, pct, amt], i) => (
        <div className="v-split-row" key={u}>
          <span className="u">{u}</span>
          <span className="bar">
            <motion.i
              initial={{ width: 0 }}
              whileInView={{ width: `${pct}%` }}
              viewport={{ once: true }}
              transition={{ duration: 1.1, ease: EASE, delay: 0.2 + i * 0.1 }}
            />
          </span>
          <span className="amt">৳{amt.toLocaleString('en-US')}</span>
        </div>
      ))}
      <motion.span
        className="v-split-check"
        initial={{ opacity: 0, y: 6 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ delay: 1.1, duration: 0.5 }}
      >
        <I.Check size={13} /> {c.splitCheck}
      </motion.span>
    </div>
  )
}

/* ── Bills ────────────────────────────────────────────────────────────── */
const BILLS = [['Flat 1A · Rent', '৳14,500'], ['Flat 1B · Rent', '৳14,500'], ['Flat 2A · Service', '৳1,500'], ['Flat 2B · Gas', '৳524']]
function BillsVisual({ c }: { c: FC }) {
  return (
    <div className="v-bills">
      {BILLS.map(([n, a], i) => (
        <motion.div
          className="v-bill"
          key={n}
          initial={{ opacity: 0, y: 14, scale: 0.97 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.15 + i * 0.12 }}
        >
          <span className="dot" /><span className="nm">{n}</span><span className="am">{a}</span>
        </motion.div>
      ))}
      <motion.div
        className="v-bill-btn"
        animate={{ boxShadow: ['0 0 0 0 rgba(29,158,117,0.45)', '0 0 0 10px rgba(29,158,117,0)'] }}
        transition={{ duration: 1.8, repeat: Infinity }}
      >
        <I.Zap size={14} /> {c.genBills}
      </motion.div>
    </div>
  )
}

/* ── Receipt with stamp ───────────────────────────────────────────────── */
function ReceiptVisual() {
  const lines = [['Rent · Flat 4B', '৳18,000'], ['Service charge', '৳1,500'], ['Gas · 28 m³', '৳612']]
  return (
    <div className="v-receipt">
      <div className="rh"><span>RECEIPT</span><span>#2384</span></div>
      <div style={{ fontWeight: 700, fontSize: 14, margin: '6px 0 10px' }}>Octova Tower</div>
      {lines.map(([l, a], i) => (
        <motion.div
          className="rl" key={l}
          initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}
          transition={{ delay: 0.2 + i * 0.15 }}
        >
          <span>{l}</span><span>{a}</span>
        </motion.div>
      ))}
      <div className="rt"><span>Total</span><span>৳20,112</span></div>
      <motion.div
        className="v-stamp"
        initial={{ opacity: 0, scale: 2.4, rotate: -30 }}
        whileInView={{ opacity: 1, scale: 1, rotate: -12 }}
        viewport={{ once: true }}
        transition={{ type: 'spring', stiffness: 380, damping: 16, delay: 0.85 }}
      >
        PAID
      </motion.div>
    </div>
  )
}

/* ── Announcements ────────────────────────────────────────────────────── */
function AnnVisual({ c }: { c: FC }) {
  return (
    <div className="v-ann">
      {[c.annMsg, c.annMsg2].map((m, i) => (
        <motion.div
          key={m}
          className="v-ann-bubble"
          initial={{ opacity: 0, y: 12, scale: 0.95 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.2 + i * 0.5 }}
          style={{ transformOrigin: 'bottom left' }}
        >
          {m}
        </motion.div>
      ))}
      <motion.div
        className="v-ann-meta"
        initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 1.1 }}
      >
        <span className="v-avatars">
          {['#5DCAA5', '#1D9E75', '#0F6E56', '#9FE1CB'].map((bg) => <i key={bg} style={{ background: bg }} />)}
        </span>
        <span>{c.annSeen}</span>
      </motion.div>
    </div>
  )
}

/* ── Report chart ─────────────────────────────────────────────────────── */
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const INC = [62, 70, 68, 75, 72, 80, 78, 84, 88, 86, 92, 96]
const EXP = [30, 34, 28, 40, 31, 36, 33, 38, 35, 42, 37, 39]
function ReportVisual({ c }: { c: FC }) {
  return (
    <div className="v-report">
      <div className="v-report-head">
        <div className="v-report-kpi"><div className="k">{c.reportKpis[0]}</div><div className="v">৳<CountUp to={482500} /></div></div>
        <div className="v-report-kpi"><div className="k">{c.reportKpis[1]}</div><div className="v">৳<CountUp to={176300} /></div></div>
        <div className="v-report-kpi"><div className="k">{c.reportKpis[2]}</div><div className="v pos">+৳<CountUp to={306200} /></div></div>
      </div>
      <div className="v-bars">
        {MONTHS.map((m, i) => (
          <div className="b" key={i}>
            <div className="pair">
              <motion.i
                style={{ height: `${INC[i]}%` }}
                initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }}
                transition={{ duration: 0.9, ease: EASE, delay: 0.1 + i * 0.05 }}
              />
              <motion.i
                className="ex"
                style={{ height: `${EXP[i]}%` }}
                initial={{ scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }}
                transition={{ duration: 0.9, ease: EASE, delay: 0.15 + i * 0.05 }}
              />
            </div>
            <span>{m}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── Section ──────────────────────────────────────────────────────────── */
export function Features() {
  const { lang, t } = useLang()
  const c = FEATURES[lang]
  // [i18n feature index, tag index, span, visual]
  const items: [number, number, string, JSX.Element][] = [
    [1, 0, 'span-3', <MapVisual key="m" c={c} />],
    [4, 1, 'span-3', <SplitVisual key="s" c={c} />],
    [2, 2, 'span-2', <BillsVisual key="b" c={c} />],
    [3, 3, 'span-2', <ReceiptVisual key="r" />],
    [5, 4, 'span-2', <AnnVisual key="a" c={c} />],
  ]

  return (
    <section id="features" className="section">
      <div className="container">
        <div className="sec-head">
          <Reveal><span className="eyebrow">{t('landFeatHeader')}</span></Reveal>
          <Reveal delay={0.05}><h2 className="h-section">{t('landFeatTitle')}</h2></Reveal>
          <Reveal delay={0.1}><p className="lead">{c.lead}</p></Reveal>
        </div>

        <div className="bento">
          {items.map(([n, tag, span, visual], i) => (
            <Reveal key={n} className={span} delay={(i % 3) * 0.08} style={{ display: 'flex' }}>
              <SpotCard className="feat" style={{ flex: 1 }}>
                <div className="feat-visual">{visual}</div>
                <div className="feat-copy">
                  <div className="feat-tag">{c.tags[tag]}</div>
                  <h3 className="h-card">{t(`landFeat${n}Title` as TranslationKey)}</h3>
                  <p>{t(`landFeat${n}Desc` as TranslationKey)}</p>
                </div>
              </SpotCard>
            </Reveal>
          ))}
          <Reveal className="span-6" style={{ display: 'flex' }}>
            <SpotCard className="feat feat-wide" style={{ flex: 1 }}>
              <div className="feat-copy">
                <div className="feat-tag">{c.tags[5]}</div>
                <h3 className="h-card" style={{ fontSize: '1.5rem' }}>{t('landFeat6Title')}</h3>
                <p>{t('landFeat6Desc')}</p>
              </div>
              <div className="feat-visual"><ReportVisual c={c} /></div>
            </SpotCard>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
