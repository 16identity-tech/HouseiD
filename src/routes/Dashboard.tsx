import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  getAccounts, getAssets, getBudget, getFlow, getOpenNeeds, getTransactions, getTrend, getUpcoming,
} from '@/lib/queries'
import Trend from '@/components/Trend'
import { money, pct } from '@/lib/money'
import { daysLeft } from '@/lib/period'
import {
  Bar, Card, CardHead, ErrorNote, EstimateTag, HeroCard, Pill, Row, Segmented, Skeleton,
} from '@/components/ui'

export default function Dashboard() {
  const [range, setRange] = React.useState<'12' | '6' | '3' | '1'>('6')
  const { household, period } = useHousehold()
  const id = household!.id
  const currency = household!.base_currency

  const q = {
    accounts: useQuery({ queryKey: ['accounts', id], queryFn: () => getAccounts(id) }),
    budget: useQuery({ queryKey: ['budget', id, period.startsOn], queryFn: () => getBudget(id, period) }),
    flow: useQuery({ queryKey: ['flow', id, period.startsOn], queryFn: () => getFlow(id, period) }),
    tx: useQuery({ queryKey: ['tx', id, period.startsOn], queryFn: () => getTransactions(id, period, 5) }),
    assets: useQuery({ queryKey: ['assets', id], queryFn: () => getAssets(id) }),
    needs: useQuery({ queryKey: ['needs', id], queryFn: () => getOpenNeeds(id) }),
    upcoming: useQuery({ queryKey: ['upcoming', id], queryFn: () => getUpcoming(id, 30) }),
    trend: useQuery({ queryKey: ['trend', id], queryFn: () => getTrend(id) }),
  }

  const error = Object.values(q).find(r => r.error)?.error
  if (error) return <ErrorNote error={error} />

  const loading = Object.values(q).some(r => r.isLoading)
  if (loading) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[110px]" />)}
      </div>
    )
  }

  const budget = q.budget.data ?? []
  const allocated = budget.reduce((t, b) => t + Number(b.allocated), 0)
  const spent = budget.reduce((t, b) => t + Number(b.actual), 0)
  const funds = (q.accounts.data ?? []).filter(a => !a.is_savings).reduce((t, a) => t + Number(a.balance), 0)
  const over = budget.filter(b => Number(b.actual) > Number(b.allocated))
  const needs = q.needs.data ?? []
  const assets = q.assets.data

  if (!budget.length && !(q.tx.data ?? []).length && !assets?.item_count) {
    return (
      <Card className="p-6">
        <h2 className="text-lg">Welcome to {household!.name}</h2>
        <p className="text-sm text-muted mt-2 mb-5 max-w-md">
          Nothing recorded yet. Most households start with one of these, and the rest fills in
          from there — the overview assembles itself as records arrive.
        </p>
        <div className="flex gap-2 flex-wrap">
          <Link to="/money" className="inline-flex items-center rounded-lg bg-brand text-[#101112] font-semibold h-10 px-4 text-sm">
            Open {period.label} and set a budget
          </Link>
          <Link to="/inventory" className="inline-flex items-center rounded-lg bg-card2 border border-line h-10 px-4 text-sm font-medium">
            Register something you own
          </Link>
          <Link to="/shopping" className="inline-flex items-center rounded-lg bg-card2 border border-line h-10 px-4 text-sm font-medium">
            Start a shopping list
          </Link>
        </div>
      </Card>
    )
  }

  const trendShown = (q.trend.data ?? []).slice(-Number(range))
  // The three largest accounts, so the hero says where the money actually is.
  const accountRows = [...(q.accounts.data ?? [])]
    .sort((a, b) => Number(b.balance) - Number(a.balance)).slice(0, 3)

  return (
    <div className="space-y-5">
      <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-4 flex-wrap">
            <div className="min-w-0">
              <div className="label-xs">Available funds</div>
              <div className="mt-2 flex items-baseline gap-3 flex-wrap">
                <span className="text-[32px] sm:text-[40px] font-semibold leading-none tracking-tight num tabular-nums">
                  {money(funds, currency)}
                </span>
                <Pill tone={spent <= allocated ? 'ok' : 'danger'}>
                  {pct(spent, allocated)}% of the plan spent
                </Pill>
              </div>
              <p className="text-xs text-muted mt-2">
                Across {(q.accounts.data ?? []).length} accounts · savings held apart
              </p>
            </div>
            <Segmented className="ml-auto" value={range} onChange={setRange}
              options={[{ value: '12', label: '1 year' }, { value: '6', label: '6 month' },
                        { value: '3', label: '3 month' }, { value: '1', label: '1 month' }]} />
          </div>

          <Trend data={trendShown} currency={currency} />

          <div className="flex items-center gap-5 mt-1 text-xs text-muted">
            <span className="inline-flex items-center gap-2">
              <i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: 'var(--data)' }} />Income
            </span>
            <span className="inline-flex items-center gap-2">
              <i className="w-2.5 h-2.5 rounded-[3px] border border-muted" />Spending
            </span>
          </div>
        </Card>

        <HeroCard className="p-5 sm:p-6 flex flex-col">
          <div className="flex items-center gap-3">
            <div className="font-mono text-[11px] uppercase tracking-[0.09em] text-white/70 flex-1">
              {period.label}
            </div>
            <span className="rounded-full bg-black/25 px-2.5 py-1 text-[11px] font-medium">
              {daysLeft(period)} days left
            </span>
          </div>

          <div className="mt-5">
            <div className="text-[13px] text-white/75">Left to spend</div>
            <div className="text-[30px] sm:text-[34px] font-semibold leading-none tracking-tight num tabular-nums mt-1.5">
              {money(allocated - spent, currency)}
            </div>
          </div>

          <div className="h-1.5 rounded-full bg-black/25 overflow-hidden mt-5">
            <div className="h-full rounded-full bg-white/90 transition-[width] duration-500"
                 style={{ width: `${Math.min(100, pct(spent, allocated))}%` }} />
          </div>
          <div className="flex justify-between text-[11px] text-white/75 mt-2 num">
            <span>{money(spent, currency)} spent</span>
            <span>{money(allocated, currency)} planned</span>
          </div>

          <div className="mt-6 space-y-1.5">
            {accountRows.map(a => (
              <div key={a.account_id} className="flex items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5">
                <span className="text-[13px] flex-1 truncate">{a.name}</span>
                <span className="text-[13px] font-semibold num tabular-nums">
                  {money(Number(a.balance), currency)}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-auto pt-5">
            <Link to="/money"
              className="h-11 rounded-full bg-black/25 hover:bg-black/35 transition grid place-items-center text-sm font-medium">
              Record a payment
            </Link>
            <Link to="/reports"
              className="h-11 rounded-full bg-white text-[#2A1510] hover:bg-white/90 transition grid place-items-center text-sm font-semibold">
              Reports
            </Link>
          </div>
        </HeroCard>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <Card className="p-0">
          <CardHead title="Budget" action={<Link to="/money" className="text-brand text-xs font-medium">Money</Link>} />
          {budget.length === 0
            ? <div className="p-6 text-sm text-muted text-center">No budget set for {period.label}.</div>
            : budget.slice(0, 7).map(b => {
                const isOver = Number(b.actual) > Number(b.allocated)
                return (
                  <Row key={b.budget_id}>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{b.category_name}</div>
                      <Bar value={Number(b.actual)} max={Number(b.allocated)} over={isOver} />
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold num">{money(Number(b.actual), currency)}</div>
                      <div className={`text-[11px] num ${isOver ? 'text-danger' : 'text-muted'}`}>
                        {isOver ? `${money(Number(b.actual) - Number(b.allocated), currency)} over`
                                : `${money(Number(b.remaining), currency)} left`}
                      </div>
                    </div>
                  </Row>
                )
              })}
        </Card>

        <div className="space-y-3">
          <Card className="p-0">
            <CardHead title="Coming up" action={<Link to="/planner" className="text-brand text-xs font-medium">Planner</Link>} />
            {(q.upcoming.data ?? []).length === 0
              ? <div className="p-5 text-sm text-muted text-center">Nothing due in the next 30 days.</div>
              : (q.upcoming.data ?? []).slice(0, 4).map(u => (
                  <Row key={`${u.source}-${u.id}`}>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{u.title}</div>
                      <div className="text-[11px] text-muted">{u.due_on} · {u.source}</div>
                    </div>
                    <Pill tone={daysUntil(u.due_on) < 8 ? 'warn' : 'neutral'}>in {daysUntil(u.due_on)}d</Pill>
                  </Row>
                ))}
          </Card>

          <Card className="p-0">
            <CardHead title="Recent" action={<Link to="/money" className="text-brand text-xs font-medium">All</Link>} />
            {(q.tx.data ?? []).length === 0
              ? <div className="p-5 text-sm text-muted text-center">No transactions this month.</div>
              : (q.tx.data ?? []).map(t => (
                  <Row key={t.id}>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{t.description}</div>
                      <div className="text-[11px] text-muted truncate">
                        {t.occurred_on}{t.budget_categories?.name ? ` · ${t.budget_categories.name}` : ''}
                      </div>
                    </div>
                    <div className={`text-sm font-semibold num ${t.kind === 'income' || t.kind === 'refund' ? 'text-ok' : ''}`}>
                      {t.kind === 'income' || t.kind === 'refund' ? '+' : '−'}{money(Number(t.amount), t.currency)}
                    </div>
                  </Row>
                ))}
          </Card>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="p-4">
          <div className="label-xs">Home inventory</div>
          <div className="font-semibold text-[26px] tracking-tight mt-2 num">{assets?.item_count ?? 0} items</div>
          <div className="text-xs text-muted mt-1 flex flex-wrap items-center gap-2">
            {money(Number(assets?.estimated_value ?? 0), currency)} <EstimateTag />
          </div>
          <Link to="/inventory" className="inline-block mt-3 text-brand text-xs font-medium">Open catalogue</Link>
        </Card>

        <Card className="p-0">
          <CardHead title="Family needs" action={<Link to="/family" className="text-brand text-xs font-medium">Family</Link>} />
          {needs.length === 0
            ? <div className="p-5 text-sm text-muted text-center">Nothing outstanding.</div>
            : needs.slice(0, 5).map(n => (
                <Row key={n.id}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{n.title}</div>
                    <div className="text-[11px] text-muted">
                      {n.member_name}{n.estimated_cost ? ` · est. ${money(Number(n.estimated_cost), n.currency)}` : ''}
                    </div>
                  </div>
                  <Pill tone={n.status === 'running_low' ? 'warn' : 'danger'}>{label(n.status)}</Pill>
                </Row>
              ))}
        </Card>

        <Card className="p-0">
          <CardHead title="Needs attention" />
          {over.length === 0 && (
            <Row><div className="text-sm text-muted">Nothing over budget this month.</div></Row>
          )}
          {over.map(b => (
            <Row key={b.budget_id}>
              <span className="w-[7px] h-[7px] rounded-full bg-danger shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{b.category_name} is over budget</div>
                <div className="text-[11px] text-muted num">
                  {money(Number(b.actual), currency)} against {money(Number(b.allocated), currency)}
                </div>
              </div>
              <Pill tone="danger">+{money(Number(b.actual) - Number(b.allocated), currency)}</Pill>
            </Row>
          ))}
          <Row>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">Income this month</div>
              <div className="text-[11px] text-muted">Transfers are not counted</div>
            </div>
            <div className="text-sm font-semibold num text-ok">{money(q.flow.data?.income ?? 0, currency)}</div>
          </Row>
        </Card>
      </div>
    </div>
  )
}

const daysUntil = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 86_400_000))

const label = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())
