import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  completeReminder, createReminder, deleteReminder, getBills, getFamily, getItems, getReminders,
  updateReminder, type Reminder,
} from '@/lib/queries'
import { Button, Card, CardHead, Dialog, Empty, ErrorNote, Field, Pill, Row, Select, Skeleton, Stat } from '@/components/ui'
import { Chip } from '@/routes/inventory'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December']
const daysUntil = (iso: string) =>
  Math.ceil((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 86_400_000)

export default function Planner() {
  const { household, can } = useHousehold()
  const id = household!.id
  const [who, setWho] = React.useState('Everyone')
  const [day, setDay] = React.useState<string | null>(null)
  const [offset, setOffset] = React.useState(0)
  const [adding, setAdding] = React.useState(false)
  const [open, setOpen] = React.useState<Reminder | null>(null)

  const reminders = useQuery({ queryKey: ['reminders', id], queryFn: () => getReminders(id) })
  const bills = useQuery({ queryKey: ['bills', id], queryFn: () => getBills(id) })
  const family = useQuery({ queryKey: ['family', id], queryFn: () => getFamily(id) })
  const items = useQuery({ queryKey: ['items', id], queryFn: () => getItems(id) })

  const error = reminders.error ?? bills.error
  if (error) return <ErrorNote error={error} />
  if (reminders.isLoading) return <Skeleton className="h-64" />

  const all = reminders.data ?? []
  const live = all.filter(r => !r.completed_at)
  const done = all.filter(r => r.completed_at)
  const adults = (family.data ?? []).filter(p => p.is_adult)

  const mine = live.filter(r => who === 'Everyone' || r.family_profiles?.name === who)
  const shown = (day ? mine.filter(r => r.due_on === day) : mine)
    .slice().sort((a, b) => a.due_on.localeCompare(b.due_on))

  // Calendar comes from the dates themselves, not a hand-drawn grid.
  const base = new Date()
  base.setDate(1)
  base.setMonth(base.getMonth() + offset)
  const y = base.getFullYear(), m = base.getMonth()
  const total = new Date(y, m + 1, 0).getDate()
  const lead = (new Date(y, m, 1).getDay() + 6) % 7
  const iso = (d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const hasReminder = new Set(live.map(r => r.due_on))
  const hasBill = new Set((bills.data ?? []).filter(b => b.status !== 'paid').map(b => b.due_on))

  if (!all.length && !adding) {
    return <Empty title="Nothing planned yet"
      body="Services, warranties, renewals, school dates. Anything the household would rather not be surprised by."
      action={can.write ? <Button onClick={() => setAdding(true)}>Add a reminder</Button> : undefined} />
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Due in 14 days" value={String(live.filter(r => daysUntil(r.due_on) <= 14).length)}
              tone={live.some(r => daysUntil(r.due_on) <= 14) ? 'warn' : undefined} sub="Across all types" />
        <Stat label="Recurring" value={String(live.filter(r => r.recurring_schedules).length)} sub="Monthly to yearly" />
        <Stat label="Tied to an item" value={String(live.filter(r => r.item_id).length)} sub="Maintenance and warranties" />
        <Stat label="Completed" value={String(done.length)} sub="Kept, not deleted" />
      </div>

      <div className="flex items-baseline gap-2.5 flex-wrap">
        <h2 className="text-base">What is coming</h2>
        {can.write && <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}>+ Reminder</Button>}
      </div>

      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {['Everyone', ...adults.map(a => a.name)].map(w => (
          <Chip key={w} active={who === w} onClick={() => { setWho(w); setDay(null) }}>{w}</Chip>
        ))}
        {day && <Chip active onClick={() => setDay(null)}>{day} ✕</Chip>}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <Card className="p-0">
          <CardHead title={day ?? 'Everything ahead'} action={<Pill>{shown.length}</Pill>} />
          {shown.length === 0
            ? <p className="p-6 text-sm text-muted text-center">Nothing here.</p>
            : <div className="px-4 py-2">
                <ol className="relative pl-[18px] before:absolute before:left-1 before:top-2 before:bottom-2 before:w-px before:bg-line">
                  {shown.map(r => {
                    const n = daysUntil(r.due_on)
                    return (
                      <li key={r.id} className="relative flex gap-2.5 items-start py-2.5">
                        <span className={`absolute -left-[18px] top-[14px] w-2.5 h-2.5 rounded-full border-2 border-card ${
                          n < 15 ? 'bg-warn' : 'bg-line'}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[13.5px] font-medium truncate">{r.title}</div>
                          <div className="text-[11.5px] text-muted truncate">
                            {r.due_on} · {r.family_profiles?.name ?? 'Unassigned'}
                            {r.recurring_schedules ? ` · ${r.recurring_schedules.frequency}` : ''}
                            {r.inventory_items?.name ? ` · ${r.inventory_items.name}` : ''}
                          </div>
                        </div>
                        <Pill>{r.kind}</Pill>
                        <Pill tone={n < 15 ? 'warn' : 'neutral'}>{n}d</Pill>
                        {can.write && <Button variant="secondary" size="sm" onClick={() => setOpen(r)}>Open</Button>}
                      </li>
                    )
                  })}
                </ol>
              </div>}
          {done.length > 0 && (
            <>
              <div className="px-4 py-3 border-t border-b border-line"><h3 className="label-xs">Completed</h3></div>
              {done.slice(0, 6).map(r => (
                <Row key={r.id}>
                  <span className="w-[7px] h-[7px] rounded-full bg-ok shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-muted truncate">{r.title}</div>
                    <div className="text-[11px] text-muted">
                      done {r.completed_at?.slice(0, 10)}{r.recurring_schedules ? ' · next one scheduled' : ''}
                    </div>
                  </div>
                </Row>
              ))}
            </>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <div className="label-xs flex-1">{MONTHS[m]} {y}</div>
            <Button variant="secondary" size="sm" onClick={() => setOffset(o => o - 1)} aria-label="Previous month">
              <ChevronLeft size={14} />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setOffset(o => o + 1)} aria-label="Next month">
              <ChevronRight size={14} />
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-[3px] mt-3">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <div key={i} className="text-center text-[9.5px] font-mono text-muted pb-1">{d}</div>
            ))}
            {Array.from({ length: lead }).map((_, i) => <div key={`x${i}`} />)}
            {Array.from({ length: total }).map((_, i) => {
              const d = i + 1, key = iso(d)
              const r = hasReminder.has(key), b = hasBill.has(key)
              return (
                <button key={d} onClick={() => r && setDay(key)} disabled={!r}
                  className={`aspect-square rounded-lg text-xs num flex flex-col items-center justify-center gap-[3px] border ${
                    r ? 'bg-data/[0.13] border-data/30 text-data cursor-pointer'
                      : b ? 'bg-card2 border-line text-ink' : 'border-transparent text-muted'}`}>
                  {d}{(r || b) && <span className="w-1 h-1 rounded-full bg-current block" />}
                </button>
              )
            })}
          </div>
          <div className="flex gap-4 mt-3 text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5"><i className="w-4 h-[2px] rounded bg-data block" />Reminder</span>
            <span className="flex items-center gap-1.5"><i className="w-4 h-[2px] rounded bg-card2 border border-line block" />Bill due</span>
          </div>
        </Card>
      </div>

      {adding && (
        <AddDialog householdId={id} adults={adults.map(a => ({ id: a.id, name: a.name }))}
          items={(items.data ?? []).map(i => ({ id: i.id, name: i.name }))}
          onClose={() => setAdding(false)} />
      )}
      {open && <ReminderDialog reminder={open} householdId={id} onClose={() => setOpen(null)} />}
    </div>
  )
}

function usePlannerMutation<T>(fn: (input: T) => Promise<unknown>, done: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['reminders'] })
      await qc.invalidateQueries({ queryKey: ['upcoming'] })
      done()
    },
  })
}

function AddDialog({ householdId, adults, items, onClose }: {
  householdId: string; adults: { id: string; name: string }[]
  items: { id: string; name: string }[]; onClose: () => void
}) {
  const [title, setTitle] = React.useState('')
  const [dueOn, setDueOn] = React.useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
  const [kind, setKind] = React.useState('maintenance')
  const [assignedTo, setAssignedTo] = React.useState(adults[0]?.id ?? '')
  const [itemId, setItemId] = React.useState('')
  const [frequency, setFrequency] = React.useState('')
  const save = usePlannerMutation(createReminder, onClose)

  return (
    <Dialog title="Add a reminder" onClose={onClose}>
      <Field label="What" value={title} onChange={e => setTitle(e.target.value)} placeholder="Service the generator" />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Field label="When" type="date" value={dueOn} onChange={e => setDueOn(e.target.value)} />
        <Select label="Kind" value={kind} onChange={e => setKind(e.target.value)}>
          {['maintenance', 'warranty', 'subscription', 'insurance', 'school', 'family', 'task'].map(k =>
            <option key={k} value={k}>{k}</option>)}
        </Select>
        <Select label="Whose job" value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
          <option value="">Unassigned</option>
          {adults.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
        <Select label="Repeats" value={frequency} onChange={e => setFrequency(e.target.value)}>
          <option value="">Once</option>
          {['monthly', 'quarterly', 'biannual', 'yearly'].map(f => <option key={f} value={f}>{f}</option>)}
        </Select>
      </div>
      <Select label="About which item" value={itemId} onChange={e => setItemId(e.target.value)}>
        <option value="">Nothing in particular</option>
        {items.slice(0, 40).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </Select>
      <Button size="lg" disabled={save.isPending || !title.trim()}
        onClick={() => save.mutate({
          householdId, title: title.trim(), dueOn, kind,
          assignedTo: assignedTo || null, itemId: itemId || null,
          frequency: frequency || null,
        })}>
        {save.isPending ? 'Adding…' : 'Add it'}
      </Button>
    </Dialog>
  )
}

function ReminderDialog({ reminder, householdId, onClose }: {
  reminder: Reminder; householdId: string; onClose: () => void
}) {
  const [moveTo, setMoveTo] = React.useState(reminder.due_on)
  const complete = usePlannerMutation(() => completeReminder(reminder, householdId), onClose)
  const move = usePlannerMutation(() => updateReminder(reminder.id, { due_on: moveTo }), onClose)
  const remove = usePlannerMutation(() => deleteReminder(reminder.id), onClose)
  const repeats = reminder.recurring_schedules?.frequency

  return (
    <Dialog title={reminder.title} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 mb-3.5">
        <Cell k="Due" v={reminder.due_on} />
        <Cell k="In" v={`${daysUntil(reminder.due_on)} days`} />
        <Cell k="Whose job" v={reminder.family_profiles?.name ?? 'Unassigned'} />
        <Cell k="Repeats" v={repeats ?? 'Once'} />
      </div>
      {reminder.inventory_items?.name && (
        <p className="bg-surface border border-line border-l-2 border-l-brand rounded-lg px-3 py-2.5 text-xs text-muted mb-3.5">
          <b className="text-ink font-medium">About:</b> {reminder.inventory_items.name} — the reminder follows
          the item, so selling it takes this with it.
        </p>
      )}
      {repeats && (
        <p className="text-xs text-muted mb-3.5">
          Marking it done schedules the next one and keeps this one on record.
        </p>
      )}
      <Field label="Or move it to" type="date" value={moveTo} onChange={e => setMoveTo(e.target.value)} />
      <div className="flex gap-2 flex-wrap">
        <Button variant="secondary" size="sm" onClick={() => move.mutate(undefined as never)}>Move</Button>
        <Button variant="secondary" size="sm" onClick={() => remove.mutate(undefined as never)}>Delete</Button>
        <Button className="flex-1" disabled={complete.isPending} onClick={() => complete.mutate(undefined as never)}>
          {complete.isPending ? 'Saving…' : 'Mark done'}
        </Button>
      </div>
    </Dialog>
  )
}

const Cell = ({ k, v }: { k: string; v: string }) => (
  <div className="bg-card border border-line rounded-lg px-2.5 py-2">
    <div className="text-2xs text-muted">{k}</div>
    <div className="text-[13px] font-medium num mt-0.5">{v}</div>
  </div>
)
