// One place that turns numbers into money. Nothing formats currency inline.

export function money(amount: number | null | undefined, currency = 'KES') {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—'
  return `${currency} ${Math.round(amount).toLocaleString('en-US')}`
}

export function moneyShort(amount: number, currency = 'KES') {
  if (Math.abs(amount) >= 1000) {
    const k = amount / 1000
    return `${currency} ${k.toFixed(Math.abs(k) >= 100 ? 0 : 1).replace(/\.0$/, '')}k`
  }
  return money(amount, currency)
}

export const pct = (part: number, whole: number) =>
  whole <= 0 ? 0 : Math.round((part / whole) * 100)
