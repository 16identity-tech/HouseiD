import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMemberships } from '@/lib/queries'
import type { Household, HouseholdRole, Membership } from '@/lib/types'
import { monthPeriod, shiftMonth, type Period } from '@/lib/period'

type HouseholdState = {
  loading: boolean
  error: unknown
  memberships: Membership[]
  household: Household | null
  role: HouseholdRole | null
  pendingInvites: Membership[]
  period: Period
  stepPeriod: (by: number) => void
  resetPeriod: () => void
  switchHousehold: (id: string) => void
  refresh: () => void
  can: { write: boolean; administer: boolean; own: boolean }
}

const Ctx = React.createContext<HouseholdState | null>(null)

export function useHousehold() {
  const ctx = React.useContext(Ctx)
  if (!ctx) throw new Error('useHousehold must be used inside HouseholdProvider')
  return ctx
}

const KEY = 'hd.household'

export function HouseholdProvider({ children }: { children: React.ReactNode }) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['memberships'],
    queryFn: getMemberships,
  })

  const memberships = React.useMemo(() => data ?? [], [data])
  const accepted = React.useMemo(() => memberships.filter(m => m.accepted_at), [memberships])
  const pendingInvites = React.useMemo(() => memberships.filter(m => !m.accepted_at), [memberships])

  const [chosen, setChosen] = React.useState<string | null>(() => {
    try { return localStorage.getItem(KEY) } catch { return null }
  })

  const current = accepted.find(m => m.household_id === chosen) ?? accepted[0] ?? null
  const household = current?.households ?? null
  const role = current?.role ?? null

  const [period, setPeriod] = React.useState<Period>(() => monthPeriod())
  React.useEffect(() => {
    if (household) setPeriod(monthPeriod(new Date(), household.period_start_day))
  }, [household?.id, household?.period_start_day])

  const value: HouseholdState = {
    loading: isLoading,
    error,
    memberships,
    household,
    role,
    pendingInvites,
    period,
    stepPeriod: by => setPeriod(p => shiftMonth(p, by)),
    resetPeriod: () => setPeriod(monthPeriod(new Date(), household?.period_start_day ?? 1)),
    switchHousehold: id => {
      setChosen(id)
      try { localStorage.setItem(KEY, id) } catch { /* private browsing */ }
    },
    refresh: () => { void refetch() },
    can: {
      write: role === 'owner' || role === 'administrator' || role === 'member',
      administer: role === 'owner' || role === 'administrator',
      own: role === 'owner',
    },
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
