import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  addNeed, addSize, getFamily, getItems, getLists, getNeeds, getSizes, itemValue, updateItem, updateNeed,
  type Need, type NeedStatusValue, type Size,
} from '@/lib/queries'
import type { FamilyProfile } from '@/lib/types'
import { money } from '@/lib/money'
import { Button, Card, Dialog, Empty, ErrorNote, Field, Pill, Row, Select, Skeleton } from '@/components/ui'

const STATUSES: { value: NeedStatusValue; label: string }[] = [
  { value: 'have_it', label: 'Have it' },
  { value: 'running_low', label: 'Running low' },
  { value: 'needs_replacement', label: 'Needs replacement' },
  { value: 'outgrown', label: 'Outgrown' },
  { value: 'wishlist', label: 'Wishlist' },
  { value: 'no_longer_needed', label: 'No longer needed' },
]
const label = (s: string) => STATUSES.find(x => x.value === s)?.label ?? s.replace(/_/g, ' ')
const tone = (s: string) => s === 'have_it' ? 'ok' : s === 'running_low' ? 'warn'
  : s === 'wishlist' || s === 'no_longer_needed' ? 'neutral' : 'danger'

export default function Family() {
  const { household, can } = useHousehold()
  const id = household!.id
  const currency = household!.base_currency
  const [adding, setAdding] = React.useState<FamilyProfile | null>(null)
  const [openNeed, setOpenNeed] = React.useState<{ need: Need; person: FamilyProfile } | null>(null)
  const [sizesFor, setSizesFor] = React.useState<FamilyProfile | null>(null)

  const family = useQuery({ queryKey: ['family', id], queryFn: () => getFamily(id) })
  const needs = useQuery({ queryKey: ['needs-all', id], queryFn: () => getNeeds(id) })
  const sizes = useQuery({ queryKey: ['sizes', id], queryFn: () => getSizes(id) })
  const items = useQuery({ queryKey: ['items', id], queryFn: () => getItems(id) })

  const error = family.error ?? needs.error ?? sizes.error ?? items.error
  if (error) return <ErrorNote error={error} />
  if (family.isLoading) return <Skeleton className="h-64" />

  const people = family.data ?? []
  if (!people.length) {
    return <Empty title="No one added yet"
      body="Add the adults and children who live here. Children are profiles the adults manage, not accounts." />
  }

  return (
    <div className="space-y-4">
      <p className="bg-surface border border-line border-l-2 border-l-brand rounded-lg px-3.5 py-2.5 text-xs text-muted">
        <b className="text-ink font-medium">Children are profiles, not accounts.</b> Both adults manage them.
        Belongings come straight from the home inventory, so a thing is only ever recorded once.
      </p>

      {people.map(p => {
        const theirs = (items.data ?? []).filter(i => i.owner_member_id === p.id && i.status !== 'disposed')
        const worth = theirs.reduce((t, i) => t + itemValue(i).amount, 0)
        const mine = (needs.data ?? []).filter(n => n.member_id === p.id)
        const open = mine.filter(n => n.status !== 'have_it' && n.status !== 'no_longer_needed')
        const cost = open.filter(n => n.status !== 'wishlist').reduce((t, n) => t + Number(n.estimated_cost ?? 0), 0)
        const accent = p.accent_colour ?? '#929997'
        const latest = latestSizes((sizes.data ?? []).filter(s => s.member_id === p.id))

        return (
          <Card key={p.id} className="p-0 overflow-hidden">
            <div className="relative flex items-center gap-3 px-4 py-3.5 border-b border-line">
              <span className="absolute left-0 inset-y-0 w-[2px]" style={{ background: accent }} />
              <div className="w-10 h-10 rounded-full grid place-items-center font-semibold border shrink-0"
                   style={{ color: accent, borderColor: accent, background: `color-mix(in srgb, ${accent} 12%, transparent)` }}>
                {p.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base truncate">{p.name}</h3>
                <div className="text-xs text-muted truncate">
                  {p.relationship ?? (p.is_adult ? 'Adult' : 'Child')}{p.user_id ? ' · has an account' : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[12.5px] font-medium">{open.length} open</div>
                <div className="text-[11px] text-muted num">est. {money(cost, currency)}</div>
              </div>
              {can.write && <Button variant="secondary" size="sm" onClick={() => setAdding(p)}>+ Need</Button>}
            </div>

            <div className="grid md:grid-cols-2">
              <div className="md:border-r border-line border-b md:border-b-0">
                <SubHead label="My needs" right={<Pill>{mine.length}</Pill>} />
                {mine.length === 0
                  ? <p className="p-4 text-center text-sm text-muted">Nothing outstanding.</p>
                  : mine.map(n => (
                      <Row key={n.id}>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{n.title}</div>
                          <div className="text-[11px] text-muted">
                            {n.estimated_cost ? `est. ${money(Number(n.estimated_cost), n.currency)} · ` : ''}{n.priority} priority
                          </div>
                        </div>
                        <Pill tone={tone(n.status)}>{label(n.status)}</Pill>
                        {can.write && (
                          <Button variant="secondary" size="sm" onClick={() => setOpenNeed({ need: n, person: p })}>Open</Button>
                        )}
                      </Row>
                    ))}
              </div>

              <div>
                <SubHead label="My belongings" right={<Pill>{theirs.length} · {money(worth, currency)}</Pill>} />
                {theirs.length === 0
                  ? <p className="p-4 text-center text-sm text-muted">Nothing registered to them yet.</p>
                  : theirs.map(i => (
                      <Row key={i.id}>
                        <span className="w-[7px] h-[7px] rounded-full shrink-0 opacity-60" style={{ background: accent }} />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{i.name}</div>
                          <div className="text-[11px] text-muted num">
                            {i.locations?.name ?? 'No room'} · {money(itemValue(i).amount, currency)}
                          </div>
                        </div>
                      </Row>
                    ))}
                <SubHead label="Sizes" right={
                  can.write ? <button onClick={() => setSizesFor(p)} className="text-brand text-xs font-medium">Update</button> : undefined} />
                <div className="flex gap-1.5 flex-wrap px-4 py-3">
                  {latest.length === 0 && <span className="text-sm text-muted">Nothing measured yet.</span>}
                  {latest.map(s => (
                    <Pill key={s.kind}>{s.kind} · {s.value}<span className="opacity-60"> · {s.measured_on}</span></Pill>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        )
      })}

      {adding && <AddNeedDialog person={adding} householdId={id} onClose={() => setAdding(null)} />}
      {openNeed && <NeedDialog {...openNeed} people={people} items={items.data ?? []} onClose={() => setOpenNeed(null)} />}
      {sizesFor && (
        <SizesDialog person={sizesFor} householdId={id}
          history={(sizes.data ?? []).filter(s => s.member_id === sizesFor.id)}
          onClose={() => setSizesFor(null)} />
      )}
    </div>
  )
}

function latestSizes(rows: Size[]) {
  const seen = new Map<string, Size>()
  for (const s of rows) if (!seen.has(s.kind)) seen.set(s.kind, s)
  return [...seen.values()]
}

const SubHead = ({ label, right }: { label: string; right?: React.ReactNode }) => (
  <div className="flex items-center gap-2 px-4 py-2.5 bg-surface border-b border-line">
    <span className="label-xs flex-1">{label}</span>{right}
  </div>
)

function useFamilyMutation<T>(fn: (input: T) => Promise<unknown>, done: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['needs-all'] }),
        qc.invalidateQueries({ queryKey: ['needs'] }),
        qc.invalidateQueries({ queryKey: ['sizes'] }),
        qc.invalidateQueries({ queryKey: ['items'] }),
        qc.invalidateQueries({ queryKey: ['shopping'] }),
      ])
      done()
    },
  })
}

function AddNeedDialog({ person, householdId, onClose }: {
  person: FamilyProfile; householdId: string; onClose: () => void
}) {
  const lists = useQuery({ queryKey: ['lists', householdId], queryFn: () => getLists(householdId) })
  const childList = (lists.data ?? []).find(l => /child/i.test(l.name)) ?? lists.data?.[0]
  const [title, setTitle] = React.useState('')
  const [status, setStatus] = React.useState<NeedStatusValue>('needs_replacement')
  const [priority, setPriority] = React.useState<'low' | 'medium' | 'high'>('medium')
  const [cost, setCost] = React.useState('')
  const [neededBy, setNeededBy] = React.useState('')
  const [toList, setToList] = React.useState(true)
  const save = useFamilyMutation(addNeed, onClose)

  return (
    <Dialog title={`What does ${person.name} need?`} onClose={onClose}>
      <Field label="What" value={title} onChange={e => setTitle(e.target.value)} placeholder="Rain boots, size 28" />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Select label="Where it stands" value={status} onChange={e => setStatus(e.target.value as NeedStatusValue)}>
          {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Select label="Priority" value={priority} onChange={e => setPriority(e.target.value as typeof priority)}>
          {['high', 'medium', 'low'].map(p => <option key={p} value={p}>{p}</option>)}
        </Select>
        <Field label="Rough cost" type="number" inputMode="numeric" value={cost} onChange={e => setCost(e.target.value)} />
        <Field label="Needed by" type="date" value={neededBy} onChange={e => setNeededBy(e.target.value)} />
      </div>
      <label className="flex items-center gap-3 bg-card border border-line rounded-lg p-3 mb-3.5">
        <input type="checkbox" className="w-[18px] h-[18px] accent-[color:var(--brand)]"
               checked={toList} onChange={e => setToList(e.target.checked)} />
        <span className="flex-1">
          <span className="block text-[13px] font-medium">Put it on the shopping list</span>
          <span className="block text-xs text-muted mt-0.5">
            {childList?.name ?? 'A list'} · the need record stays here either way
          </span>
        </span>
      </label>
      <Button size="lg" disabled={save.isPending || !title.trim()}
        onClick={() => save.mutate({
          householdId, memberId: person.id, title: title.trim(), status, priority,
          cost: cost === '' ? null : Math.abs(Number(cost)),
          neededBy: neededBy || null,
          listId: toList ? childList?.id ?? null : null,
          memberName: person.name,
        })}>
        {save.isPending ? 'Saving…' : 'Save the need'}
      </Button>
    </Dialog>
  )
}

function NeedDialog({ need, person, people, items, onClose }: {
  need: Need; person: FamilyProfile; people: FamilyProfile[]
  items: { id: string; name: string; owner_member_id: string | null }[]; onClose: () => void
}) {
  const [status, setStatus] = React.useState<NeedStatusValue>(need.status)
  const [passTo, setPassTo] = React.useState(people.find(p => p.id !== person.id)?.id ?? '')
  const theirs = items.filter(i => i.owner_member_id === person.id)
  const [itemId, setItemId] = React.useState(theirs[0]?.id ?? '')

  const save = useFamilyMutation(async () => {
    await updateNeed(need.id, {
      status,
      resolved_at: status === 'have_it' || status === 'no_longer_needed' ? new Date().toISOString() : null,
    })
    // Passing an outgrown thing on moves the item but keeps its history.
    if (status === 'outgrown' && passTo && itemId) {
      await updateItem(itemId, { owner_member_id: passTo })
    }
  }, onClose)

  return (
    <Dialog title={need.title} onClose={onClose}>
      <Select label="Where it stands" value={status} onChange={e => setStatus(e.target.value as NeedStatusValue)}>
        {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
      </Select>
      {status === 'outgrown' && theirs.length > 0 && (
        <>
          <Select label="Which of their things" value={itemId} onChange={e => setItemId(e.target.value)}>
            <option value="">Nothing registered</option>
            {theirs.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
          </Select>
          <Select label="Pass it on to" value={passTo} onChange={e => setPassTo(e.target.value)}>
            {people.filter(p => p.id !== person.id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </>
      )}
      <p className="text-xs text-muted -mt-1 mb-3.5">
        Marking a need met never deletes it. It is resolved, so what the household needed survives the purchase.
      </p>
      <Button size="lg" disabled={save.isPending} onClick={() => save.mutate(undefined as never)}>
        {save.isPending ? 'Saving…' : 'Save'}
      </Button>
    </Dialog>
  )
}

function SizesDialog({ person, householdId, history, onClose }: {
  person: FamilyProfile; householdId: string; history: Size[]; onClose: () => void
}) {
  const [kind, setKind] = React.useState('Clothing')
  const [value, setValue] = React.useState('')
  const save = useFamilyMutation(addSize, onClose)

  return (
    <Dialog title={`${person.name}'s measurements`} onClose={onClose}>
      <p className="text-xs text-muted mb-3.5">
        Measurements are kept as history rather than overwritten, so growth is visible and replacements can be seen coming.
      </p>
      <div className="grid grid-cols-2 gap-x-2.5">
        <Select label="What" value={kind} onChange={e => setKind(e.target.value)}>
          {['Clothing', 'Shoes', 'Height', 'Head'].map(k => <option key={k}>{k}</option>)}
        </Select>
        <Field label="Now" value={value} onChange={e => setValue(e.target.value)} placeholder="34" />
      </div>
      <Button className="w-full mb-4" disabled={save.isPending || !value.trim()}
        onClick={() => save.mutate({ householdId, memberId: person.id, kind, value: value.trim() })}>
        {save.isPending ? 'Recording…' : 'Record it'}
      </Button>
      <div className="label-xs mb-2">History</div>
      <Card className="p-0">
        {history.length === 0 && <p className="p-4 text-sm text-muted text-center">Nothing recorded yet.</p>}
        {history.map(s => (
          <Row key={s.id}>
            <div className="flex-1 text-sm">{s.kind}</div>
            <div className="text-sm font-semibold num">{s.value}</div>
            <Pill>{s.measured_on}</Pill>
          </Row>
        ))}
      </Card>
    </Dialog>
  )
}
