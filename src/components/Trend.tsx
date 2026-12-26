import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { moneyShort } from '@/lib/money'

type Point = { month: string; income: number; spend: number }

/** Restrained by design: two lines, a faint grid, no chrome. */
export default function Trend({ data, currency }: { data: Point[]; currency: string }) {
  return (
    <div className="h-[190px] -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--data)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--data)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false}
                 tick={{ fill: 'var(--muted)', fontSize: 11, fontFamily: 'DM Mono' }} />
          <YAxis width={46} tickLine={false} axisLine={false}
                 tickFormatter={v => moneyShort(Number(v), '').trim()}
                 tick={{ fill: 'var(--muted)', fontSize: 10, fontFamily: 'DM Mono' }} />
          <Tooltip
            cursor={{ stroke: 'var(--border)' }}
            contentStyle={{
              background: 'var(--card)', border: '1px solid var(--border)',
              borderRadius: 10, fontSize: 12, color: 'var(--text)',
            }}
            formatter={(value: number, name) => [moneyShort(Number(value), currency), name === 'income' ? 'Income' : 'Spend']} />
          <Area type="monotone" dataKey="income" stroke="var(--data)" strokeWidth={1.8} fill="url(#incomeFill)" />
          <Area type="monotone" dataKey="spend" stroke="var(--muted)" strokeWidth={1.4}
                strokeDasharray="3 3" fill="none" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
