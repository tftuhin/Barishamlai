'use client'
import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { motion, useInView, animate, type Variants } from 'framer-motion'

export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? ''
export const MAIN_URL = process.env.NEXT_PUBLIC_MAIN_URL ?? ''

export const EASE = [0.16, 1, 0.3, 1] as const

/* ── Reveal on scroll ─────────────────────────────────────────────────── */
export function Reveal({
  children, delay = 0, y = 24, className, style, as = 'div',
}: {
  children: ReactNode; delay?: number; y?: number; className?: string; style?: CSSProperties; as?: 'div' | 'section' | 'li' | 'span'
}) {
  const Comp = motion[as]
  return (
    <Comp
      className={className}
      style={style}
      initial={{ opacity: 0, y, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '0px 0px -80px 0px' }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </Comp>
  )
}

const staggerParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
}
export const staggerChild: Variants = {
  hidden: { opacity: 0, y: 28, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.75, ease: EASE } },
}

export function Stagger({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <motion.div
      className={className}
      style={style}
      variants={staggerParent}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: '0px 0px -80px 0px' }}
    >
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <motion.div className={className} style={style} variants={staggerChild}>{children}</motion.div>
}

/* ── Count up ─────────────────────────────────────────────────────────── */
export function CountUp({ to, duration = 1.8, format }: { to: number; duration?: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  const [val, setVal] = useState(0)
  useEffect(() => {
    if (!inView) return
    const controls = animate(0, to, { duration, ease: EASE, onUpdate: (v) => setVal(v) })
    return () => controls.stop()
  }, [inView, to, duration])
  return <span ref={ref}>{format ? format(val) : Math.round(val).toLocaleString('en-US')}</span>
}

/* ── Spotlight card (mouse-follow glow + border) ──────────────────────── */
export function SpotCard({ children, className = '', style, as = 'div' }: { children: ReactNode; className?: string; style?: CSSProperties; as?: 'div' | 'article' }) {
  const ref = useRef<HTMLDivElement>(null)
  const onMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${e.clientX - r.left}px`)
    el.style.setProperty('--my', `${e.clientY - r.top}px`)
  }
  const Comp = as
  return (
    <Comp ref={ref as never} className={`spot-card ${className}`} style={style} onMouseMove={onMove}>
      {children}
    </Comp>
  )
}

/* ── Icons (stroke, 1.75) ─────────────────────────────────────────────── */
type IconProps = { size?: number; className?: string; style?: CSSProperties }
const base = (size: number) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
})
export const I = {
  Arrow: ({ size = 16, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
  ArrowLeft: ({ size = 16, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M19 12H5M11 18l-6-6 6-6" /></svg>,
  Check: ({ size = 16, ...p }: IconProps) => <svg {...base(size)} strokeWidth={2.2} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  X: ({ size = 16, ...p }: IconProps) => <svg {...base(size)} strokeWidth={2.2} {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  Plus: ({ size = 16, ...p }: IconProps) => <svg {...base(size)} strokeWidth={2} {...p}><path d="M12 5v14M5 12h14" /></svg>,
  Menu: ({ size = 20, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M4 7h16M4 12h16M4 17h16" /></svg>,
  Sun: ({ size = 17, ...p }: IconProps) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  Moon: ({ size = 17, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" /></svg>,
  Lock: ({ size = 13, ...p }: IconProps) => <svg {...base(size)} {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 018 0v4" /></svg>,
  Building: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M4 21V5a2 2 0 012-2h8a2 2 0 012 2v16M16 9h2a2 2 0 012 2v10M3 21h18M8 7h4M8 11h4M8 15h4" /></svg>,
  Receipt: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>,
  Flame: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M12 22c4 0 7-2.7 7-7 0-3.5-2.5-6-4-8-.5 2-1.5 3-3 3 0-3-1-5.5-3-8-1 4-5 6.5-5 13 0 4.3 3 7 8 7z" /></svg>,
  Drop: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M12 3s7 7.5 7 12a7 7 0 01-14 0c0-4.5 7-12 7-12z" /></svg>,
  Grid: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>,
  Megaphone: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M3 11v2a1 1 0 001 1h3l6 4V6L7 10H4a1 1 0 00-1 1zM17 8a5 5 0 010 8" /></svg>,
  Chart: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M3 3v18h18M8 16v-5M13 16V8M18 16v-3" /></svg>,
  Wallet: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M20 7H5a2 2 0 010-4h13v4M3 5v14a2 2 0 002 2h15V7" /><circle cx="16" cy="14" r="1.2" fill="currentColor" /></svg>,
  Shield: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" /></svg>,
  Trash: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13a1 1 0 001 1h10a1 1 0 001-1l1-13M9 7V4h6v3" /></svg>,
  Users: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M21.5 20a6.5 6.5 0 00-4-6" /></svg>,
  Key: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3M15 8l2 2" /></svg>,
  User: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0116 0" /></svg>,
  Mail: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>,
  Pin: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M12 21s-7-6-7-12a7 7 0 0114 0c0 6-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></svg>,
  Clock: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  Zap: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg>,
  Heart: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M12 20s-8-4.5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 9c0 6.5-8 11-8 11z" /></svg>,
  Globe: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18" /></svg>,
  Refresh: ({ size = 18, ...p }: IconProps) => <svg {...base(size)} {...p}><path d="M20 11a8 8 0 00-14.9-3M4 4v4h4M4 13a8 8 0 0014.9 3M20 20v-4h-4" /></svg>,
  Quote: ({ size = 28, ...p }: IconProps) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}><path d="M9.5 6C6 7.3 4 10 4 13.5V18h5.5v-5.5H7c0-2 1.2-3.6 3.2-4.3L9.5 6zm9 0C15 7.3 13 10 13 13.5V18h5.5v-5.5H16c0-2 1.2-3.6 3.2-4.3L18.5 6z" /></svg>,
}
