import * as React from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Home, Wallet, Boxes, Users, ShoppingCart, CalendarDays, FileText, MoreHorizontal,
  ChevronLeft, ChevronRight, LogOut, Settings, ChartNoAxesColumn,
} from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { useHousehold } from '@/household/HouseholdProvider'
import { cn } from '@/lib/cn'
import { daysLeft } from '@/lib/period'
import RouteError from '@/components/RouteError'

export const NAV = [
  { to: '/', label: 'Household overview', short: 'Home', icon: Home, end: true },
  { to: '/money', label: 'Money', short: 'Money', icon: Wallet },
  { to: '/reports', label: 'Reports', short: 'Reports', icon: ChartNoAxesColumn },
  { to: '/inventory', label: 'Home inventory', short: 'Items', icon: Boxes },
  { to: '/family', label: 'Family spaces', short: 'Family', icon: Users },
  { to: '/shopping', label: 'Shopping', short: 'Shop', icon: ShoppingCart },
  { to: '/planner', label: 'Household planner', short: 'Planner', icon: CalendarDays },
  { to: '/documents', label: 'Documents', short: 'Docs', icon: FileText },
]

export default function AppShell() {
  const { household, period, stepPeriod } = useHousehold()
  const { signOut } = useAuth()
  const location = useLocation()
  const [sheet, setSheet] = React.useState(false)
  React.useEffect(() => setSheet(false), [location.pathname])

  const current = NAV.find(n => (n.end ? n.to === location.pathname : location.pathname.startsWith(n.to)))

  return (
    <div className="min-h-full md:grid md:grid-cols-[230px_1fr]">
      {/* Desktop rail */}
      <aside className="hidden md:flex flex-col gap-5 bg-surface border-r border-line p-4 sticky top-0 h-screen">
        <div className="flex items-center gap-2.5 px-1.5">
          <img src="/logo-mark.png" alt="" className="w-9 h-9 rounded-xl object-contain" />
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight truncate">{household?.name ?? 'House Dengeal'}</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">Household</div>
          </div>
        </div>
        <nav className="flex flex-col gap-px">
          {NAV.map(item => (
            <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) => cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition',
                isActive
                  ? 'brand-wash text-white shadow-[0_10px_22px_-16px_rgba(255,100,55,.9)]'
                  : 'text-muted hover:bg-card hover:text-ink')}>
              <item.icon size={17} strokeWidth={1.6} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-px">
          <NavLink to="/settings" className={({ isActive }) => cn(
            'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition',
            isActive
              ? 'brand-wash text-white shadow-[0_10px_22px_-16px_rgba(255,100,55,.9)]'
              : 'text-muted hover:bg-card hover:text-ink')}>
            <Settings size={17} strokeWidth={1.6} />Settings
          </NavLink>
          <button onClick={() => void signOut()}
            className="flex items-center gap-3 px-2.5 py-2.5 rounded-lg text-sm font-medium text-muted hover:bg-card hover:text-ink transition">
            <LogOut size={17} strokeWidth={1.6} />Sign out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3 px-4 md:px-6 py-3 border-b border-line bg-bg/90 backdrop-blur">
          <div className="min-w-0">
            <h1 className="text-base md:text-lg">{current?.label ?? 'House Dengeal'}</h1>
            <div className="hidden md:block text-xs text-muted">
              {household?.name}{' · '}{daysLeft(period)} days left in {period.label.split(' ')[0]}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1 bg-card border border-line rounded-lg p-1">
            <button onClick={() => stepPeriod(-1)} aria-label="Previous month"
                    className="p-1 rounded text-muted hover:text-ink hover:bg-card2"><ChevronLeft size={15} /></button>
            <span className="font-mono text-xs px-1 num">{period.label}</span>
            <button onClick={() => stepPeriod(1)} aria-label="Next month"
                    className="p-1 rounded text-muted hover:text-ink hover:bg-card2"><ChevronRight size={15} /></button>
          </div>
        </header>

        <main className="px-4 md:px-6 py-4 md:py-5 pb-28 md:pb-16 max-w-[1300px] w-full">
          <RouteError resetKey={location.pathname}><Outlet /></RouteError>
        </main>
      </div>

      {/* Phone app bar */}
      <nav className="md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 h-16 bg-surface/95 backdrop-blur border-t border-line pb-[env(safe-area-inset-bottom)]">
        {NAV.slice(0, 5).map(item => (
          <NavLink key={item.to} to={item.to} end={item.end}
            className={({ isActive }) => cn('flex flex-col items-center justify-center gap-1 text-[10px] font-medium',
              isActive ? 'text-brand' : 'text-muted')}>
            <item.icon size={21} strokeWidth={1.6} />{item.short}
          </NavLink>
        ))}
        <button onClick={() => setSheet(true)} className="flex flex-col items-center justify-center gap-1 text-[10px] font-medium text-muted">
          <MoreHorizontal size={21} strokeWidth={1.6} />More
        </button>
      </nav>

      {sheet && (
        <>
          <div className="md:hidden fixed inset-0 bg-black/70 z-40" onClick={() => setSheet(false)} />
          <div className="md:hidden fixed inset-x-0 bottom-0 z-50 bg-surface border-t border-line rounded-t-2xl p-2 pb-[calc(14px+env(safe-area-inset-bottom))]">
            {[...NAV.slice(5), { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings, end: false }].map(item => (
              <NavLink key={item.to} to={item.to}
                className="flex items-center gap-3 px-3 py-3.5 rounded-lg text-[15px] hover:bg-card">
                <item.icon size={19} strokeWidth={1.6} className="text-muted" />{item.label}
              </NavLink>
            ))}
            <button onClick={() => void signOut()} className="flex items-center gap-3 px-3 py-3.5 rounded-lg text-[15px] w-full hover:bg-card">
              <LogOut size={19} strokeWidth={1.6} className="text-muted" />Sign out
            </button>
          </div>
        </>
      )}
    </div>
  )
}
