'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { useLang } from '@/components/layout/LanguageContext'
import { EASE, Reveal } from './primitives'

/* ── Hero used by every inner page ────────────────────────────────────── */
export function PageHero({ eyebrow, title, lead, children, align = 'center' }: {
  eyebrow: string; title: ReactNode; lead?: ReactNode; children?: ReactNode; align?: 'center' | 'left'
}) {
  return (
    <section className={`page-hero${align === 'left' ? ' left' : ''}`}>
      <div className="hero-bg" aria-hidden>
        <div className="aurora a1" style={{ opacity: 0.4 }} />
        <div className="aurora a2" style={{ opacity: 0.25 }} />
        <div className="hero-grid" />
      </div>
      <div className={align === 'left' ? 'container-narrow' : 'container'} style={{ position: 'relative' }}>
        <motion.span className="eyebrow" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
          {eyebrow}
        </motion.span>
        <motion.h1
          className="display"
          initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 0.9, ease: EASE, delay: 0.08 }}
        >
          {title}
        </motion.h1>
        {lead && (
          <motion.p className="lead" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.2 }}>
            {lead}
          </motion.p>
        )}
        {children}
      </div>
    </section>
  )
}

/* ── Prose helpers ────────────────────────────────────────────────────── */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const text = (n: ReactNode): string => (typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : '')

export function H2({ children }: { children: ReactNode }) {
  return <h2 id={slug(text(children))}>{children}</h2>
}
export function P({ children }: { children: ReactNode }) { return <p>{children}</p> }
export function Li({ children }: { children: ReactNode }) { return <li>{children}</li> }

/* ── Legal page: sticky table of contents with scroll-spy ─────────────── */
export function LegalPage({ title, updated, eyebrow, lead, before, children }: {
  title: string; updated?: string; eyebrow?: string; lead?: string; before?: ReactNode; children: ReactNode
}) {
  const { lang } = useLang()
  const bodyRef = useRef<HTMLDivElement>(null)
  const [toc, setToc] = useState<{ id: string; label: string }[]>([])
  const [active, setActive] = useState('')

  useEffect(() => {
    const heads = Array.from(bodyRef.current?.querySelectorAll('h2[id]') ?? []) as HTMLElement[]
    setToc(heads.map((h) => ({ id: h.id, label: h.textContent ?? '' })))
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id) }),
      { rootMargin: '-110px 0px -65% 0px' },
    )
    heads.forEach((h) => io.observe(h))
    return () => io.disconnect()
  }, [])

  return (
    <PublicLayout>
      <PageHero
        eyebrow={eyebrow ?? (lang === 'bn' ? 'আইনি' : 'Legal')}
        title={title}
        lead={lead ?? (updated ? `${lang === 'bn' ? 'সর্বশেষ হালনাগাদ' : 'Last updated'}: ${updated}` : undefined)}
      />
      {before}
      <section style={{ paddingBottom: 120 }}>
        <div className="container">
          <div className="legal-layout">
            <aside className="legal-toc">
              <h4>{lang === 'bn' ? 'এই পাতায়' : 'On this page'}</h4>
              {toc.map((t) => (
                <a key={t.id} href={`#${t.id}`} className={active === t.id ? 'active' : ''}>{t.label}</a>
              ))}
            </aside>
            <Reveal>
              <div className="prose" ref={bodyRef} style={{ maxWidth: 720 }}>{children}</div>
            </Reveal>
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}
