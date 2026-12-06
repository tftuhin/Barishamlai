'use client'
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useLang } from '@/components/layout/LanguageContext'
import type { TranslationKey } from '@/lib/i18n'
import { APP_URL, EASE, I, Reveal, SpotCard, Stagger, StaggerItem } from '../primitives'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { PRICING, TESTIMONIAL_NAMES } from './copy'

/* ── Pricing ──────────────────────────────────────────────────────────── */
const PLANS: { name: string; price: number; feats: TranslationKey[]; featured?: boolean }[] = [
  { name: 'Starter', price: 0, feats: ['landSF1', 'landSF2', 'landSF3', 'landSF4'] },
  { name: 'Basic', price: 200, feats: ['landPF_basic1', 'landPF_basic2', 'landPF_basic3', 'landPF_basic4', 'landPF_basic5'] },
  { name: 'Standard', price: 300, feats: ['landPF_std1', 'landPF_std2', 'landPF_std3', 'landPF_std4', 'landPF_std5'], featured: true },
  { name: 'Pro', price: 400, feats: ['landPF_pro1', 'landPF_pro2', 'landPF_pro3', 'landPF_pro4', 'landPF_pro5'] },
  { name: 'Enterprise', price: 500, feats: ['landPF_ent1', 'landPF_ent2', 'landPF_ent3', 'landPF_ent4', 'landPF_ent5'] },
]

export function Pricing() {
  const { lang, t } = useLang()
  const c = PRICING[lang]
  return (
    <section id="pricing" className="section">
      <div className="container">
        <div className="sec-head center">
          <Reveal><span className="eyebrow">{t('landPricingHeader')}</span></Reveal>
          <Reveal delay={0.05}><h2 className="h-section">{t('landPricingTitle')}</h2></Reveal>
          <Reveal delay={0.1}><p className="lead">{t('landPricingSub')}</p></Reveal>
        </div>

        <Stagger className="pricing">
          {PLANS.map((p, i) => (
            <StaggerItem key={p.name} className={`plan${p.featured ? ' featured' : ''}`}>
              <div className="plan-name">
                {p.name}
                {p.featured && <span className="plan-pop">{t('landPopular')}</span>}
              </div>
              <div className="plan-price">
                {p.price === 0 ? c.free : `৳${p.price}`}
                <small>{p.price === 0 ? c.forever : t('landPerMonth')}</small>
              </div>
              <div className="plan-units">{c.units[i]}</div>
              <ul>
                {p.feats.map((f) => <li key={f}><I.Check size={15} />{t(f)}</li>)}
              </ul>
              <a href={`${APP_URL}/signup`} className={`btn ${p.featured ? 'btn-primary' : 'btn-secondary'}`}>
                {p.price === 0 ? c.ctaFree : `${c.ctaPaid} ${p.name}`}
                <I.Arrow size={15} className="arrow" />
              </a>
            </StaggerItem>
          ))}
        </Stagger>
        <Reveal><p className="pricing-note">{t('landPremiumNote')}</p></Reveal>
      </div>
    </section>
  )
}

/* ── Testimonials ─────────────────────────────────────────────────────── */
export function Testimonials() {
  const { lang, t } = useLang()
  const names = TESTIMONIAL_NAMES[lang]
  return (
    <section className="section" style={{ paddingTop: 48 }}>
      <div className="container">
        <div className="sec-head center">
          <Reveal><span className="eyebrow">{t('landTestHeader')}</span></Reveal>
          <Reveal delay={0.05}><h2 className="h-section">{t('landTestTitle')}</h2></Reveal>
        </div>
        <div className="quotes">
          {[1, 2, 3].map((n, i) => {
            const name = names[i]
            const initials = (lang === 'bn' ? TESTIMONIAL_NAMES.en[i] : name).split(' ').map((s) => s[0]).join('')
            return (
              <Reveal key={n} delay={i * 0.08} style={{ display: 'flex' }}>
                <SpotCard className="quote" style={{ flex: 1 }}>
                  <I.Quote className="quote-mark" />
                  <blockquote>{t(`landTest${n}Quote` as TranslationKey)}</blockquote>
                  <div className="quote-by">
                    <span className="quote-av">{initials}</span>
                    <div>
                      <div className="quote-name">{name}</div>
                      <div className="quote-role">{t(`landTest${n}Role` as TranslationKey)} · {t(`landTest${n}Loc` as TranslationKey)}</div>
                    </div>
                  </div>
                </SpotCard>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

/* ── FAQ ──────────────────────────────────────────────────────────────── */
export function Faq() {
  const { t, lang } = useLang()
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section id="faq" className="section" style={{ paddingTop: 48 }}>
      <div className="container faq-layout">
        <div className="sec-head">
          <Reveal><span className="eyebrow">{t('landFaqHeader')}</span></Reveal>
          <Reveal delay={0.05}><h2 className="h-section">{t('landFaqTitle')}</h2></Reveal>
          <Reveal delay={0.1}>
            <p className="lead">
              {lang === 'bn' ? 'উত্তর খুঁজে পাননি? ' : "Can't find your answer? "}
              <a href="/contact" className="accent" style={{ fontWeight: 600 }}>{t('landFooterContact')} →</a>
            </p>
          </Reveal>
        </div>
        <Reveal className="faq-list" delay={0.1}>
          {[1, 2, 3, 4, 5, 6].map((n, i) => {
            const isOpen = open === i
            return (
              <div key={n} className={`faq-item${isOpen ? ' open' : ''}`}>
                <button className="faq-q" onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen}>
                  <span>{t(`landFaq${n}Q` as TranslationKey)}</span>
                  <span className="faq-icon"><I.Plus size={15} /></span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      className="faq-a"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.4, ease: EASE }}
                    >
                      <p>{t(`landFaq${n}A` as TranslationKey)}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </Reveal>
      </div>
    </section>
  )
}

/* ── Final CTA ────────────────────────────────────────────────────────── */
const BEAMS = [5, 13, 21, 79, 87, 95]

export function FinalCta() {
  const { t } = useLang()
  const [l1, l2] = t('landCtaTitle').split('\n')
  return (
    <section className="section" style={{ paddingTop: 32 }}>
      <div className="container">
        <motion.div
          className="cta-panel"
          initial={{ opacity: 0, y: 40, scale: 0.97 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.9, ease: EASE }}
        >
          <div className="cta-beams" aria-hidden>
            <div className="glow" />
            <div className="grid" />
            {BEAMS.map((left, i) => (
              <span key={left} className="beam" style={{ left: `${left}%`, animationDelay: `${i * 1.1}s` }} />
            ))}
          </div>
          <motion.div
            style={{ display: 'inline-block' }}
            initial={{ scale: 0.6, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={{ once: true }}
            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.2 }}
          >
            <BrandLogo layout="stacked" tone="light" width={280} />
          </motion.div>
          <div style={{ marginTop: 20 }}><span className="eyebrow">{t('landCtaHeader')}</span></div>
          <h2 className="h-section">{l1}<br />{l2}</h2>
          <p className="lead">{t('landCtaSub').replace('\n', ' ')}</p>
          <div className="cta-actions">
            <a href={`${APP_URL}/signup`} className="btn btn-light btn-lg">{t('landCtaCreate')} <I.Arrow className="arrow" /></a>
            <a href={`${APP_URL}/login`} className="btn btn-outline-light btn-lg">{t('landSignIn')}</a>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
