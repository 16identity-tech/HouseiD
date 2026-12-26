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
