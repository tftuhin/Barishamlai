'use client'
import { useEffect } from 'react'
import { Ic } from '@/components/app/icons'

/** Print button; also makes the month <select> navigate on change. */
export function PrintButton() {
  useEffect(() => {
    const sel = document.querySelector<HTMLSelectElement>('select[name="p"]')
    const h = () => sel?.form?.submit()
    sel?.addEventListener('change', h)
    return () => sel?.removeEventListener('change', h)
  }, [])
  return <button className="btn btn-primary btn-sm" onClick={() => window.print()}><Ic.Print />Print / PDF</button>
}
