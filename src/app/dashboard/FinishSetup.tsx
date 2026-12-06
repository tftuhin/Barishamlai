'use client'
import { useAction } from '@/components/app/ui'
import { Ic } from '@/components/app/icons'
import { completeSetupAction } from './actions'

export function FinishSetup({ disabled }: { disabled: boolean }) {
  const { run, pending } = useAction(completeSetupAction)
  return (
    <button className="btn btn-primary" disabled={disabled || pending} onClick={() => run()} title={disabled ? 'Add your flats first' : undefined}>
      {pending ? 'Finishing…' : <>Finish setup <Ic.Arrow /></>}
    </button>
  )
}
