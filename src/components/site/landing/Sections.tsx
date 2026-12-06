'use client'
import { motion } from 'framer-motion'
import { useLang } from '@/components/layout/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'
import { CountUp, EASE, I, Reveal, Stagger, StaggerItem } from '../primitives'
import { COMPARE, MARQUEE, STATS } from './copy'

/* ── Module marquee ───────────────────────────────────────────────────── */
const M_ICONS = [I.Building, I.Wallet, I.Flame, I.Drop, I.Trash, I.Shield, I.Chart, I.Receipt, I.Chart, I.Megaphone, I.Grid, I.Wallet]

export function Marquee() {
  const { lang } = useLang()
  const c = MARQUEE[lang]
  const row = c.items.map((label, i) => {
    const Icon = M_ICONS[i % M_ICONS.length]
    return <span className="m-chip" key={label}><Icon size={16} />{label}</span>
  })
  return (
    <div className="marquee-wrap">
      <Reveal><p className="marquee-label">{c.label}</p></Reveal>
      <div className="marquee" aria-label={c.items.join(', ')}>
        <div className="marquee-track">{row}</div>
        <div className="marquee-track" aria-hidden>{row}</div>
      </div>
    </div>
  )
}

/* ── Stats ────────────────────────────────────────────────────────────── */
export function Stats() {
  const { lang } = useLang()
  return (
    <section className="section-tight">
      <div className="container">
        <Stagger className="stats">
          {STATS[lang].map((s) => (
            <StaggerItem className="stat" key={s.lbl}>
              <div className="stat-num"><CountUp to={s.val} /><small>{s.suf}</small></div>
              <div className="stat-lbl">{s.lbl}</div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  )
}

/* ── Before / after ───────────────────────────────────────────────────── */
export function Compare() {
  const { lang, t } = useLang()
  const c = COMPARE[lang]
  const pains = [1, 2, 3, 4, 5, 6].map((n) => [
    t(`landPain${n}Title` as TranslationKey),
    t(`landPain${n}Desc` as TranslationKey),
  ])

  const list = (items: string[][], fresh: boolean) => (
    <ul className="compare-list">
      {items.map(([title, body], i) => (
        <motion.li
          key={title}
          className="compare-item"
          initial={{ opacity: 0, x: fresh ? 16 : -16 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.6, ease: EASE, delay: i * 0.07 + (fresh ? 0.25 : 0) }}
        >
          <span className="ci-icon">{fresh ? <I.Check size={14} /> : <I.X size={13} />}</span>
          <div>
            <div className="ci-title">{title}</div>
            <div className="ci-body">{body}</div>
          </div>
        </motion.li>
      ))}
    </ul>
  )

  return (
    <section className="section">
      <div className="container">
        <div className="sec-head center">
          <Reveal><span className="eyebrow">{t('landPainHeader')}</span></Reveal>
          <Reveal delay={0.05}><h2 className="h-section">{t('landPainTitle')}</h2></Reveal>
          <Reveal delay={0.1}><p className="lead">{c.lead}</p></Reveal>
        </div>
        <div className="compare">
          <Reveal className="compare-col compare-old">
            <div className="compare-head"><I.X size={14} />{c.oldLabel}</div>
            {list(pains, false)}
          </Reveal>
          <Reveal className="compare-col compare-new" delay={0.12}>
            <div className="compare-head"><I.Check size={14} />{c.newLabel}</div>
            {list(c.fixes, true)}
          </Reveal>
        </div>
      </div>
    </section>
  )
}
