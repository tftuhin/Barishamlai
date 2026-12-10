'use client'
import { useEffect } from 'react'
import { MotionConfig } from 'framer-motion'
import { LandingNavbar } from '@/components/layout/LandingNavbar'
import { LandingFooter } from '@/components/layout/LandingFooter'
import { WhatsAppChat } from '@/components/layout/WhatsAppChat'
import { useLang } from '@/components/layout/LanguageContext'

/** Shell for every public marketing page: nav, footer, scoped design system. */
export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { lang } = useLang()

  // Smooth anchor scrolling on the marketing site only (dashboard unaffected).
  useEffect(() => {
    const html = document.documentElement
    const prev = html.style.scrollBehavior
    html.style.scrollBehavior = 'smooth'
    html.style.scrollPaddingTop = '96px'
    return () => { html.style.scrollBehavior = prev; html.style.scrollPaddingTop = '' }
  }, [])

  return (
    <MotionConfig reducedMotion="user">
      <div className={`site${lang === 'bn' ? ' lang-bn' : ''}`}>
        <LandingNavbar />
        <main>{children}</main>
        <LandingFooter />
        <WhatsAppChat />
      </div>
    </MotionConfig>
  )
}
