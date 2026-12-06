'use client'
/**
 * The building's bill types (charge modules), available to every client component so built-in and
 * custom types show their names. Provided once by the dashboard layout.
 */
import { createContext, useContext, useMemo } from 'react'
import { FUND_LABEL, TYPE_LABEL } from './format'

export interface ClientModule {
  code: string
  name: string
  mode: 'RENT' | 'FIXED' | 'METERED' | 'SPLIT'
  enabled: boolean
  archived: boolean
  builtIn: boolean
  unitLabel: string | null
}

const Ctx = createContext<ClientModule[]>([])

export function ModulesProvider({ modules, children }: { modules: ClientModule[]; children: React.ReactNode }) {
  return <Ctx.Provider value={modules}>{children}</Ctx.Provider>
}

/** All modules (archived included, for labels). */
export const useModules = () => useContext(Ctx)

/** Modules that can be billed and collected now. */
export function useActiveModules() {
  const all = useContext(Ctx)
  return useMemo(() => all.filter((m) => m.enabled && !m.archived), [all])
}

export function useLabels() {
  const all = useContext(Ctx)
  return useMemo(() => {
    const names = new Map(all.map((m) => [m.code, m.name]))
    return {
      type: (code: string) => names.get(code) ?? TYPE_LABEL[code] ?? code,
      fund: (code: string) => (code === 'GENERAL' || code === 'RENT' ? FUND_LABEL[code] : names.get(code) ?? FUND_LABEL[code] ?? code),
    }
  }, [all])
}

export const MODE_LABEL: Record<ClientModule['mode'], string> = {
  RENT: 'Each flat’s rent', FIXED: 'Fixed amount per flat', METERED: 'Units used × unit price', SPLIT: 'Total bill split equally',
}

/** A bill type's name, as set for this building. */
export function TypeName({ code }: { code: string }) {
  return <>{useLabels().type(code)}</>
}
