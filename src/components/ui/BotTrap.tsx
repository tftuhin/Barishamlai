'use client'
import { useRef } from 'react'

/** Fields for the bot checks: the hidden trap input, and how long the form has been on screen. */
export function useBotFields() {
  const shown = useRef(Date.now())
  return { elapsed: () => Date.now() - shown.current }
}

/** The trap: invisible to people and to screen readers, tempting to bots. Keep it inside the <form>. */
export function BotTrap({ onChange }: { onChange: (v: string) => void }) {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', top: 'auto', width: 1, height: 1, overflow: 'hidden' }}>
      <label>Leave this empty<input type="text" name="website" tabIndex={-1} autoComplete="off" onChange={(e) => onChange(e.target.value)} /></label>
    </div>
  )
}
