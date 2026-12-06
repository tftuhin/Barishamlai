'use client'
import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react'

type Theme = 'dark' | 'light'

/**
 * Day/night mode follows the device setting until the user picks one. A pick is saved on the device;
 * picking the same mode the device uses clears it again, so the app goes back to following the device.
 */
interface ThemeContextValue {
  theme: Theme
  /** true while no choice is saved (following the device) */
  followsDevice: boolean
  toggleTheme: () => void
}

const KEY = 'bs_theme'
const ThemeContext = createContext<ThemeContextValue>({ theme: 'light', followsDevice: true, toggleTheme: () => {} })

const deviceTheme = (): Theme =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
const saved = (): Theme | null => {
  try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null } catch { return null }
}
function apply(t: Theme) {
  document.documentElement.setAttribute('data-theme', t)
  document.documentElement.style.colorScheme = t
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')
  const [followsDevice, setFollows] = useState(true)

  useEffect(() => {
    const s = saved()
    const t = s ?? deviceTheme()
    setTheme(t); setFollows(!s); apply(t)
    // follow the device live (e.g. automatic dark mode at sunset) while nothing is saved
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onChange = () => { if (!saved()) { const d = deviceTheme(); setTheme(d); apply(d) } }
    mq?.addEventListener?.('change', onChange)
    return () => mq?.removeEventListener?.('change', onChange)
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark'
      try {
        if (next === deviceTheme()) localStorage.removeItem(KEY) // same as the device: follow it again
        else localStorage.setItem(KEY, next)
      } catch {}
      setFollows(next === deviceTheme())
      apply(next)
      return next
    })
  }, [])

  return <ThemeContext.Provider value={{ theme, followsDevice, toggleTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'
  return (
    <button
      onClick={toggleTheme}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 34, height: 34, borderRadius: '50%',
        border: '1px solid var(--land-border)',
        background: 'var(--land-surface)',
        color: 'var(--land-subtle)',
        fontSize: 16, cursor: 'pointer',
        transition: 'all 0.2s',
        flexShrink: 0,
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLButtonElement).style.color = 'var(--land-white)'
        ;(e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--land-subtle)'
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLButtonElement).style.color = 'var(--land-subtle)'
        ;(e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--land-border)'
      }}
    >
      {isDark ? '☀' : '☾'}
    </button>
  )
}
