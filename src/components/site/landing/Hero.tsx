'use client'
import { useRef } from 'react'
import Image from 'next/image'
import { motion, useScroll, useSpring, useTransform } from 'framer-motion'
import { useLang } from '@/components/layout/LanguageContext'
import { APP_URL, EASE, I } from '../primitives'
import { HERO } from './copy'

const TOAST_ICON = [
  { bg: 'linear-gradient(135deg,#5DCAA5,#1D9E75)', icon: <I.Wallet size={17} /> },
  { bg: 'linear-gradient(135deg,#1D9E75,#085041)', icon: <I.Receipt size={17} /> },
  { bg: 'linear-gradient(135deg,#9FE1CB,#0F6E56)', icon: <I.Drop size={17} /> },
]

export function Hero() {
  const { lang, t } = useLang()
  const c = HERO[lang]
  const showcaseRef = useRef<HTMLDivElement>(null)

  // Scroll-linked 3D: the product frame tilts back and straightens as you scroll.
  const { scrollYProgress } = useScroll({ target: showcaseRef, offset: ['start end', 'start 0.25'] })
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4 })
  const rotateX = useTransform(p, [0, 1], [22, 0])
  const scale = useTransform(p, [0, 1], [0.9, 1])
  const y = useTransform(p, [0, 1], [40, 0])

  let wordIndex = 0

  return (
    <section className="hero">
      <div className="hero-bg" aria-hidden>
        <div className="aurora a1" />
        <div className="aurora a2" />
        <div className="aurora a3" />
        <div className="hero-grid" />
      </div>

      <div className="container hero-inner">
        {/* The hero text uses CSS animation (class "hi") instead of JS-driven motion, so it is visible
            in the server-rendered HTML and paints at once instead of waiting for the app to start. */}
        <a href="#features" className="hero-badge hi" style={{ '--d': '0.05s' } as React.CSSProperties}>
          <span className="tag">{c.badgeTag}</span>
          <span className="hero-badge-text">{c.badge}</span>
          <I.Arrow size={14} className="hero-badge-arrow" />
        </a>

        <h1 className="display" key={lang}>
          {c.lines.map(([line, accent], li) => (
            <span className={`line${accent ? ' accent' : ''}`} key={li}>
              {line.split(' ').map((w, wi, arr) => {
                const d = 0.08 + wordIndex++ * 0.04
                return (
                  <span key={wi} className="word hi" style={{ '--d': `${d}s` } as React.CSSProperties}>
                    {w}{wi < arr.length - 1 ? ' ' : ''}
                  </span>
                )
              })}
            </span>
          ))}
        </h1>

        <p className="lead hi" style={{ '--d': '0.3s' } as React.CSSProperties}>{t('landHeroSub')}</p>

        <div className="hero-ctas hi" style={{ '--d': '0.4s' } as React.CSSProperties}>
          <a href={`${APP_URL}/signup`} className="btn btn-primary btn-lg">
            {c.cta} <I.Arrow className="arrow" />
          </a>
          <a href="#how" className="btn btn-secondary btn-lg">{t('landSeeHow')}</a>
        </div>

        <div className="hero-trust hi" style={{ '--d': '0.5s' } as React.CSSProperties}>
          {[t('landTrustCard'), t('landTrustSetup'), t('landTrustBD')].map((m) => (
            <span key={m}><I.Check size={15} />{m}</span>
          ))}
        </div>
      </div>

      <div ref={showcaseRef} className="showcase hi" style={{ '--d': '0.3s' } as React.CSSProperties}>
        <div className="showcase-glow" aria-hidden />
        {/* One frame per device class; CSS shows only the one that matches the visitor's screen
            (phone ≤ 640px, tablet ≤ 1024px, browser window above). Images are lazy so hidden
            frames never download their screenshot. */}
        <motion.div className="device-stage" style={{ rotateX, scale, y }}>
          <div className="browser device-desktop">
            <div className="browser-bar">
              <div className="browser-dots"><i /><i /><i /></div>
              <div className="browser-url"><I.Lock />{c.url}</div>
              <div style={{ width: 47 }} />
            </div>
            <div className="browser-screen">
              <Image src="/assets/screen-laptop.jpeg" width={1600} height={761} sizes="(max-width: 1120px) 100vw, 1120px" alt="Bari Shamlai dashboard: units, collections, pending bills and fund balances" />
            </div>
          </div>
          <div className="tablet device-tablet">
            <div className="tablet-screen">
              <Image src="/assets/screen-tablet.jpeg" width={1464} height={1340} sizes="720px" alt="Bari Shamlai dashboard on a tablet" />
            </div>
          </div>
          <div className="phone device-phone">
            <span className="phone-island" aria-hidden />
            <div className="phone-screen">
              <Image src="/assets/screen-mobile.jpeg" width={720} height={1458} sizes="320px" alt="Bari Shamlai dashboard on a phone" />
            </div>
          </div>
        </motion.div>

        {c.toasts.map((toast, i) => (
          <motion.div
            key={`${lang}-${i}`}
            className={`toast t${i + 1}`}
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={{ opacity: 1, y: [0, -8, 0], scale: 1 }}
            transition={{
              opacity: { duration: 0.6, delay: 1.5 + i * 0.35 },
              scale: { duration: 0.6, ease: EASE, delay: 1.5 + i * 0.35 },
              y: { duration: 5 + i, repeat: Infinity, ease: 'easeInOut', delay: 2 + i * 0.35 },
            }}
          >
            <span className="t-icon" style={{ background: TOAST_ICON[i].bg }}>{TOAST_ICON[i].icon}</span>
            <span>
              <div className="t-title">{toast.title}</div>
              <div className="t-sub">{toast.sub}</div>
            </span>
            {toast.amt && <span className="t-amt">{toast.amt}</span>}
          </motion.div>
        ))}
        <div className="showcase-fade" aria-hidden />
      </div>
    </section>
  )
}
