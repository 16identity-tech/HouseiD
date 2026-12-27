import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addValuation, createItem, getAccounts, getCategories, getItemHistory, itemValue,
  logMaintenance, updateItem, attachItemPhoto,
  type Item, type Named,
} from '@/lib/queries'
import type { FamilyProfile } from '@/lib/types'
import { money } from '@/lib/money'
import { Button, Dialog, Field, Pill, Select } from '@/components/ui'
import { ItemThumb } from './ItemThumb'

function useItemMutation<T, R = unknown>(fn: (input: T) => Promise<R>, done: (result: R) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result: R) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['items'] }),
        qc.invalidateQueries({ queryKey: ['assets'] }),
        qc.invalidateQueries({ queryKey: ['reminders'] }),
        qc.invalidateQueries({ queryKey: ['tx'] }),
        qc.invalidateQueries({ queryKey: ['budget'] }),
      ])
      done(result)
    },
  })
}

const Err = ({ e }: { e: unknown }) =>
  e ? <p className="text-sm text-danger mb-3">{e instanceof Error ? e.message : 'That did not save.'}</p> : null

export function RegisterDialog({
  householdId, rooms, categories, people, onClose,
}: {
  householdId: string; rooms: Named[]; categories: Named[]; people: FamilyProfile[]; onClose: () => void
}) {
  const [file, setFile] = React.useState<File | null>(null)
  const [preview, setPreview] = React.useState<string | null>(null)
  const [name, setName] = React.useState('')
  const [categoryId, setCategoryId] = React.useState(categories[0]?.id ?? '')
  const [locationId, setLocationId] = React.useState(rooms[0]?.id ?? '')
  const [owner, setOwner] = React.useState('')
  const [acquisition, setAcquisition] = React.useState('purchased')
  const [acquiredOn, setAcquiredOn] = React.useState(new Date().toISOString().slice(0, 10))
  const [price, setPrice] = React.useState('')
  const [condition, setCondition] = React.useState('good')
  const [serial, setSerial] = React.useState('')
  const [warranty, setWarranty] = React.useState('')
  const [photoWarning, setPhotoWarning] = React.useState<string | null>(null)
  const save = useItemMutation(createItem, result => {
    // The item is in the catalogue either way. Only a failed photograph keeps
    // the dialog open, so the message is not lost on the way out.
    if (result.photoError) setPhotoWarning(result.photoError)
    else onClose()
  })

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    const reader = new FileReader()
    reader.onload = () => setPreview(String(reader.result))
    reader.readAsDataURL(f)
  }

  return (
    <Dialog title="Register an item" onClose={onClose}>
      <label className="grid place-items-center aspect-[16/7] border border-dashed border-line rounded-lg mb-3.5
                        bg-card cursor-pointer text-center text-sm text-muted bg-cover bg-center hover:border-[#454a4b]"
             style={preview ? { backgroundImage: `url(${preview})` } : undefined}>
        <span className={preview ? 'bg-bg/70 px-2.5 py-1 rounded text-ink' : ''}>
          {preview ? 'Photograph added' : 'Tap to add a photograph'}
          {!preview && <small className="block text-[11px] opacity-75 mt-0.5">A catalogue reads better with one</small>}
        </span>
        <input type="file" accept="image/*" hidden onChange={pick} />
      </label>

      <Field label="What is it" value={name} onChange={e => setName(e.target.value)} placeholder="LG 410L fridge" />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Select label="Category" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select label="Room" value={locationId} onChange={e => setLocationId(e.target.value)}>
          {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <Select label="Belongs to" value={owner} onChange={e => setOwner(e.target.value)}>
          <option value="">The household</option>
          {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select label="How it arrived" value={acquisition} onChange={e => setAcquisition(e.target.value)}>
          {['purchased', 'gift', 'inherited', 'transferred'].map(a => <option key={a} value={a}>{a}</option>)}
        </Select>
        <Field label="What was paid" type="number" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)} />
        <Select label="Condition" value={condition} onChange={e => setCondition(e.target.value)}>
          {['excellent', 'good', 'fair', 'poor'].map(c => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Field label="Acquired on" type="date" value={acquiredOn} onChange={e => setAcquiredOn(e.target.value)} />
        <Field label="Warranty ends" type="date" value={warranty} onChange={e => setWarranty(e.target.value)} />
      </div>
      <Field label="Serial number" value={serial} onChange={e => setSerial(e.target.value)} placeholder="Optional" />
      <p className="text-xs text-muted -mt-1 mb-3.5">
        The figure recorded today is an estimate. Only a professional appraisal is ever labelled a valuation.
      </p>
      <Err e={save.error} />
      {photoWarning && (
        <div className="rounded-lg border border-warn/30 bg-warn/10 p-3 mb-3">
          <p className="text-sm text-warn">“{name.trim()}” is in the catalogue, but the photograph did not upload.</p>
          <p className="text-xs text-muted mt-1">{photoWarning}</p>
          <Button variant="secondary" size="sm" className="mt-2.5" onClick={onClose}>Done</Button>
        </div>
      )}
      <Button size="lg" disabled={save.isPending || !!photoWarning || !name.trim()}
        onClick={() => save.mutate({
          householdId, name: name.trim(), categoryId: categoryId || null, locationId: locationId || null,
          ownerMemberId: owner || null, acquisition, acquiredOn,
          price: price === '' ? null : Math.abs(Number(price)),
          condition, serial: serial.trim() || null,
          warrantyExpires: warranty || null, file,
        })}>
        {save.isPending ? 'Adding…' : 'Add to the catalogue'}
      </Button>
    </Dialog>
  )
}

type Mode = 'detail' | 'value' | 'maintain' | 'move' | 'status'

export function ItemDialog({
  item, householdId, currency, people, rooms, onClose,
}: {
  item: Item; householdId: string; currency: string
  people: FamilyProfile[]; rooms: Named[]; onClose: () => void
}) {
  const [mode, setMode] = React.useState<Mode>('detail')
  const history = useQuery({ queryKey: ['history', item.id], queryFn: () => getItemHistory(item.id) })
  const v = itemValue(item)
  const appraised = v.source === 'professional_appraisal'

  if (mode === 'value') return <Valuation item={item} householdId={householdId} currency={currency} back={() => setMode('detail')} onClose={onClose} />
  if (mode === 'maintain') return <Maintain item={item} householdId={householdId} onClose={onClose} />
  if (mode === 'move') return <Move item={item} people={people} rooms={rooms} onClose={onClose} />
  if (mode === 'status') return <StatusChange item={item} onClose={onClose} />

  return (
    <Dialog title={item.name} onClose={onClose}>
      <div className="relative aspect-[16/7] rounded-lg overflow-hidden border border-line mb-3.5">
        <ItemThumb item={item} />
      </div>
      <div className="grid grid-cols-2 gap-2 mb-3.5">
        <Cell k="Category" v={item.inventory_categories?.name ?? '—'} />
        <Cell k="Room" v={item.locations?.name ?? '—'} />
        <Cell k="Belongs to" v={item.family_profiles?.name ?? 'The household'} />
        <Cell k="Condition" v={item.condition} />
        <Cell k="Acquired" v={item.acquired_on ?? '—'} />
        <Cell k="Paid" v={money(Number(item.purchase_price ?? 0), currency)} />
        <Cell k="Worth today" v={money(v.amount, currency)} />
        <Cell k="Warranty" v={item.warranties[0]?.expires_on ?? 'None'} />
      </div>
      <div className="mb-3.5">
        {appraised
          ? <Pill tone="ok">Professionally appraised</Pill>
          : <span className="font-mono text-[10px] text-muted border border-dashed border-line rounded px-1.5 py-px">
              Estimated value, not a formal appraisal
            </span>}
      </div>

      <div className="label-xs mb-2.5">Lifecycle</div>
      <ol className="space-y-0 mb-3.5">
        <Step title="Acquired" sub={`${item.acquisition} · ${item.acquired_on ?? 'date not recorded'}`} />
        {(history.data ?? []).map(h => (
          <Step key={h.id} title={readable(h.field)}
                sub={`${h.old_value ?? '—'} → ${h.new_value ?? '—'} · ${h.changed_at.slice(0, 10)}`} />
        ))}
        <Step title="Valuation" sub={`${money(v.amount, currency)} · ${readable(v.source)}`} last />
      </ol>

      <div className="flex gap-2 flex-wrap">
        <PhotoButton item={item} householdId={householdId} />
        <Button variant="secondary" size="sm" onClick={() => setMode('value')}>New valuation</Button>
        <Button variant="secondary" size="sm" onClick={() => setMode('maintain')}>Log maintenance</Button>
        <Button variant="secondary" size="sm" onClick={() => setMode('move')}>Transfer</Button>
        <Button variant="secondary" size="sm" onClick={() => setMode('status')}>Change status</Button>
      </div>
    </Dialog>
  )
}

function PhotoButton({ item, householdId }: { item: Item; householdId: string }) {
  const qc = useQueryClient()
  const [busy, setBusy] = React.useState(false)
  return (
    <label className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium h-8 px-3 text-xs
                       bg-card2 border border-line cursor-pointer hover:border-[#454a4b] ${busy ? 'opacity-50' : ''}`}>
      {busy ? 'Uploading…' : item.item_images.length ? 'Replace photo' : 'Add photo'}
      <input type="file" accept="image/*" hidden onChange={async e => {
        const f = e.target.files?.[0]
        if (!f) return
        setBusy(true)
        try {
          await attachItemPhoto(householdId, item.id, f)
          await qc.invalidateQueries({ queryKey: ['items'] })
        } finally { setBusy(false) }
      }} />
    </label>
  )
}

function Valuation({ item, householdId, currency, back, onClose }: {
  item: Item; householdId: string; currency: string; back: () => void; onClose: () => void
}) {
  const v = itemValue(item)
  const [amount, setAmount] = React.useState(String(Math.round(v.amount)))
  const [source, setSource] = React.useState<'estimate' | 'market_lookup' | 'professional_appraisal'>('estimate')
  const save = useItemMutation(addValuation, onClose)

  return (
    <Dialog title={`Revalue ${item.name}`} onClose={back}>
      <div className="grid grid-cols-2 gap-2 mb-3.5">
        <Cell k="Paid" v={money(Number(item.purchase_price ?? 0), currency)} />
        <Cell k="Current estimate" v={money(v.amount, currency)} />
      </div>
      <Field label="What it is worth now" type="number" inputMode="numeric"
             value={amount} onChange={e => setAmount(e.target.value)} />
      <Select label="Where the figure comes from" value={source} onChange={e => setSource(e.target.value as typeof source)}>
        <option value="estimate">Our own estimate</option>
        <option value="market_lookup">A market listing we found</option>
        <option value="professional_appraisal">A professional appraisal</option>
      </Select>
      <p className="text-xs text-muted -mt-1 mb-3.5">
        {source === 'professional_appraisal'
          ? 'Recorded as a valuation. This is the only source the application will ever present as one.'
          : 'Recorded as an estimate, and labelled as one everywhere it appears — including in insurance summaries.'}
      </p>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending}
        onClick={() => save.mutate({ householdId, itemId: item.id, amount: Math.abs(Number(amount) || 0), source })}>
        {save.isPending ? 'Recording…' : 'Record the valuation'}
      </Button>
    </Dialog>
  )
}

function Maintain({ item, householdId, onClose }: { item: Item; householdId: string; onClose: () => void }) {
  const [title, setTitle] = React.useState('')
  const [provider, setProvider] = React.useState('')
  const [cost, setCost] = React.useState('')
  const [charge, setCharge] = React.useState(true)
  const [next, setNext] = React.useState('6')
  const accounts = useQuery({ queryKey: ['accounts', householdId], queryFn: () => getAccounts(householdId) })
  const categories = useQuery({ queryKey: ['categories', householdId], queryFn: () => getCategories(householdId) })
  const save = useItemMutation(logMaintenance, onClose)
  const supplies = (categories.data ?? []).find(c => /supplies|maintenance|household/i.test(c.name))
    ?? categories.data?.[0]

  return (
    <Dialog title={`Log maintenance · ${item.name}`} onClose={onClose}>
      <Field label="What was done" value={title} onChange={e => setTitle(e.target.value)} placeholder="Serviced, gas refilled" />
      <Field label="Who did it" value={provider} onChange={e => setProvider(e.target.value)} placeholder="Technician or shop" />
      <Field label="What it cost" type="number" inputMode="numeric" value={cost} onChange={e => setCost(e.target.value)} />
      <label className="flex items-center gap-3 bg-card border border-line rounded-lg p-3 mb-3.5">
        <input type="checkbox" className="w-[18px] h-[18px] accent-[color:var(--brand)]"
               checked={charge} onChange={e => setCharge(e.target.checked)} />
        <span className="flex-1">
          <span className="block text-[13px] font-medium">Record the cost as a transaction</span>
          <span className="block text-xs text-muted mt-0.5">
            Against {supplies?.name ?? 'a budget category'}, linked to this item
          </span>
        </span>
      </label>
      <Select label="Service again in" value={next} onChange={e => setNext(e.target.value)}>
        <option value="0">Not scheduled</option>
        <option value="3">3 months</option>
        <option value="6">6 months</option>
        <option value="12">12 months</option>
      </Select>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending || !title.trim()}
        onClick={() => save.mutate({
          householdId, itemId: item.id, title: title.trim(),
          cost: charge && cost ? Math.abs(Number(cost)) : null,
          provider: provider.trim() || null,
          categoryId: supplies?.id ?? null,
          accountId: accounts.data?.[0]?.account_id ?? null,
          nextInMonths: Number(next),
        })}>
        {save.isPending ? 'Saving…' : 'Save'}
      </Button>
    </Dialog>
  )
}

function Move({ item, people, rooms, onClose }: {
  item: Item; people: FamilyProfile[]; rooms: Named[]; onClose: () => void
}) {
  const others = people.filter(p => p.id !== item.owner_member_id)
  const [to, setTo] = React.useState(others[0]?.id ?? '')
  const [locationId, setLocationId] = React.useState(item.location_id ?? rooms[0]?.id ?? '')
  const save = useItemMutation(
    (input: { id: string; patch: Record<string, unknown> }) => updateItem(input.id, input.patch), onClose)

  return (
    <Dialog title={`Transfer ${item.name}`} onClose={onClose}>
      <p className="text-xs text-muted mb-3.5">
        The item keeps everything it has: what was paid, when it arrived, its warranty and every change since.
        Only who it belongs to changes, and the history records the move.
      </p>
      <Select label="Now belongs to" value={to} onChange={e => setTo(e.target.value)}>
        <option value="">The household</option>
        {others.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      <Select label="Where it lives now" value={locationId} onChange={e => setLocationId(e.target.value)}>
        {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending}
        onClick={() => save.mutate({ id: item.id, patch: { owner_member_id: to || null, location_id: locationId || null } })}>
        {save.isPending ? 'Transferring…' : 'Transfer it'}
      </Button>
    </Dialog>
  )
}

const STATES = ['active', 'under_maintenance', 'sold', 'donated', 'disposed', 'lost']

function StatusChange({ item, onClose }: { item: Item; onClose: () => void }) {
  const [status, setStatus] = React.useState(item.status)
  const save = useItemMutation(
    (input: { id: string; patch: Record<string, unknown> }) => updateItem(input.id, input.patch), onClose)
  const gone = ['sold', 'donated', 'disposed', 'lost'].includes(status)

  return (
    <Dialog title={`Status of ${item.name}`} onClose={onClose}>
      <Select label="Status" value={status} onChange={e => setStatus(e.target.value)}>
        {STATES.map(s => <option key={s} value={s}>{readable(s)}</option>)}
      </Select>
      <p className="text-xs text-muted -mt-1 mb-3.5">
        {gone
          ? 'It leaves the household asset total but stays in the catalogue, with its history, so the record of owning it survives.'
          : status === 'under_maintenance'
          ? 'It still counts as an asset. The catalogue flags it until it is back.'
          : ''}
      </p>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending}
        onClick={() => save.mutate({
          id: item.id,
          patch: { status, disposed_on: gone ? new Date().toISOString().slice(0, 10) : null },
        })}>
        {save.isPending ? 'Saving…' : 'Save status'}
      </Button>
    </Dialog>
  )
}

const Cell = ({ k, v }: { k: string; v: string }) => (
  <div className="bg-card border border-line rounded-lg px-2.5 py-2">
    <div className="text-2xs text-muted">{k}</div>
    <div className="text-[13px] font-medium num mt-0.5 truncate">{v}</div>
  </div>
)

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

const readable = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())
