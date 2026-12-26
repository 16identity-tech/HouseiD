import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  getAccounts, getAssets, getBudget, getFlow, getOpenNeeds, getTransactions, getTrend, getUpcoming,
} from '@/lib/queries'
import Trend from '@/components/Trend'
import { money, pct } from '@/lib/money'
import { daysLeft } from '@/lib/period'
import { Bar, Card, CardHead, ErrorNote, EstimateTag, Pill, Row, Skeleton, Stat } from '@/components/ui'

export default function Dashboard() {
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

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Available funds" value={money(funds, currency)}
              sub={`${(q.accounts.data ?? []).length} accounts · savings held apart`} />
        <Stat label="Allocated" value={money(allocated, currency)} sub={`${budget.length} categories`} />
        <Stat label="Spent" value={money(spent, currency)}
              sub={<><Bar value={spent} max={allocated} over={spent > allocated} />
                   <span className="block mt-1">{pct(spent, allocated)}% of allocation</span></>} />
        <Stat label="Remaining" value={money(allocated - spent, currency)}
              tone={allocated - spent < allocated * 0.12 ? 'warn' : 'data'}
              sub={`${daysLeft(period)} days left`} />
      </div>

      <Card className="p-4">
        <div className="label-xs">Income against expenditure</div>
        <Trend data={q.trend.data ?? []} currency={currency} />
      </Card>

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
