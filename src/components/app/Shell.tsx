'use client'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { AnimatePresence, motion } from 'framer-motion'
import { useTheme } from '@/components/layout/ThemeContext'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { Ic } from './icons'
import { Modal, ToastProvider } from './ui'

export interface ShellUser { name: string; email: string; role: string; avatar?: string | null }
export interface ShellFlat { id: string; number: string; who: string | null }

type NavItem = { href: string; label: string; icon: keyof typeof Ic; badge?: string | number | null; exact?: boolean }

const ROLE_LABEL: Record<string, string> = { ADMIN: 'Admin', PRESIDENT: 'President', SECRETARY: 'Secretary', MEMBER: 'Committee', OWNER: 'Owner', TENANT: 'Tenant' }

export function navFor(role: string, badges: { close?: number; dues?: number } = {}): { label: string; items: NavItem[] }[] {
  const committee = ['ADMIN', 'PRESIDENT', 'SECRETARY', 'MEMBER'].includes(role)
  if (!committee) {
    return [
      { label: 'My home', items: [
        { href: '/dashboard', label: 'Overview', icon: 'Home', exact: true },
        { href: '/dashboard/statement', label: 'Statement', icon: 'Receipt' },
        { href: '/dashboard/notices', label: 'Notices', icon: 'Megaphone' },
      ] },
      { label: 'Account', items: [{ href: '/dashboard/profile', label: 'Profile', icon: 'User' }] },
    ]
  }
  return [
    { label: 'Overview', items: [{ href: '/dashboard', label: 'Dashboard', icon: 'Gauge', exact: true }] },
    { label: 'Monthly cycle', items: [
      { href: '/dashboard/close', label: 'Run the month', icon: 'CalendarCheck', badge: badges.close || null },
      { href: '/dashboard/receivables', label: 'Bills', icon: 'Inbox', badge: badges.dues || null },
      { href: '/dashboard/receipts', label: 'Receipts', icon: 'Receipt' },
      { href: '/dashboard/expenses', label: 'Expenses', icon: 'Out' },
    ] },
    { label: 'Money', items: [
      { href: '/dashboard/funds', label: 'Funds & ledger', icon: 'Wallet' },
      { href: '/dashboard/reports', label: 'Reports', icon: 'Chart' },
      { href: '/dashboard/log', label: 'Activity log', icon: 'Clock' },
    ] },
    { label: 'Building', items: [
      { href: '/dashboard/flats', label: 'Flats & residents', icon: 'Grid' },
      { href: '/dashboard/notices', label: 'Notices', icon: 'Megaphone' },
      ...(role === 'ADMIN' ? [{ href: '/dashboard/settings', label: 'Settings', icon: 'Settings' as const }] : []),
    ] },
  ]
}

function BuildingSwitcher({ name }: { name: string }) {
  const { update } = useSession()
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<{ id: string; name: string }[]>([])
  useEffect(() => {
    fetch('/api/properties').then((r) => (r.ok ? r.json() : null)).then((d) => d && setList(d.properties ?? [])).catch(() => {})
  }, [])
  const multi = list.length > 1
  return (
    <>
      <button className="bld-switch" onClick={() => multi && setOpen((o) => !o)} aria-expanded={open} disabled={!multi} style={{ cursor: multi ? 'pointer' : 'default' }}>
        <span className="av">{name.slice(0, 1).toUpperCase()}</span>
        <span className="t">{name}<small>{multi ? `${list.length} properties` : 'Your building'}</small></span>
        {multi && <Ic.ChevronDown size={14} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="bld-menu" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            {list.map((b) => (
              <button key={b.id} className={b.name === name ? 'on' : ''} onClick={async () => { await update({ switchBuildingId: b.id }); window.location.href = '/dashboard' }}>
                <Ic.Building size={15} />{b.name}{b.name === name && <Ic.Check size={14} style={{ marginLeft: 'auto' }} />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

function CommandPalette({ open, onClose, nav, flats }: { open: boolean; onClose: () => void; nav: NavItem[]; flats: ShellFlat[] }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  useEffect(() => { if (open) { setQ(''); setI(0) } }, [open])
  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    const pages = nav.filter((n) => !s || n.label.toLowerCase().includes(s)).map((n) => ({ kind: 'Go to', label: n.label, href: n.href, icon: n.icon }))
    const fl = flats.filter((f) => s && (f.number.toLowerCase().includes(s) || f.who?.toLowerCase().includes(s))).slice(0, 8)
      .map((f) => ({ kind: 'Flat', label: `Flat ${f.number}${f.who ? ` — ${f.who}` : ''}`, href: `/dashboard/flats/${f.id}`, icon: 'Grid' as const }))
    return [...fl, ...pages]
  }, [q, nav, flats])
  const go = (href: string) => { onClose(); router.push(href) }
  return (
    <Modal open={open} onClose={onClose} label="Search">
      <div className="cmdk" style={{ position: 'relative' }}>
        <Ic.Search className="ico" />
        <input
          autoFocus placeholder="Search flats, residents or pages…" value={q}
          onChange={(e) => { setQ(e.target.value); setI(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(results.length - 1, x + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
            if (e.key === 'Enter' && results[i]) go(results[i].href)
          }}
        />
        <ul role="listbox">
          {results.length === 0 && <li className="muted">No matches</li>}
          {results.map((r, k) => {
            const Icon = Ic[r.icon]
            return (
              <li key={r.href + r.label} role="option" aria-selected={k === i} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => go(r.href)}>
                <Icon />{r.label}<span className="k">{r.kind}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </Modal>
  )
}

export function Shell({ user, buildingName, flats, badges, banner, children }: {
  user: ShellUser; buildingName: string; flats: ShellFlat[]; badges?: { close?: number; dues?: number }; banner?: ReactNode; children: ReactNode
}) {
  const pathname = usePathname()
  const { theme, followsDevice, toggleTheme } = useTheme()
  const [menu, setMenu] = useState(false)
  const [cmd, setCmd] = useState(false)
  const groups = navFor(user.role, badges)
  const flatNav = groups.flatMap((g) => g.items)
  const active = (n: NavItem) => (n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(n.href + '/'))
  const current = flatNav.filter(active).sort((a, b) => b.href.length - a.href.length)[0]
  const sideRef = useRef<HTMLElement>(null)

  useEffect(() => setMenu(false), [pathname])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmd((c) => !c) } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  return (
    <div className="app">
      <ToastProvider>
        <div className="shell">
          <aside className={`side${menu ? ' open' : ''}`} ref={sideRef}>
            <div className="side-head">
              <Link href="/dashboard" className="side-brand"><BrandLogo height={52} tone="light" /></Link>
              <BuildingSwitcher name={buildingName} />
            </div>
            <nav className="side-nav" aria-label="Main">
              {groups.map((g) => (
                <div className="nav-group" key={g.label}>
                  <div className="nav-label">{g.label}</div>
                  {g.items.map((n) => {
                    const Icon = Ic[n.icon]
                    return (
                      <Link key={n.href} href={n.href} className={`nav-item${active(n) ? ' active' : ''}`} aria-current={active(n) ? 'page' : undefined}>
                        <Icon />{n.label}{n.badge ? <span className="badge">{n.badge}</span> : null}
                      </Link>
                    )
                  })}
                </div>
              ))}
            </nav>
            <div className="side-foot">
              <div className="me">
                {user.avatar ? <img src={user.avatar} alt="" /> : <span className="av">{user.name.slice(0, 1)}</span>}
                <Link href="/dashboard/profile" className="t">{user.name}<small>{ROLE_LABEL[user.role] ?? user.role}</small></Link>
                <button className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={`${theme === 'dark' ? 'Dark' : 'Light'} mode${followsDevice ? ' (from your device)' : ''} — click for ${theme === 'dark' ? 'light' : 'dark'}`}>{theme === 'dark' ? <Ic.Sun /> : <Ic.Moon />}</button>
                <button className="icon-btn" onClick={() => signOut({ callbackUrl: '/login' })} aria-label="Sign out" title="Sign out"><Ic.Logout /></button>
              </div>
            </div>
          </aside>
          {menu && <div className="scrim" style={{ zIndex: 35 }} onClick={() => setMenu(false)} />}

          <div className="main">
            <header className="topbar no-print">
              <button className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Open menu"><Ic.Menu /></button>
              <div className="crumbs"><span className="hide-sm">{buildingName}</span><Ic.Chevron size={13} /><b>{current?.label ?? (pathname.startsWith('/dashboard/profile') ? 'Profile' : pathname.startsWith('/dashboard/statement') ? 'Statement' : 'Dashboard')}</b></div>
              <div className="top-actions">
                <button className="search-btn" onClick={() => setCmd(true)}><Ic.Search /><span>Search flats, pages…</span><kbd>Ctrl K</kbd></button>
              </div>
            </header>
            {banner}
            <main className="page" id="main">{children}</main>
          </div>
        </div>
        <CommandPalette open={cmd} onClose={() => setCmd(false)} nav={flatNav} flats={flats} />
      </ToastProvider>
    </div>
  )
}
