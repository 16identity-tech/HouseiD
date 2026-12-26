import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useHousehold } from '@/household/HouseholdProvider'
import {
  addShoppingItem, deleteShoppingItem, getCategories, getItemCategories, getLists,
  getShoppingItems, updateShoppingItem, type ShoppingItem, type ShoppingList,
} from '@/lib/queries'
import { money } from '@/lib/money'
import { Button, Card, Dialog, Empty, ErrorNote, Field, Pill, Row, Select, Skeleton, Stat } from '@/components/ui'
import ShopMode from './ShopMode'

const prTone = (p: string) => p === 'high' ? 'danger' : p === 'medium' ? 'warn' : 'neutral'

export default function Shopping() {
  const { household, can } = useHousehold()
  const id = household!.id
  const currency = household!.base_currency
  const [shopping, setShopping] = React.useState<ShoppingList | null>(null)
  const [editing, setEditing] = React.useState<ShoppingItem | null>(null)

  const lists = useQuery({ queryKey: ['lists', id], queryFn: () => getLists(id) })
  const items = useQuery({ queryKey: ['shopping', id], queryFn: () => getShoppingItems(id) })

  const error = lists.error ?? items.error
  if (error) return <ErrorNote error={error} />
  if (lists.isLoading || items.isLoading) return <Skeleton className="h-64" />

  const all = lists.data ?? []
  if (!all.length) return <Empty title="No lists yet" body="Groceries, household supplies, the children's needs — a list for each kind of shopping." />

  if (shopping) {
    return <ShopMode list={shopping} householdId={id} currency={currency}
      items={(items.data ?? []).filter(i => i.list_id === shopping.id && i.status !== 'purchased')}
      onClose={() => setShopping(null)} />
  }

  const open = (items.data ?? []).filter(i => i.status === 'to_buy' || i.status === 'saving')
  const estimate = open.reduce((t, i) => t + Number(i.estimated_price ?? 0) * Number(i.quantity), 0)

  return (
    <div className="space-y-4">
      <p className="bg-surface border border-line border-l-2 border-l-brand rounded-lg px-3.5 py-2.5 text-xs text-muted">
        <b className="text-ink font-medium">Two ways to work.</b> Add to a list the way you would write a note,
        or open <b className="text-ink font-medium">Shop mode</b> when you are standing in the aisle.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Open items" value={String(open.length)} sub={`Across ${all.length} lists`} />
        <Stat label="Estimated" value={money(estimate, currency)} sub="If everything were bought" />
        <Stat label="High priority" value={String(open.filter(i => i.priority === 'high').length)}
              tone={open.some(i => i.priority === 'high') ? 'warn' : undefined} sub="Wanted first" />
        <Stat label="From a family need" value={String(open.filter(i => i.need_id).length)} sub="Linked to a person" />
      </div>

      {all.map(list => {
        const mine = (items.data ?? []).filter(i => i.list_id === list.id)
        const live = mine.filter(i => i.status !== 'purchased')
        return (
          <Card key={list.id} className="p-0">
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line flex-wrap">
              <h3 className="label-xs flex-1">{list.name}</h3>
              <Pill>{live.length} open</Pill>
              <Pill>est. {money(live.reduce((t, i) => t + Number(i.estimated_price ?? 0) * Number(i.quantity), 0), currency)}</Pill>
              {can.write && live.length > 0 && (
                <Button variant="secondary" size="sm" onClick={() => setShopping(list)}>Shop mode</Button>
              )}
            </div>
            {can.write && <QuickAdd householdId={id} list={list} />}
            {mine.length === 0
              ? <p className="p-5 text-sm text-muted text-center">Nothing on this list.</p>
              : mine.map(i => (
                  <Row key={i.id}>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        {i.title}{Number(i.quantity) > 1 ? ` ×${i.quantity}` : ''}
                      </div>
                      <div className="text-[11px] text-muted truncate">
                        {i.family_profiles?.name ? `for ${i.family_profiles.name} · ` : ''}
                        est. {money(Number(i.estimated_price ?? 0), i.currency)}
                      </div>
                    </div>
                    {i.inventory_category_id && <Pill>Durable</Pill>}
                    {i.status === 'purchased' ? <Pill tone="ok">Purchased</Pill>
                      : i.status === 'saving' ? <Pill tone="warn">Saving</Pill>
                      : <Pill tone={prTone(i.priority)}>{i.priority}</Pill>}
                    {can.write && i.status !== 'purchased' && (
                      <Button variant="secondary" size="sm" onClick={() => setEditing(i)}>Edit</Button>
                    )}
                  </Row>
                ))}
          </Card>
        )
      })}

      {editing && <EditDialog item={editing} householdId={id} lists={all} onClose={() => setEditing(null)} />}
    </div>
  )
}

function QuickAdd({ householdId, list }: { householdId: string; list: ShoppingList }) {
  const qc = useQueryClient()
  const [text, setText] = React.useState('')
  const add = useMutation({
    mutationFn: addShoppingItem,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shopping'] }),
  })

  // "toothpaste 450" — a trailing number is the price, the rest is the thing.
  function submit() {
    const raw = text.trim()
    if (!raw) return
    const m = raw.match(/\s(\d[\d,]*)$/)
    add.mutate({
      householdId, listId: list.id,
      title: m ? raw.slice(0, m.index).trim() : raw,
      price: m ? Number(m[1].replace(/,/g, '')) : null,
    })
    setText('')
  }

  return (
    <div className="flex gap-2 px-4 py-3 bg-surface border-b border-line">
      <input value={text} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}
        placeholder={`Add to ${list.name.toLowerCase()}…  try “toothpaste 450”`}
        className="flex-1 bg-card border border-line rounded-lg px-3 py-2 text-sm placeholder:text-muted/70" />
      <Button variant="secondary" onClick={submit} disabled={add.isPending}>Add</Button>
    </div>
  )
}

function EditDialog({ item, householdId, lists, onClose }: {
  item: ShoppingItem; householdId: string; lists: ShoppingList[]; onClose: () => void
}) {
  const qc = useQueryClient()
  const categories = useQuery({ queryKey: ['categories', householdId], queryFn: () => getCategories(householdId) })
  const itemCats = useQuery({ queryKey: ['itemcats', householdId], queryFn: () => getItemCategories(householdId) })
  const [title, setTitle] = React.useState(item.title)
  const [quantity, setQuantity] = React.useState(String(item.quantity))
  const [price, setPrice] = React.useState(String(item.estimated_price ?? ''))
  const [priority, setPriority] = React.useState(item.priority)
  const [listId, setListId] = React.useState(item.list_id)
  const [categoryId, setCategoryId] = React.useState(item.category_id ?? '')
  const [durable, setDurable] = React.useState(Boolean(item.inventory_category_id))

  const done = async () => {
    await qc.invalidateQueries({ queryKey: ['shopping'] })
    onClose()
  }
  const save = useMutation({ mutationFn: () => updateShoppingItem(item.id, {
    title: title.trim() || item.title,
    quantity: Math.max(1, Number(quantity) || 1),
    estimated_price: price === '' ? null : Math.abs(Number(price)),
    priority, list_id: listId, category_id: categoryId || null,
    inventory_category_id: durable ? (itemCats.data?.find(c => c.is_durable)?.id ?? null) : null,
  }), onSuccess: done })
  const remove = useMutation({ mutationFn: () => deleteShoppingItem(item.id), onSuccess: done })

  return (
    <Dialog title={`Edit ${item.title}`} onClose={onClose}>
      <Field label="What" value={title} onChange={e => setTitle(e.target.value)} />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Field label="How many" type="number" inputMode="numeric" value={quantity} onChange={e => setQuantity(e.target.value)} />
        <Field label="Rough cost each" type="number" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)} />
        <Select label="Priority" value={priority} onChange={e => setPriority(e.target.value as typeof priority)}>
          {['high', 'medium', 'low'].map(p => <option key={p} value={p}>{p}</option>)}
        </Select>
        <Select label="List" value={listId} onChange={e => setListId(e.target.value)}>
          {lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </Select>
      </div>
      <Select label="Budget category" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
        <option value="">Not budgeted</option>
        {(categories.data ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
      <label className="flex items-center gap-3 bg-card border border-line rounded-lg p-3 mb-3.5">
        <input type="checkbox" className="w-[18px] h-[18px] accent-[color:var(--brand)]"
               checked={durable} onChange={e => setDurable(e.target.checked)} />
        <span className="flex-1">
          <span className="block text-[13px] font-medium">A durable good</span>
          <span className="block text-xs text-muted mt-0.5">
            Offered for the home inventory when it is bought. Consumables are not.
          </span>
        </span>
      </label>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => remove.mutate()} disabled={remove.isPending}>Remove</Button>
        <Button className="flex-1" onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </Dialog>
  )
}
