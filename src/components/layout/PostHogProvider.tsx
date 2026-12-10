'use client'
import { Suspense, useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import type { PostHog } from 'posthog-js'

const POSTHOG_KEY = 'phc_y7euk4NsFWLVWvRA5wUNnGen4NbXdu5N5bffhMggCaoT'
const POSTHOG_HOST = 'https://us.i.posthog.com'

const whenIdle = (fn: () => void) => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 2000))

// The analytics library is large and nothing on screen waits for it, so it loads (and starts) once the
// browser is idle. Page views seen before that are sent as soon as it is ready.
let ph: Promise<PostHog> | null = null
const getPostHog = () => (ph ??= new Promise<PostHog>((resolve) => whenIdle(() => {
  import('posthog-js').then((m) => {
    m.default.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      capture_pageview: false, // we capture manually
      capture_pageleave: true,
      persistence: 'localStorage',
    })
    resolve(m.default)
  })
})))

/** Reads the URL, so it sits in its own Suspense: that keeps it from pulling the whole page into browser-only rendering. */
function PageViews() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  useEffect(() => {
    const url = pathname + (searchParams.toString() ? `?${searchParams.toString()}` : '')
    getPostHog().then((posthog) => posthog.capture('$pageview', { $current_url: url }))
  }, [pathname, searchParams])
  return null
}

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}><PageViews /></Suspense>
    </>
  )
}
