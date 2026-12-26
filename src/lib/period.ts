// Budget periods are calendar months for now. The household's
// period_start_day is honoured so a household paid mid-month can shift it.

export type Period = { startsOn: string; endsOn: string; label: string }

const iso = (d: Date) => d.toISOString().slice(0, 10)

export function monthPeriod(ref = new Date(), startDay = 1): Period {
  const y = ref.getFullYear()
  const m = ref.getMonth()
  const start = new Date(Date.UTC(y, m, startDay))
  if (ref.getDate() < startDay) start.setUTCMonth(start.getUTCMonth() - 1)
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1)
  end.setUTCDate(end.getUTCDate() - 1)
  return {
    startsOn: iso(start),
    endsOn: iso(end),
    label: start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  }
}

export function shiftMonth(p: Period, by: number): Period {
  const d = new Date(p.startsOn + 'T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() + by)
  return monthPeriod(d, d.getUTCDate())
}

export function daysLeft(p: Period, today = new Date()) {
  const end = new Date(p.endsOn + 'T00:00:00Z').getTime()
  return Math.max(0, Math.ceil((end - today.getTime()) / 86_400_000))
}

// ---------- quarters ----------
// A quarter is just the three calendar months it contains, so the monthly
// budget periods line up with it exactly and nothing has to be apportioned.

export type Quarter = { year: number; q: 1 | 2 | 3 | 4 }

export function currentQuarter(ref = new Date()): Quarter {
  return { year: ref.getFullYear(), q: (Math.floor(ref.getMonth() / 3) + 1) as 1 | 2 | 3 | 4 }
}

export function shiftQuarter({ year, q }: Quarter, by: number): Quarter {
  const n = (year * 4 + (q - 1)) + by
  return { year: Math.floor(n / 4), q: ((n % 4) + 1) as 1 | 2 | 3 | 4 }
}

export function quarterMonths({ year, q }: Quarter): Period[] {
  return [0, 1, 2].map(i => monthPeriod(new Date(Date.UTC(year, (q - 1) * 3 + i, 1))))
}

export function quarterRange(quarter: Quarter) {
  const months = quarterMonths(quarter)
  return { startsOn: months[0].startsOn, endsOn: months[2].endsOn, months }
}

export function quarterLabel({ year, q }: Quarter) { return `Q${q} ${year}` }

export function quarterSpan(quarter: Quarter) {
  const m = quarterMonths(quarter)
  const name = (p: Period) => p.label.split(' ')[0]
  return `${name(m[0])}–${name(m[2])} ${quarter.year}`
}

export function isFutureQuarter(quarter: Quarter, ref = new Date()) {
  const now = currentQuarter(ref)
  return quarter.year * 4 + quarter.q > now.year * 4 + now.q
}
