import Image from 'next/image'

/**
 * The Bari Shamlai logo with its wordmark (বাড়ি সামলাই / BARI SHAMLAI). Use this instead of a
 * mark + typed name, so the name never appears twice.
 *
 *   layout  'horizontal' — mark beside the wordmark (navbar, sidebar, footer). Height drives size.
 *           'stacked'    — mark above the wordmark (auth pages, hero). Width drives size.
 *   tone    'auto'  — dark-ink logo, swapped for the light version in dark mode
 *           'light' — always the light version (for surfaces that are always dark)
 *
 * Source art: public/brand/logo-original.png. Variants generated from it live in public/brand/.
 */
const RATIO = { horizontal: 900 / 241, stacked: 800 / 588 } as const

export function BrandLogo({
  layout = 'horizontal',
  tone = 'auto',
  height,
  width,
  className,
}: {
  layout?: 'horizontal' | 'stacked'
  tone?: 'auto' | 'light'
  height?: number
  width?: number
  className?: string
}) {
  const r = RATIO[layout]
  const h = height ?? (width ? Math.round(width / r) : layout === 'horizontal' ? 40 : 160)
  const w = width ?? Math.round(h * r)
  const base = layout === 'horizontal' ? '/brand/logo-horizontal' : '/brand/logo-full'
  const img = (src: string, cls: string) => (
    <Image loading="eager" src={src} alt="বাড়ি সামলাই — Bari Shamlai" width={w} height={h} className={cls} style={{ width: w, height: h, maxWidth: '100%', objectFit: 'contain' }} />
  )
  return (
    <span className={`brand-logo${className ? ` ${className}` : ''}`} style={{ display: 'inline-flex', flexShrink: 0 }}>
      {tone === 'light'
        ? img(`${base}-light.png`, '')
        : <>{img(`${base}.png`, 'brand-logo-ink')}{img(`${base}-light.png`, 'brand-logo-light')}</>}
    </span>
  )
}
