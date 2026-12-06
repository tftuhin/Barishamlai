'use client'
import { useEffect } from 'react'

/**
 * Hides the first-load splash (#bs-splash) once the page has mounted. It flags <html> instead of
 * touching the splash element itself, so React's own markup is never changed behind its back.
 */
export function SplashGate() {
  useEffect(() => {
    document.documentElement.setAttribute('data-booted', '')
  }, [])
  return null
}
