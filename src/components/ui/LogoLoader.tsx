import Image from 'next/image'

/**
 * Animated Bari Shamlai mark shown while a page loads. Pure CSS (styles in globals.css under
 * "LogoLoader"), so it animates even before any JavaScript has run.
 *
 *   variant 'splash' — fixed full-screen cover used by the root layout on first load; it fades in
 *                      only after a short delay (no flash on fast loads) and is removed by
 *                      <SplashGate /> once the app has hydrated.
 *            'page'  — fills the page area; used by app/loading.tsx during navigation.
 */
export function LogoLoader({ variant = 'page', id }: { variant?: 'splash' | 'page'; id?: string }) {
  return (
    <div id={id} className={`bs-loader bs-loader-${variant}`} role="status" aria-live="polite" aria-label="Loading বাড়ি সামলাই">
      <div className="bs-loader-mark">
        <span className="bs-loader-ring" />
        <span className="bs-loader-ring bs-loader-ring-2" />
        <Image loading="eager" src="/brand/logo-mark-256.png" alt="" width={96} height={96} className="bs-loader-ink" />
        <Image loading="eager" src="/brand/logo-mark-256-light.png" alt="" width={96} height={96} className="bs-loader-light" />
      </div>
      <div className="bs-loader-bar"><span /></div>
    </div>
  )
}
