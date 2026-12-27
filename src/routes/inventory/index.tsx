import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  getFamily, getItemCategories, getItems, getRooms, itemValue, type Item,
} from '@/lib/queries'
import { money } from '@/lib/money'
import { Button, Card, CardHead, Empty, ErrorNote, EstimateTag, Pill, Row, Skeleton, Stat } from '@/components/ui'
import { ItemDialog, RegisterDialog } from './dialogs'
import { ItemThumb } from './ItemThumb'

const RAMP = ['#C7F36B', '#A9D45E', '#8AB150', '#6C8E43', '#516B36', '#3C4F2C']
const daysUntil = (iso: string) =>
  Math.ceil((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 86_400_000)

export default function Inventory() {
  const { household, can } = useHousehold()
  const id = household!.id
  const currency = household!.base_currency
  const [search, setSearch] = React.useState('')
  const [room, setRoom] = React.useState('All rooms')
  const [cat, setCat] = React.useState('All')
  const [noPhoto, setNoPhoto] = React.useState(false)
  const [sort, setSort] = React.useState<'value' | 'new' | 'name' | 'room'>('value')
  const [open, setOpen] = React.useState<Item | null>(null)
  const [registering, setRegistering] = React.useState(false)

  const items = useQuery({ queryKey: ['items', id], queryFn: () => getItems(id) })
  const rooms = useQuery({ queryKey: ['rooms', id], queryFn: () => getRooms(id) })
  const cats = useQuery({ queryKey: ['itemcats', id], queryFn: () => getItemCategories(id) })
  const family = useQuery({ queryKey: ['family', id], queryFn: () => getFamily(id) })

  const error = items.error ?? rooms.error ?? cats.error ?? family.error
  if (error) return <ErrorNote error={error} />
  if (items.isLoading) return <Skeleton className="h-64" />

  const all = items.data ?? []
  // Without `&& !registering` the empty state keeps rendering after the button
  // is pressed, and the dialog below never mounts — a dead button, and the only
  // one a new household ever sees. Documents and the planner guard it the same way.
  if (!all.length && !registering) {
    return <Empty title="Nothing registered yet"
      body="Register what the household owns, room by room. A photograph and what you paid are enough to start."
      action={can.write ? <Button onClick={() => setRegistering(true)}>Register an item</Button> : undefined} />
  }

  const live = all.filter(i => !['sold', 'donated', 'disposed', 'lost'].includes(i.status))
  const estimated = live.reduce((t, i) => t + itemValue(i).amount, 0)
  const paid = all.reduce((t, i) => t + Number(i.purchase_price ?? 0), 0)
  const expiring = all.flatMap(i => i.warranties.map(w => ({ i, w })))
    .filter(x => daysUntil(x.w.expires_on) > 0 && daysUntil(x.w.expires_on) < 180)
    .sort((a, b) => a.w.expires_on.localeCompare(b.w.expires_on))
  const missing = all.filter(i => !i.item_images.length).length

  const byCategory = Object.entries(
    live.reduce<Record<string, number>>((acc, i) => {
      const key = i.inventory_categories?.name ?? 'Uncategorised'
      acc[key] = (acc[key] ?? 0) + itemValue(i).amount
      return acc
    }, {})).sort((a, b) => b[1] - a[1])
  const max = byCategory[0]?.[1] ?? 1

  const needle = search.trim().toLowerCase()
  const shown = all
    .filter(i =>
      (room === 'All rooms' || i.locations?.name === room) &&
      (cat === 'All' || i.inventory_categories?.name === cat) &&
      (!noPhoto || !i.item_images.length) &&
      (!needle || `${i.name} ${i.inventory_categories?.name ?? ''} ${i.locations?.name ?? ''} ${i.serial_number ?? ''}`
        .toLowerCase().includes(needle)))
    .sort((a, b) => ({
      value: () => itemValue(b).amount - itemValue(a).amount,
      new: () => (b.acquired_on ?? '').localeCompare(a.acquired_on ?? ''),
      name: () => a.name.localeCompare(b.name),
      room: () => (a.locations?.name ?? '').localeCompare(b.locations?.name ?? ''),
    })[sort]())

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Registered" value={String(all.length)}
              sub={`${rooms.data?.length ?? 0} rooms · ${cats.data?.length ?? 0} categories`} />
        <Stat label="Paid in total" value={money(paid, currency)} sub="Original acquisition value" />
        <Stat label="Worth today" value={money(estimated, currency)} sub={<EstimateTag />} />
        <Stat label="Warranties ending" value={String(expiring.length)}
              tone={expiring.length ? 'warn' : undefined} sub="Within six months" />
      </div>

      {expiring.length > 0 && (
        <Card className="p-0">
          <CardHead title="Warranty watch" action={<Pill tone="warn">{expiring.length}</Pill>} />
          {expiring.map(({ i, w }) => (
            <Row key={w.id} className="cursor-pointer" onClick={() => setOpen(i)}>
              <span className={`w-[7px] h-[7px] rounded-full shrink-0 ${daysUntil(w.expires_on) < 60 ? 'bg-warn' : 'bg-line'}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{i.name}</div>
                <div className="text-[11px] text-muted">{i.locations?.name ?? 'No room'} · cover ends {w.expires_on}</div>
              </div>
              <Pill tone={daysUntil(w.expires_on) < 60 ? 'warn' : 'neutral'}>{daysUntil(w.expires_on)} days</Pill>
            </Row>
          ))}
        </Card>
      )}

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Value by category</h2>
          <p className="text-xs text-muted">Estimated · {currency}</p>
        </div>
        <Card className="p-4 space-y-2.5">
          {byCategory.map(([name, value], i) => (
            <div key={name} className="flex items-center gap-3">
              <span className="w-[108px] shrink-0 text-xs text-muted truncate">{name}</span>
              <span className="flex-1 h-2 rounded bg-bg overflow-hidden">
                <span className="block h-full rounded" style={{ width: `${(value / max) * 100}%`, background: RAMP[Math.min(i, 5)] }} />
              </span>
              <span className="w-[72px] text-right text-xs num">{Math.round(value).toLocaleString('en-US')}</span>
            </div>
          ))}
        </Card>
      </section>

      <section>
        <div className="flex items-baseline gap-2.5 mb-3">
          <h2 className="text-base">Catalogue</h2>
          <p className="text-xs text-muted">{shown.length} of {all.length}</p>
          {can.write && <Button size="sm" className="ml-auto" onClick={() => setRegistering(true)}>+ Register an item</Button>}
        </div>

        <div className="flex gap-2 mb-3">
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search names, rooms, serial numbers…"
            className="flex-1 bg-card border border-line rounded-xl px-3.5 py-2.5 text-sm placeholder:text-muted/70" />
          <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}
            className="bg-card border border-line rounded-xl px-3 text-sm">
            <option value="value">Most valuable</option>
            <option value="new">Newest</option>
            <option value="name">By name</option>
            <option value="room">By room</option>
          </select>
        </div>

        <Chips value={room} onChange={setRoom} options={['All rooms', ...(rooms.data ?? []).map(r => r.name)]} />
        <div className="flex gap-1.5 overflow-x-auto mb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {['All', ...(cats.data ?? []).map(c => c.name)].map(c => (
            <Chip key={c} active={cat === c} onClick={() => setCat(c)}>{c}</Chip>
          ))}
          {missing > 0 && (
            <Chip active={noPhoto} onClick={() => setNoPhoto(v => !v)}>No photograph · {missing}</Chip>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5 lg:gap-3">
          {shown.map(i => {
            const v = itemValue(i)
            const warranty = i.warranties[0]
            const days = warranty ? daysUntil(warranty.expires_on) : null
            return (
              <button key={i.id} onClick={() => setOpen(i)}
                className="text-left bg-card border border-line rounded-xl overflow-hidden hover:border-[#454a4b] transition">
                <div className="relative aspect-[4/3] border-b border-line">
                  <ItemThumb item={i} />
                  <span className="absolute top-2 left-2"><Pill>{i.inventory_categories?.name ?? 'Other'}</Pill></span>
                  <span className="absolute top-2 right-2">
                    {i.status === 'under_maintenance' ? <Pill tone="warn">Service</Pill>
                      : days !== null && days > 0 && days < 90 ? <Pill tone="warn">{days}d</Pill>
                      : !i.item_images.length ? <Pill>No photo</Pill> : null}
                  </span>
                </div>
                <div className="p-2.5">
                  <div className="text-[13px] font-medium leading-snug line-clamp-2 min-h-[34px]">{i.name}</div>
                  <div className="text-[11px] text-muted mt-1 truncate">
                    {i.locations?.name ?? 'No room'} · {i.family_profiles?.name ?? 'Household'}
                  </div>
                  <div className="text-sm font-semibold num mt-1.5">{money(v.amount, currency)}</div>
                  <div className="text-[10.5px] text-muted num">
                    paid {money(Number(i.purchase_price ?? 0), currency)}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
        {shown.length === 0 && <p className="text-sm text-muted text-center py-8">Nothing matches.</p>}
      </section>

      {open && (
        <ItemDialog item={open} householdId={id} currency={currency}
          people={family.data ?? []} rooms={rooms.data ?? []}
          onClose={() => setOpen(null)} />
      )}
      {registering && (
        <RegisterDialog householdId={id} rooms={rooms.data ?? []} categories={cats.data ?? []}
          people={family.data ?? []} onClose={() => setRegistering(false)} />
      )}
    </div>
  )
}

function Chips({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto mb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map(o => <Chip key={o} active={value === o} onClick={() => onChange(o)}>{o}</Chip>)}
    </div>
  )
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium ${
        active ? 'bg-data/[0.14] border-data/30 text-data' : 'bg-card border-line text-muted'}`}>
      {children}
    </button>
  )
}
