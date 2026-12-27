import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  getAccounts, getBills, getBudget, getCategories, getFlow, getGoals, getTransactions, getTrend, goalBalance,
} from '@/lib/queries'
import type { Bill } from '@/lib/queries'
import type { BudgetActual } from '@/lib/types'
import { money } from '@/lib/money'
import { cn } from '@/lib/cn'
import { AccountCard, AddAccountCard } from '@/components/AccountCard'
import Trend from '@/components/Trend'
import { Bar, Button, Card, CardHead, ErrorNote, Pill, Row, Skeleton, Stat } from '@/components/ui'
import {
  AccountDialog, BillDialog, BudgetDialog, ContributionDialog, GoalDialog,
  OpenMonthCard, PayBillDialog, TransactionDialog,
} from './dialogs'

type Open = null | { kind: 'tx' } | { kind: 'budget' } | { kind: 'bill'; bill: Bill }
  | { kind: 'pay'; categoryId: string; name: string; standing: string }
  | { kind: 'goal' } | { kind: 'account' } | { kind: 'newbill' } | { kind: 'newgoal' }

export default function Money() {
  const { household, period, can } = useHousehold()
  const id = household!.id
  const currency = household!.base_currency
  const [open, setOpen] = React.useState<Open>(null)
  const [filter, setFilter] = React.useState('All')
  const [search, setSearch] = React.useState('')
  const deck = React.useRef<HTMLDivElement>(null)

  const q = {
    accounts: useQuery({ queryKey: ['accounts', id], queryFn: () => getAccounts(id) }),
    budget: useQuery({ queryKey: ['budget', id, period.startsOn], queryFn: () => getBudget(id, period) }),
    tx: useQuery({ queryKey: ['tx', id, period.startsOn], queryFn: () => getTransactions(id, period, 200) }),
    flow: useQuery({ queryKey: ['flow', id, period.startsOn], queryFn: () => getFlow(id, period) }),
    trend: useQuery({ queryKey: ['trend', id], queryFn: () => getTrend(id) }),
    bills: useQuery({ queryKey: ['bills', id], queryFn: () => getBills(id) }),
    goals: useQuery({ queryKey: ['goals', id], queryFn: () => getGoals(id) }),
    categories: useQuery({ queryKey: ['categories', id], queryFn: () => getCategories(id) }),
  }

  // The planner nests its lines under groups (Home, Food, Children…). Roll the
  // month's figures up to those groups and keep each line underneath, so a
  // 37-line plan reads as ten.
  const budgetGroups = React.useMemo(() => {
    const cats = q.categories.data ?? []
    const byId = new Map(cats.map(c => [c.id, c]))
    const order = new Map(cats.filter(c => !c.parent_id).map(c => [c.name, c.sort_order]))
    const groups = new Map<string, { name: string; allocated: number; actual: number; rows: BudgetActual[]; open: boolean }>()
    for (const b of q.budget.data ?? []) {
      const cat = byId.get(b.category_id)
      const parent = cat?.parent_id ? byId.get(cat.parent_id) : undefined
      const name = parent?.name ?? cat?.name ?? 'Other'
      const g = groups.get(name) ?? { name, allocated: 0, actual: 0, rows: [], open: false }
      g.allocated += Number(b.allocated)
      g.actual += Number(b.actual)
      g.rows.push(b)
      groups.set(name, g)
    }
    for (const g of groups.values()) g.open = g.actual > g.allocated
    return [...groups.values()].sort(
      (a, b) => (order.get(a.name) ?? 99) - (order.get(b.name) ?? 99) || b.allocated - a.allocated)
  }, [q.budget.data, q.categories.data])

  const error = Object.values(q).find(r => r.error)?.error
  if (error) return <ErrorNote error={error} />
  if (Object.values(q).some(r => r.isLoading)) {
    return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[110px]" />)}
    </div>
  }

  const accounts = q.accounts.data ?? []
  const budget = q.budget.data ?? []
  const bills = q.bills.data ?? []
  const goals = q.goals.data ?? []
  const flow = q.flow.data ?? { income: 0, spend: 0 }
  const funds = accounts.filter(a => !a.is_savings).reduce((t, a) => t + Number(a.balance), 0)
  const saved = accounts.filter(a => a.is_savings).reduce((t, a) => t + Number(a.balance), 0)

  const needle = search.trim().toLowerCase()
  const rows = (q.tx.data ?? []).filter(t =>
    (filter === 'All' || t.kind === filter.toLowerCase()) &&
    (!needle || `${t.description} ${t.budget_categories?.name ?? ''} ${t.payment_method ?? ''}`.toLowerCase().includes(needle)))

  const scroll = (dir: number) => {
    const el = deck.current
    if (el) el.scrollBy({ left: dir * 312, behavior: 'smooth' })
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Income" value={money(flow.income, currency)} tone="ok" sub="Recorded this month" />
        <Stat label="Expenditure" value={money(flow.spend, currency)} sub="Transfers excluded" />
        <Stat label="Held in savings" value={money(saved, currency)} sub="A transfer, not spending" />
        <Stat label="Net position" value={`${flow.income - flow.spend >= 0 ? '+' : '−'}${money(Math.abs(flow.income - flow.spend), currency)}`}
              tone={flow.income - flow.spend >= 0 ? 'ok' : undefined} sub="Income less expenditure" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <Card className="p-4">
          <div className="label-xs">Income against expenditure</div>
          <Trend data={q.trend.data ?? []} currency={currency} />
        </Card>
        <Card className="p-4">
          <div className="label-xs">Where this month went</div>
          <Breakdown rows={budget} currency={currency} />
        </Card>
      </div>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3 flex-wrap">
          <h2 className="text-base">Accounts</h2>
          <p className="text-xs text-muted">{money(funds, currency)} available across {accounts.length}</p>
          <div className="ml-auto flex gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => scroll(-1)} aria-label="Previous account"><ChevronLeft size={15} /></Button>
            <Button variant="secondary" size="sm" onClick={() => scroll(1)} aria-label="Next account"><ChevronRight size={15} /></Button>
          </div>
        </div>
        <div ref={deck} tabIndex={0} aria-label="Household accounts"
          onKeyDown={e => {
            if (e.key === 'ArrowRight') { e.preventDefault(); scroll(1) }
            if (e.key === 'ArrowLeft') { e.preventDefault(); scroll(-1) }
          }}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {accounts.map(a => <AccountCard key={a.account_id} account={a} holder={household!.name} />)}
          <AddAccountCard onClick={() => setOpen({ kind: 'account' })} />
        </div>
      </section>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Budget</h2>
          <p className="text-xs text-muted">
            {can.write ? 'Tap a line to record what you have paid' : 'Allocation is set independently of spending'}
          </p>
          {can.administer && budget.length > 0 && (
            <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setOpen({ kind: 'budget' })}>
              Edit allocations
            </Button>
          )}
        </div>
        <Card className="p-0">
          <CardHead title={period.label} action={<Pill>Rollover on</Pill>} />
          {budget.length === 0
            ? <div className="p-4">
                <OpenMonthCard householdId={id} period={period}
                  onDone={() => void q.budget.refetch()} />
              </div>
            : <>
                {budgetGroups.map(g => (
                  <details key={g.name} className="border-b border-line last:border-0" open={g.open}>
                    <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none hover:bg-surface/60">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{g.name}</div>
                        <Bar value={g.actual} max={g.allocated} over={g.actual > g.allocated} />
                      </div>
                      <div className="text-right min-w-[146px]">
                        <div className="text-sm font-semibold num">
                          {money(g.actual, currency)}{' '}
                          <span className="text-muted font-normal">/ {money(g.allocated, currency)}</span>
                        </div>
                        <div className={`text-[11px] num ${g.actual > g.allocated ? 'text-danger' : 'text-muted'}`}>
                          {g.actual > g.allocated
                            ? `${money(g.actual - g.allocated, currency)} over`
                            : `${money(g.allocated - g.actual, currency)} left`}
                        </div>
                      </div>
                    </summary>
                    {g.rows.map(b => {
                      const over = Number(b.actual) > Number(b.allocated)
                      return (
                        <Row key={b.budget_id}
                          className={cn('pl-8 bg-surface/40', can.write && 'cursor-pointer hover:bg-surface active:bg-surface')}
                          onClick={can.write ? () => setOpen({
                            kind: 'pay',
                            categoryId: b.category_id,
                            name: b.category_name,
                            standing: Number(b.allocated) > 0
                              ? `${money(Number(b.actual), currency)} of ${money(Number(b.allocated), currency)} spent so far — ${money(Number(b.remaining), currency)} left this month.`
                              : `${money(Number(b.actual), currency)} spent so far. Nothing is planned for this line.`,
                          }) : undefined}>
                          <div className="flex-1 min-w-0 text-sm truncate">{b.category_name}</div>
                          <div className="text-right min-w-[146px]">
                            <div className="text-sm num">
                              {money(Number(b.actual), currency)}{' '}
                              <span className="text-muted">/ {money(Number(b.allocated), currency)}</span>
                            </div>
                            <div className={`text-[11px] num ${over ? 'text-danger' : 'text-muted'}`}>
                              {over ? `${money(Number(b.actual) - Number(b.allocated), currency)} over`
                                    : `${money(Number(b.remaining), currency)} left`}
                            </div>
                          </div>
                        </Row>
                      )
                    })}
                  </details>
                ))}
                <Row className="bg-surface">
                  <div className="flex-1 text-sm font-medium">Total</div>
                  <div className="text-right">
                    <div className="text-sm font-semibold num">
                      {money(budget.reduce((t, b) => t + Number(b.actual), 0), currency)}{' '}
                      <span className="text-muted font-normal">/ {money(budget.reduce((t, b) => t + Number(b.allocated), 0), currency)}</span>
                    </div>
                  </div>
                </Row>
              </>}
        </Card>
      </section>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Transactions</h2>
          <p className="text-xs text-muted">{rows.length} shown</p>
          {can.write && (
            <Button size="sm" className="ml-auto" onClick={() => setOpen({ kind: 'tx' })}>+ Record one</Button>
          )}
        </div>
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search descriptions, categories, methods…"
          className="w-full bg-card border border-line rounded-xl px-3.5 py-2.5 text-sm mb-3 placeholder:text-muted/70" />
        <div className="flex gap-1.5 overflow-x-auto mb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {['All', 'Expense', 'Income', 'Transfer', 'Refund'].map(f => (
            <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                filter === f ? 'bg-brand/[0.14] border-brand/30 text-brand' : 'bg-card border-line text-muted'}`}>
              {f}
            </button>
          ))}
        </div>
        <Card className="p-0">
          {rows.length === 0
            ? <div className="p-6 text-sm text-muted text-center">Nothing matches.</div>
            : rows.map(t => (
                <Row key={t.id}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{t.description}</div>
                    <div className="text-[11px] text-muted truncate">
                      {t.occurred_on}
                      {t.budget_categories?.name ? ` · ${t.budget_categories.name}` : ''}
                      {t.payment_method ? ` · ${t.payment_method}` : ''}
                    </div>
                  </div>
                  {t.kind === 'transfer' && <Pill>Neither income nor spend</Pill>}
                  {t.kind === 'refund' && <Pill tone="ok">Refund</Pill>}
                  <div className={`text-sm font-semibold num ${t.kind === 'income' || t.kind === 'refund' ? 'text-ok' : ''}`}>
                    {t.kind === 'income' || t.kind === 'refund' ? '+' : '−'}{money(Number(t.amount), t.currency)}
                  </div>
                </Row>
              ))}
        </Card>
      </section>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Bills</h2>
          <p className="text-xs text-muted">{bills.filter(b => b.status === 'scheduled' || b.status === 'due').length} outstanding</p>
          {can.administer && (
            <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setOpen({ kind: 'newbill' })}>
              + Bill
            </Button>
          )}
        </div>
        <Card className="p-0">
          {bills.length === 0
            ? <div className="p-6 text-sm text-muted text-center">No bills yet.</div>
            : bills.map(b => {
                const days = daysUntil(b.due_on)
                const paid = b.status === 'paid'
                return (
                  <Row key={b.id}>
                    <span className={`w-[7px] h-[7px] rounded-full shrink-0 ${
                      paid ? 'bg-ok' : days < 8 ? 'bg-warn' : 'bg-line'}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{b.name}</div>
                      <div className="text-[11px] text-muted">
                        {b.due_on}{paid ? ' · paid, transaction linked' : ` · in ${days} days`}
                      </div>
                    </div>
                    <Pill tone={paid ? 'ok' : days < 8 ? 'warn' : 'neutral'}>{b.status}</Pill>
                    <div className="text-sm font-semibold num">{money(Number(b.amount), b.currency)}</div>
                    {!paid && can.administer && (
                      <Button variant="secondary" size="sm" onClick={() => setOpen({ kind: 'bill', bill: b })}>Mark paid</Button>
                    )}
                  </Row>
                )
              })}
        </Card>
      </section>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Savings goals</h2>
          {can.administer && (
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setOpen({ kind: 'newgoal' })}>+ Goal</Button>
              {goals.length > 0 && (
                <Button variant="secondary" size="sm" onClick={() => setOpen({ kind: 'goal' })}>+ Contribution</Button>
              )}
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {goals.length === 0 && <Card className="p-6 text-sm text-muted text-center sm:col-span-2">No goals yet.</Card>}
          {goals.map(g => {
            const current = goalBalance(g)
            const target = Number(g.target_amount)
            const done = current >= target
            return (
              <Card key={g.id} className="p-4">
                <div className="flex items-center gap-2.5">
                  <div className="label-xs flex-1 truncate">{g.name}</div>
                  {done ? <Pill tone="ok">Reached</Pill> : g.target_date ? <Pill>by {g.target_date}</Pill> : null}
                </div>
                <div className="font-semibold text-[21px] num mt-2">{money(current, g.currency)}</div>
                <Bar value={current} max={target} />
                <div className="text-xs text-muted mt-1.5 num">
                  {Math.round((current / Math.max(target, 1)) * 100)}% of {money(target, g.currency)}
                  {done ? '' : ` · ${money(target - current, g.currency)} to go`}
                </div>
              </Card>
            )
          })}
        </div>
      </section>

      {open?.kind === 'tx' && (
        <TransactionDialog householdId={id} accounts={accounts}
          categories={q.categories.data ?? []} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'pay' && (
        <TransactionDialog householdId={id} accounts={accounts}
          categories={q.categories.data ?? []} onClose={() => setOpen(null)}
          preset={{ categoryId: open.categoryId, name: open.name, standing: open.standing }} />
      )}
      {open?.kind === 'budget' && (
        <BudgetDialog rows={budget} currency={currency} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'bill' && (
        <PayBillDialog bill={open.bill} householdId={id} accounts={accounts} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'goal' && (
        <ContributionDialog goals={goals} householdId={id} accounts={accounts} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'account' && (
        <AccountDialog householdId={id} currency={currency} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'newbill' && (
        <BillDialog householdId={id} categories={q.categories.data ?? []} accounts={accounts}
          onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'newgoal' && (
        <GoalDialog householdId={id} accounts={accounts} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

/** Spending by category, biggest first, on one tonal scale. */
function Breakdown({ rows, currency }: { rows: { category_name: string; actual: number }[]; currency: string }) {
  const ramp = ['#C7F36B', '#A9D45E', '#8AB150', '#6C8E43', '#516B36', '#3C4F2C']
  const spent = rows.filter(r => Number(r.actual) > 0).sort((a, b) => Number(b.actual) - Number(a.actual))
  const top = spent.slice(0, 5).map(r => ({ name: r.category_name, value: Number(r.actual) }))
  const rest = spent.slice(5).reduce((t, r) => t + Number(r.actual), 0)
  if (rest > 0) top.push({ name: 'Everything else', value: rest })
  const total = top.reduce((t, r) => t + r.value, 0)

  if (!total) return <p className="text-sm text-muted mt-4">Nothing spent yet this month.</p>

  const R = 52, C = 2 * Math.PI * R
  let offset = 0

  return (
    <div className="flex gap-4 items-center flex-wrap mt-3">
      <svg viewBox="0 0 140 140" className="w-[140px] h-[140px] shrink-0" role="img"
           aria-label={`Spending by category, ${money(total, currency)} in total`}>
        {top.map((r, i) => {
          const len = (r.value / total) * C
          const dash = `${Math.max(len - 1.5, 0).toFixed(2)} ${(C - len + 1.5).toFixed(2)}`
          const el = (
            <circle key={r.name} cx="70" cy="70" r={R} fill="none" stroke={ramp[i]} strokeWidth="17"
                    strokeDasharray={dash} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
          )
          offset += len
          return el
        })}
        <text x="70" y="66" textAnchor="middle" className="fill-ink font-semibold" style={{ fontSize: 16 }}>
          {Math.round(total / 1000)}k
        </text>
        <text x="70" y="82" textAnchor="middle" className="fill-muted font-mono" style={{ fontSize: 8.5 }}>
          SPENT · {currency}
        </text>
      </svg>
      <div className="flex-1 min-w-[170px] space-y-1.5">
        {top.map((r, i) => (
          <div key={r.name} className="flex items-center gap-2 text-[12.5px]">
            <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: ramp[i] }} />
            <span className="truncate">{r.name}</span>
            <b className="ml-auto font-medium num">{money(r.value, currency)}</b>
          </div>
        ))}
      </div>
    </div>
  )
}

const daysUntil = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 86_400_000))
