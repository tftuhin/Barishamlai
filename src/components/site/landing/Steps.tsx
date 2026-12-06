'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useInView, useScroll, useSpring } from 'framer-motion'
import { useLang } from '@/components/layout/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'
import { APP_URL, EASE, I, Reveal } from '../primitives'
import { ROLES, STEPS } from './copy'

/* ── How it works ─────────────────────────────────────────────────────── */
export function Steps() {
  const { lang, t } = useLang()
  const c = STEPS[lang]
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.7', 'end 0.6'] })
  const fill = useSpring(scrollYProgress, { stiffness: 90, damping: 24 })

  return (
    <section id="how" className="section">
      <div className="container steps-layout">
        <div className="steps-sticky">
          <div className="sec-head" style={{ marginBottom: 32 }}>
            <Reveal><span className="eyebrow">{t('landHowHeader')}</span></Reveal>
            <Reveal delay={0.05}><h2 className="h-section">{t('landHowTitle')}</h2></Reveal>
            <Reveal delay={0.1}><p className="lead">{c.lead}</p></Reveal>
          </div>
          <Reveal delay={0.15}>
            <a href={`${APP_URL}/signup`} className="btn btn-primary">
              {t('landGetStarted')} <I.Arrow className="arrow" />
            </a>
          </Reveal>
        </div>

        <div className="steps" ref={ref}>
          <div className="steps-rail" aria-hidden><motion.i style={{ scaleY: fill }} /></div>
          {[1, 2, 3].map((n, i) => (
            <Reveal key={n} className="step" delay={i * 0.06}>
              <span className="step-num">0{n}</span>
              <h3 className="h-card">{t(`landStep${n}Title` as TranslationKey)}</h3>
              <p>{t(`landStep${n}Desc` as TranslationKey)}</p>
              <div className="step-meta">
                {c.chips[i].map((chip) => <span key={chip}>{chip}</span>)}
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ── Roles: admin / owner / tenant ────────────────────────────────────── */
const ROLE_ICONS = [I.Key, I.Building, I.User]
const CYCLE_MS = 6000

export function Roles() {
  const { lang } = useLang()
  const c = ROLES[lang]
  const [active, setActive] = useState(0)
  const [auto, setAuto] = useState(true)
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { margin: '-120px' })

  useEffect(() => {
    if (!auto || !inView) return
    const id = setTimeout(() => setActive((a) => (a + 1) % c.panels.length), CYCLE_MS)
    return () => clearTimeout(id)
  }, [active, auto, inView, c.panels.length])

  const panel = c.panels[active]

  return (
    <section className="section dark-band" ref={ref}>
      <div className="dark-band-bg" aria-hidden />
      <div className="dark-band-grid" aria-hidden />
      <div className="container" style={{ position: 'relative' }}>
        <div className="sec-head center">
          <Reveal><span className="eyebrow">{c.eyebrow}</span></Reveal>
          <Reveal delay={0.05}><h2 className="h-section">{c.title}</h2></Reveal>
          <Reveal delay={0.1}><p className="lead">{c.lead}</p></Reveal>
        </div>

        <div className="roles">
          <div className="role-tabs" role="tablist">
            {c.panels.map((p, i) => {
              const Icon = ROLE_ICONS[i]
              const on = i === active
              return (
                <button
                  key={p.tab}
                  role="tab"
                  aria-selected={on}
                  className="role-tab"
                  onClick={() => { setActive(i); setAuto(false) }}
                >
                  {on && <motion.span layoutId="role-bg" className="rt-bg" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
                  <div className="rt-title"><Icon size={17} />{p.tab}</div>
                  <div className="rt-desc">{p.desc}</div>
                  <div className="rt-bar">
                    {on && auto && inView && (
                      <motion.i
                        key={`${active}-${lang}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: CYCLE_MS / 1000, ease: 'linear' }}
                      />
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          <Reveal className="role-panel" delay={0.1}>
            <AnimatePresence mode="wait">
              <motion.div
                key={`${active}-${lang}`}
                initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
                transition={{ duration: 0.45, ease: EASE }}
              >
                <div className="rp-head">
                  <div>
                    <div className="rp-title">{panel.title}</div>
                    <div className="rp-sub">{panel.sub}</div>
                  </div>
                  <span className="rp-chip">{panel.chip}</span>
                </div>
                <div className="rp-grid">
                  {panel.kpis.map((k) => (
                    <div className="rp-kpi" key={k.k}>
                      <div className="k">{k.k}</div>
                      <div className={`v${k.tone ? ` ${k.tone}` : ''}`}>{k.v}</div>
                    </div>
                  ))}
                </div>
                <div className="rp-list">
                  {panel.rows.map((r, i) => (
                    <motion.div
                      className="rp-row"
                      key={r.n}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.15 + i * 0.07, duration: 0.4, ease: EASE }}
                    >
                      <span className="n">{r.n}</span>
                      <span className="a">{r.a}</span>
                      <span className={`badge ${r.s}`}>{c.status[r.s]}</span>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
