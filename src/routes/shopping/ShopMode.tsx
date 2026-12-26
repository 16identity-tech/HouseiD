import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft } from 'lucide-react'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  getAccounts, getBudget, getCategories, recordShop,
  type ShoppingItem, type ShoppingList,
} from '@/lib/queries'
import { money } from '@/lib/money'
import { Button, Card, Dialog, Row } from '@/components/ui'

/**
 * One trip, one till receipt, one transaction. The database takes several
 * purchase records against that transaction, each still pointing at the
 * thing that was needed.
 */
export default function ShopMode({
  list, items, householdId, currency, onClose,
}: {
  list: ShoppingList; items: ShoppingItem[]; householdId: string; currency: string; onClose: () => void
}) {
  const { period } = useHousehold()
  const qc = useQueryClient()
  const [picked, setPicked] = React.useState<Record<string, boolean>>({})
  const [paid, setPaid] = React.useState<Record<string, string>>({})
  const [receipt, setReceipt] = React.useState<{ count: number; total: number; needs: number } | null>(null)

  const accounts = useQuery({ queryKey: ['accounts', householdId], queryFn: () => getAccounts(householdId) })
  const categories = useQuery({ queryKey: ['categories', householdId], queryFn: () => getCategories(householdId) })
  const budget = useQuery({ queryKey: ['budget', householdId, period.startsOn], queryFn: () => getBudget(householdId, period) })

  const category = (categories.data ?? []).find(c => c.name.toLowerCase() === list.name.toLowerCase())
    ?? (categories.data ?? []).find(c => /grocer|supplies/i.test(c.name))
  const line = (budget.data ?? []).find(b => b.category_id === category?.id)
  const left = line ? Number(line.allocated) - Number(line.actual) : null

  const lines = items
    .filter(i => picked[i.id])
    .map(i => ({ item: i, paid: paid[i.id] === undefined || paid[i.id] === ''
      ? Number(i.estimated_price ?? 0) : Math.abs(Number(paid[i.id])) }))
  const total = lines.reduce((t, l) => t + l.paid * Number(l.item.quantity), 0)
  const over = left !== null && total > left

  const record = useMutation({
    mutationFn: () => recordShop({
      householdId, listName: list.name,
      categoryId: category?.id ?? null,
      accountId: accounts.data?.find(a => !a.is_savings)?.account_id ?? null,
      lines,
    }),
    onSuccess: async () => {
      setReceipt({ count: lines.length, total, needs: lines.filter(l => l.item.need_id).length })
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['shopping'] }),
        qc.invalidateQueries({ queryKey: ['needs-all'] }),
        qc.invalidateQueries({ queryKey: ['tx'] }),
        qc.invalidateQueries({ queryKey: ['budget'] }),
        qc.invalidateQueries({ queryKey: ['accounts'] }),
        qc.invalidateQueries({ queryKey: ['flow'] }),
      ])
    },
  })

  if (receipt) {
    return (
      <Dialog title="Shop recorded" onClose={onClose}>
        <div className="flex items-center gap-2.5 mb-4">
          <span className="w-2.5 h-2.5 rounded-full bg-ok" />
          <p className="text-[13px] m-0">{receipt.count} items, {money(receipt.total, currency)}, one transaction.</p>
        </div>
        <ol className="space-y-0 mb-2">
          <Step title="Needs" sub={`${receipt.needs} family needs marked met, all kept on record`} />
          <Step title="Shopping items" sub={`${receipt.count} marked purchased with what was actually paid`} />
          <Step title="Budget" sub={`${category?.name ?? 'Uncategorised'} — ${money(receipt.total, currency)} this month`} />
          <Step title="Transaction" sub="One record for the whole trip" />
          <Step title="Purchase records" sub={`${receipt.count} rows, each pointing at what was needed`} last />
        </ol>
        <Button size="lg" onClick={onClose}>Done</Button>
      </Dialog>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 bg-surface border border-line rounded-xl px-3.5 py-3 sticky top-[57px] md:top-[66px] z-10">
        <Button variant="secondary" size="sm" onClick={onClose}><ChevronLeft size={14} /> Lists</Button>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold truncate">{list.name}</div>
          <div className="text-[11.5px] text-muted">{lines.length} of {items.length} in the trolley</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold num">{money(total, currency)}</div>
          <div className={`text-[11px] ${over ? 'text-danger' : 'text-muted'}`}>
            {left === null ? '' : over
              ? `${money(total - left, currency)} over ${category?.name}`
              : `${money(left - total, currency)} left in ${category?.name}`}
          </div>
        </div>
      </div>

      <Card className="p-0">
        {items.map(i => {
          const on = Boolean(picked[i.id])
          return (
            <Row key={i.id} className="cursor-pointer gap-3 py-3.5">
              <input type="checkbox" checked={on}
                onChange={e => setPicked(p => ({ ...p, [i.id]: e.target.checked }))}
                className="w-[21px] h-[21px] shrink-0 accent-[color:var(--data)]" />
              <label className="flex-1 min-w-0 cursor-pointer"
                     onClick={() => setPicked(p => ({ ...p, [i.id]: !on }))}>
                <span className={`block text-sm font-medium truncate ${on ? 'text-muted line-through' : ''}`}>
                  {i.title}{Number(i.quantity) > 1 ? ` ×${i.quantity}` : ''}
                </span>
                <span className="block text-[11px] text-muted">
                  est. {money(Number(i.estimated_price ?? 0), i.currency)}
                  {i.family_profiles?.name ? ` · for ${i.family_profiles.name}` : ''}
                </span>
              </label>
              <input type="number" inputMode="numeric" aria-label="What it actually cost"
                placeholder={String(Math.round(Number(i.estimated_price ?? 0)))}
                value={paid[i.id] ?? ''}
                onChange={e => setPaid(p => ({ ...p, [i.id]: e.target.value }))}
                className="w-[84px] bg-card border border-line rounded-lg px-2.5 py-1.5 text-sm text-right num" />
            </Row>
          )
        })}
      </Card>

      {record.error && (
        <p className="text-sm text-danger">
          {record.error instanceof Error ? record.error.message : 'That did not save.'}
        </p>
      )}
      <div className="flex gap-2.5">
        <Button variant="secondary" className="flex-1" onClick={onClose}>Not finished</Button>
        <Button className="flex-[2]" disabled={!lines.length || record.isPending} onClick={() => record.mutate()}>
          {record.isPending ? 'Recording…' : `Record the shop · ${money(total, currency)}`}
        </Button>
      </div>
      <p className="text-xs text-muted">
        One trip becomes one transaction covering every item ticked, each still linked to the thing that was needed.
      </p>
    </div>
  )
}

const Step = ({ title, sub, last }: { title: string; sub: string; last?: boolean }) => (
  <li className="flex gap-3 items-start">
    <span className="w-5 flex flex-col items-center shrink-0">
      <span className="w-2 h-2 rounded-full bg-data mt-[5px]" />
      {!last && <span className="flex-1 w-px bg-line min-h-[16px]" />}
    </span>
    <span className="pb-3.5 block">
      <span className="block text-[13px] font-medium">{title}</span>
      <span className="block text-[11.5px] text-muted mt-0.5">{sub}</span>
    </span>
  </li>
)
