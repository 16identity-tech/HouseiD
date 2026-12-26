import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import {
  getCategories, getQuarterReport, type QuarterReport,
} from '@/lib/queries'
import {
  currentQuarter, shiftQuarter, quarterRange, quarterLabel, quarterSpan,
  isFutureQuarter, type Quarter,
} from '@/lib/period'
import { money } from '@/lib/money'
import { useHousehold } from '@/household/HouseholdProvider'
import { Button, Card, Empty, ErrorNote, Row, Skeleton, Stat } from '@/components/ui'

export default function Reports() {
  const { household } = useHousehold()
  const id = household!.id
  const currency = household!.base_currency
  const [quarter, setQuarter] = React.useState<Quarter>(() => currentQuarter())
  const range = React.useMemo(() => quarterRange(quarter), [quarter])

  const categories = useQuery({
    queryKey: ['categories', id],
    queryFn: () => getCategories(id),
  })
  const report = useQuery({
    queryKey: ['quarter', id, quarter.year, quarter.q],
    queryFn: () => getQuarterReport(id, range, categories.data ?? []),
    enabled: !!categories.data,
  })

  const atLatest = isFutureQuarter(shiftQuarter(quarter, 1))

  return (
    <div className="p-4 sm:p-5 space-y-6 pb-24">
      <header className="flex items-start gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-semibold">Reports</h1>
          <p className="text-xs text-muted mt-0.5">{quarterSpan(quarter)}</p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-line bg-card p-1">
          <button aria-label="Previous quarter" className="p-1.5 rounded-lg hover:bg-surface"
            onClick={() => setQuarter(q => shiftQuarter(q, -1))}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2 text-sm font-medium num tabular-nums">{quarterLabel(quarter)}</span>
          <button aria-label="Next quarter" disabled={atLatest}
            className="p-1.5 rounded-lg hover:bg-surface disabled:opacity-30 disabled:hover:bg-transparent"
            onClick={() => setQuarter(q => shiftQuarter(q, 1))}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {report.isError && <ErrorNote error={report.error} />}
      {report.isLoading && <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>}
      {report.data && <ReportBody report={report.data} currency={currency} quarter={quarter} />}
    </div>
  )
}

export function ReportBody({ report, currency, quarter }: {
  report: QuarterReport; currency: string; quarter: Quarter
}) {
  const { income, spend, planned, months, lines } = report
  const net = income - spend
  const rate = income > 0 ? Math.round((net / income) * 100) : 0
  const peak = Math.max(1, ...months.map(m => Math.max(m.income, m.spend)))

  if (report.transactions === 0 && planned === 0) {
    return <Empty title="Nothing in this quarter yet"
      body="Once there is spending on record, the quarter's figures appear here." />
  }

  // by group, so the report reads the way the planner is laid out
  const groups = new Map<string, { planned: number; actual: number; lines: typeof lines }>()
  for (const l of lines) {
    const g = groups.get(l.group) ?? { planned: 0, actual: 0, lines: [] }
    g.planned += l.planned; g.actual += l.actual; g.lines.push(l)
    groups.set(l.group, g)
  }
  const byGroup = [...groups.entries()].sort((a, b) => b[1].actual - a[1].actual)
  const widest = Math.max(1, ...byGroup.map(([, g]) => Math.max(g.planned, g.actual)))

  const over = lines.filter(l => l.planned > 0 && l.actual > l.planned)
    .sort((a, b) => (b.actual - b.planned) - (a.actual - a.planned)).slice(0, 5)
  const unspent = lines.filter(l => l.planned > 0 && l.actual < l.planned * 0.5)
    .sort((a, b) => (b.planned - b.actual) - (a.planned - a.actual)).slice(0, 5)

  return (
    <>
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat size="sm" label="Income" value={money(income, currency)} tone="ok" />
        <Stat size="sm" label="Spent" value={money(spend, currency)}
          sub={planned > 0 ? `${Math.round((spend / planned) * 100)}% of the ${money(planned, currency)} planned` : undefined} />
        <Stat size="sm" label={net >= 0 ? 'Kept' : 'Shortfall'} value={money(Math.abs(net), currency)}
          tone={net >= 0 ? 'data' : 'warn'} />
        <Stat size="sm" label="Savings rate" value={income > 0 ? `${rate}%` : '—'}
          sub={income > 0 ? undefined : 'No income recorded this quarter'} />
      </section>

      <section>
        <h2 className="text-base mb-3">Month by month</h2>
        <Card className="p-4 space-y-4">
          {months.map(m => (
            <div key={m.startsOn}>
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-sm font-medium">{m.label}</span>
                <span className="text-xs text-muted num">
                  <span className="text-ok">+{money(m.income, currency)}</span>
                  {' · '}−{money(m.spend, currency)}
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 rounded-sm bg-surface overflow-hidden">
                  <div className="h-full rounded-sm bg-ok" style={{ width: `${(m.income / peak) * 100}%` }} />
                </div>
                <div className="h-2 rounded-sm bg-surface overflow-hidden">
                  <div className="h-full rounded-sm bg-data" style={{ width: `${(m.spend / peak) * 100}%` }} />
                </div>
              </div>
            </div>
          ))}
          <p className="text-[11px] text-muted pt-1">Top bar is income, bottom is spending, both to the same scale.</p>
        </Card>
      </section>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Where it went</h2>
          <p className="text-xs text-muted">{lines.length} categories</p>
          <Button variant="secondary" size="sm" className="ml-auto"
            onClick={() => downloadCsv(report, quarter, currency)}>
            <Download className="w-3.5 h-3.5" /> CSV
          </Button>
        </div>
        <Card className="p-0">
          {byGroup.map(([name, g]) => (
            <details key={name} className="border-b border-line last:border-0 group">
              <summary className="flex items-center gap-3 px-4 py-3 cursor-pointer list-none hover:bg-surface/60">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">{name}</div>
                  <div className="mt-1.5 h-1.5 rounded-sm bg-surface overflow-hidden">
                    <div className={`h-full rounded-sm ${g.actual > g.planned && g.planned > 0 ? 'bg-danger' : 'bg-data'}`}
                      style={{ width: `${(g.actual / widest) * 100}%` }} />
                  </div>
                </div>
                <div className="text-right min-w-[150px]">
                  <div className="text-sm font-semibold num">
                    {money(g.actual, currency)}
                    {g.planned > 0 && <span className="text-muted font-normal"> / {money(g.planned, currency)}</span>}
                  </div>
                  <div className={`text-[11px] num ${g.actual > g.planned && g.planned > 0 ? 'text-danger' : 'text-muted'}`}>
                    {g.planned === 0 ? 'unplanned'
                      : g.actual > g.planned ? `${money(g.actual - g.planned, currency)} over`
                      : `${money(g.planned - g.actual, currency)} left`}
                  </div>
                </div>
              </summary>
              {g.lines.map(l => (
                <Row key={l.categoryId} className="pl-8 bg-surface/40">
                  <div className="flex-1 min-w-0 text-sm truncate">{l.name}</div>
                  <div className="text-right text-sm num">
                    {money(l.actual, currency)}
                    {l.planned > 0 && <span className="text-muted"> / {money(l.planned, currency)}</span>}
                  </div>
                </Row>
              ))}
            </details>
          ))}
        </Card>
      </section>

      {(over.length > 0 || unspent.length > 0) && (
        <section className="grid gap-3 lg:grid-cols-2">
          {over.length > 0 && (
            <Card className="p-4">
              <div className="label-xs mb-2.5">Ran over</div>
              {over.map(l => (
                <div key={l.categoryId} className="flex items-baseline gap-3 py-1.5 text-sm">
                  <span className="flex-1 truncate">{l.name}</span>
                  <span className="num text-danger">+{money(l.actual - l.planned, currency)}</span>
                </div>
              ))}
            </Card>
          )}
          {unspent.length > 0 && (
            <Card className="p-4">
              <div className="label-xs mb-2.5">Barely touched</div>
              {unspent.map(l => (
                <div key={l.categoryId} className="flex items-baseline gap-3 py-1.5 text-sm">
                  <span className="flex-1 truncate">{l.name}</span>
                  <span className="num text-muted">{money(l.planned - l.actual, currency)} unspent</span>
                </div>
              ))}
              <p className="text-[11px] text-muted mt-2">
                Worth checking: either the money is going somewhere else, or the plan is too generous.
              </p>
            </Card>
          )}
        </section>
      )}
    </>
  )
}

function downloadCsv(report: QuarterReport, quarter: Quarter, currency: string) {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const rows = [
    ['Group', 'Category', `Planned (${currency})`, `Actual (${currency})`, `Difference (${currency})`],
    ...report.lines.map(l => [l.group, l.name, l.planned, l.actual, l.planned - l.actual]),
    [],
    ['Income', '', '', report.income, ''],
    ['Spent', '', report.planned, report.spend, report.planned - report.spend],
    ['Kept', '', '', report.income - report.spend, ''],
  ]
  const csv = rows.map(r => r.map(esc).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `house-dengeal-${quarterLabel(quarter).replace(' ', '-').toLowerCase()}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
