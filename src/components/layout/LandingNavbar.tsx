'use client'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion'
import { useLang } from '@/components/layout/LanguageContext'
import { useTheme } from '@/components/layout/ThemeContext'
import { APP_URL, MAIN_URL, EASE, I } from '@/components/site/primitives'
import { BrandLogo } from '@/components/ui/BrandLogo'

export function LandingNavbar() {
  const { t, lang, setLang } = useLang()
  const { theme, toggleTheme } = useTheme()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const { scrollY, scrollYProgress } = useScroll()

  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 12))

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [open])

  const links = [
    { href: `${MAIN_URL}/#features`, label: t('landNavFeatures') },
    { href: `${MAIN_URL}/#how`, label: t('landNavHowItWorks') },
    { href: `${MAIN_URL}/#pricing`, label: t('landNavPricing') },
    { href: `${MAIN_URL}/blog`, label: t('blogNavLabel') },
    { href: `${MAIN_URL}/#faq`, label: t('landNavFAQ') },
  ]

  return (
    <>
      <motion.div className="scroll-progress" style={{ scaleX: scrollYProgress }} aria-hidden />

      <div className="nav-wrap">
        <motion.nav
          className={`nav${scrolled || open ? ' scrolled' : ''}`}
          initial={{ y: -24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, ease: EASE }}
          aria-label="Main"
        >
          <a href={`${MAIN_URL}/`} className="nav-brand" onClick={() => setOpen(false)}>
            <BrandLogo height={58} className="nav-logo" />
          </a>

          <div className="nav-links" onMouseLeave={() => setHovered(null)}>
            {links.map((l) => (
              <a key={l.href} href={l.href} className="nav-link" onMouseEnter={() => setHovered(l.href)}>
                {hovered === l.href && (
                  <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />
                )}
                {l.label}
              </a>
            ))}
          </div>

          <div className="nav-actions">
            <button
              className="icon-btn"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              aria-label={lang === 'en' ? 'বাংলায় দেখুন' : 'Switch to English'}
              title={lang === 'en' ? 'বাংলা' : 'English'}
            >
              {lang === 'en' ? 'বাং' : 'EN'}
            </button>
            <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.25 }}
                  style={{ display: 'grid' }}
                >
                  {theme === 'dark' ? <I.Sun /> : <I.Moon />}
                </motion.span>
              </AnimatePresence>
            </button>
            <a href={`${APP_URL}/login`} className="btn btn-ghost btn-sm hide-mobile">{t('landSignIn')}</a>
            <a href={`${APP_URL}/signup`} className="btn btn-primary btn-sm hide-mobile">
              {t('landGetStartedMob')} <I.Arrow size={15} className="arrow" />
            </a>
            <button className="icon-btn nav-burger" onClick={() => setOpen((v) => !v)} aria-label="Menu" aria-expanded={open}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={open ? 'x' : 'm'} initial={{ opacity: 0, rotate: -45 }} animate={{ opacity: 1, rotate: 0 }} exit={{ opacity: 0, rotate: 45 }} transition={{ duration: 0.2 }} style={{ display: 'grid' }}>
                  {open ? <I.X size={20} /> : <I.Menu />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </motion.nav>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            className="mobile-menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
          >
            <motion.nav initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05, delayChildren: 0.05 } } }}>
              {links.map((l) => (
                <motion.a
                  key={l.href}
                  href={l.href}
                  className="mm-link"
                  onClick={() => setOpen(false)}
                  variants={{ hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } }}
                >
                  {l.label}
                </motion.a>
              ))}
            </motion.nav>
            <motion.div className="mm-actions" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.5, ease: EASE }}>
              <a href={`${APP_URL}/login`} className="btn btn-secondary btn-lg">{t('landSignIn')}</a>
              <a href={`${APP_URL}/signup`} className="btn btn-primary btn-lg">{t('landGetStarted')} <I.Arrow className="arrow" /></a>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
