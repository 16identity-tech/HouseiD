import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { moneyShort } from '@/lib/money'

type Point = { month: string; income: number; spend: number }

/**
 * Income is the filled shape — the thing you read at a glance — drawn with a
 * bright stroke over a fill that fades into the card. Spend is the pale line
 * across it. Green stays the data colour; the warmth belongs to the brand.
 */
export default function Trend({ data, currency, height = 210 }: {
  data: Point[]; currency: string; height?: number
}) {
  return (
    <div style={{ height }} className="-ml-2 -mr-1">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 6, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--data)" stopOpacity={0.55} />
              <stop offset="52%" stopColor="var(--data)" stopOpacity={0.16} />
              <stop offset="100%" stopColor="var(--data)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 6" vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} dy={6}
                 tick={{ fill: 'var(--muted)', fontSize: 11, fontFamily: 'DM Mono' }} />
          <YAxis width={48} tickLine={false} axisLine={false} orientation="right"
                 tickFormatter={v => moneyShort(Number(v), '').trim()}
                 tick={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'DM Mono' }} />
          <Tooltip
            cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
            contentStyle={{
              background: 'var(--card2)', border: '1px solid var(--border)',
              borderRadius: 14, fontSize: 12, color: 'var(--text)',
              boxShadow: '0 16px 36px -20px rgba(0,0,0,.95)', padding: '8px 12px',
            }}
            labelStyle={{ color: 'var(--muted)', fontSize: 11, marginBottom: 2 }}
            formatter={(value: number, name) => [moneyShort(Number(value), currency), name === 'income' ? 'Income' : 'Spend']} />
          <Area type="monotone" dataKey="income" stroke="var(--data)" strokeWidth={2.4}
                fill="url(#incomeFill)"
                activeDot={{ r: 4.5, fill: 'var(--text)', stroke: 'var(--card)', strokeWidth: 3 }} />
          <Area type="monotone" dataKey="spend" stroke="var(--muted)" strokeWidth={1.5}
                strokeDasharray="4 4" fill="none" activeDot={{ r: 3.5, fill: 'var(--muted)' }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
