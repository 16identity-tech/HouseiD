import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useHousehold } from '@/household/HouseholdProvider'
import { deleteDocument, getDocuments, getItems, uploadDocument, type Doc } from '@/lib/queries'
import { BUCKETS, signedUrl } from '@/lib/storage'
import { Button, Card, CardHead, Dialog, Empty, ErrorNote, Field, Pill, Row, Select, Skeleton, Stat } from '@/components/ui'
import { Chip } from '@/routes/inventory'

const CATEGORIES = ['receipt', 'warranty', 'manual', 'insurance', 'property',
  'school', 'identification', 'financial_statement', 'other']
const nice = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())
const daysUntil = (iso: string) => Math.ceil((new Date(iso + 'T00:00:00Z').getTime() - Date.now()) / 86_400_000)
const sizeOf = (b: number | null) => b ? `${(b / 1024).toFixed(0)} KB` : '—'
const extOf = (d: Doc) => (d.storage_path.split('.').pop() ?? 'file').toUpperCase().slice(0, 4)

export default function Documents() {
  const { household, can } = useHousehold()
  const id = household!.id
  const [search, setSearch] = React.useState('')
  const [category, setCategory] = React.useState('All')
  const [adding, setAdding] = React.useState(false)
  const [open, setOpen] = React.useState<Doc | null>(null)

  const docs = useQuery({ queryKey: ['documents', id], queryFn: () => getDocuments(id) })
  const items = useQuery({ queryKey: ['items', id], queryFn: () => getItems(id) })

  if (docs.error) return <ErrorNote error={docs.error} />
  if (docs.isLoading) return <Skeleton className="h-64" />

  const all = docs.data ?? []
  const expiring = all.filter(d => d.expires_on && daysUntil(d.expires_on) > 0 && daysUntil(d.expires_on) < 120)
  const used = all.reduce((t, d) => t + Number(d.bytes ?? 0), 0)
  const needle = search.trim().toLowerCase()
  const shown = all.filter(d =>
    (category === 'All' || d.category === category) &&
    (!needle || `${d.title} ${d.category}`.toLowerCase().includes(needle)))

  if (!all.length && !adding) {
    return <Empty title="No documents yet"
      body="Receipts, warranties, manuals, policies. Stored privately and reachable only through links that expire."
      action={can.write ? <Button onClick={() => setAdding(true)}>Add a document</Button> : undefined} />
  }

  return (
    <div className="space-y-5">
      <p className="bg-surface border border-line border-l-2 border-l-brand rounded-lg px-3.5 py-2.5 text-xs text-muted">
        <b className="text-ink font-medium">Private to the household.</b> Files are served through signed links
        that expire. No document here is reachable from a public URL.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Documents" value={String(all.length)}
              sub={`${new Set(all.map(d => d.category)).size} categories`} />
        <Stat label="Expiring in 120 days" value={String(expiring.length)}
              tone={expiring.length ? 'warn' : undefined} sub="Insurance and warranties" />
        <Stat label="Linked to a record" value={String(all.filter(d => d.document_links.length).length)}
              sub="Items and transactions" />
        <Stat label="Storage used" value={`${(used / 1048576).toFixed(1)} MB`} sub="of 2 GB allowance" />
      </div>

      {expiring.length > 0 && (
        <Card className="p-0">
          <CardHead title="Expiring soon" action={<Pill tone="warn">{expiring.length}</Pill>} />
          {expiring.map(d => (
            <Row key={d.id} className="cursor-pointer" onClick={() => setOpen(d)}>
              <span className="w-[7px] h-[7px] rounded-full bg-warn shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{d.title}</div>
                <div className="text-[11px] text-muted">{nice(d.category)} · expires {d.expires_on}</div>
              </div>
              <Pill tone="warn">{daysUntil(d.expires_on!)} days</Pill>
            </Row>
          ))}
        </Card>
      )}

      <div className="flex items-baseline gap-2.5">
        <h2 className="text-base">All documents</h2>
        <p className="text-xs text-muted">{shown.length} of {all.length}</p>
        {can.write && <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}>+ Upload</Button>}
      </div>

      <input value={search} onChange={e => setSearch(e.target.value)}
        placeholder="Search titles and categories…"
        className="w-full bg-card border border-line rounded-xl px-3.5 py-2.5 text-sm placeholder:text-muted/70" />
      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {['All', ...new Set(all.map(d => d.category))].map(c => (
          <Chip key={c} active={category === c} onClick={() => setCategory(c)}>{c === 'All' ? 'All' : nice(c)}</Chip>
        ))}
      </div>

      <Card className="p-0">
        {shown.length === 0
          ? <p className="p-6 text-sm text-muted text-center">Nothing matches.</p>
          : shown.map(d => (
              <Row key={d.id} className="cursor-pointer" onClick={() => setOpen(d)}>
                <Pill className="font-mono">{extOf(d)}</Pill>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{d.title}</div>
                  <div className="text-[11px] text-muted truncate">
                    {nice(d.category)} · added {d.created_at.slice(0, 10)} · {sizeOf(d.bytes)}
                  </div>
                </div>
                {d.expires_on && (
                  <Pill tone={daysUntil(d.expires_on) < 120 ? 'warn' : 'neutral'}>expires {d.expires_on}</Pill>
                )}
              </Row>
            ))}
      </Card>

      {adding && (
        <UploadDialog householdId={id} items={(items.data ?? []).map(i => ({ id: i.id, name: i.name }))}
          onClose={() => setAdding(false)} />
      )}
      {open && <DocDialog doc={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function UploadDialog({ householdId, items, onClose }: {
  householdId: string; items: { id: string; name: string }[]; onClose: () => void
}) {
  const qc = useQueryClient()
  const [file, setFile] = React.useState<File | null>(null)
  const [preview, setPreview] = React.useState<string | null>(null)
  const [title, setTitle] = React.useState('')
  const [category, setCategory] = React.useState('receipt')
  const [expiresOn, setExpiresOn] = React.useState('')
  const [linkItemId, setLinkItemId] = React.useState('')

  const save = useMutation({
    mutationFn: uploadDocument,
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['documents'] }); onClose() },
  })

  return (
    <Dialog title="Add a document" onClose={onClose}>
      <label className="grid place-items-center aspect-[16/5] border border-dashed border-line rounded-lg mb-3.5
                        bg-card cursor-pointer text-center text-sm text-muted bg-cover bg-center hover:border-[#454a4b]"
             style={preview ? { backgroundImage: `url(${preview})` } : undefined}>
        <span className={preview ? 'bg-bg/70 px-2.5 py-1 rounded text-ink' : ''}>
          {file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : 'Choose a file'}
          {!file && <small className="block text-[11px] opacity-75 mt-0.5">Receipt, warranty, manual, policy</small>}
        </span>
        <input type="file" hidden onChange={e => {
          const f = e.target.files?.[0]
          if (!f) return
          setFile(f)
          if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''))
          if (f.type.startsWith('image/')) {
            const reader = new FileReader()
            reader.onload = () => setPreview(String(reader.result))
            reader.readAsDataURL(f)
          } else setPreview(null)
        }} />
      </label>

      <Field label="Title" value={title} onChange={e => setTitle(e.target.value)}
             placeholder="LG fridge — receipt and warranty" />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Select label="Category" value={category} onChange={e => setCategory(e.target.value)}>
          {CATEGORIES.map(c => <option key={c} value={c}>{nice(c)}</option>)}
        </Select>
        <Field label="Expires" type="date" value={expiresOn} onChange={e => setExpiresOn(e.target.value)} />
      </div>
      <Select label="About which item" value={linkItemId} onChange={e => setLinkItemId(e.target.value)}>
        <option value="">Nothing in particular</option>
        {items.slice(0, 40).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
      </Select>
      <p className="text-xs text-muted -mt-1 mb-3.5">
        Stored in the household's private bucket. Opening it mints a link that expires, so a copied address stops working.
      </p>
      {save.error && <p className="text-sm text-danger mb-3">
        {save.error instanceof Error ? save.error.message : 'That did not upload.'}</p>}
      <Button size="lg" disabled={save.isPending || !file || !title.trim()}
        onClick={() => file && save.mutate({
          householdId, file, title: title.trim(), category,
          expiresOn: expiresOn || null, linkItemId: linkItemId || null,
        })}>
        {save.isPending ? 'Uploading…' : 'Add it'}
      </Button>
    </Dialog>
  )
}

function DocDialog({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const qc = useQueryClient()
  const [url, setUrl] = React.useState<string | null>(null)
  const [opening, setOpening] = React.useState(false)
  const isImage = (doc.mime_type ?? '').startsWith('image/')

  React.useEffect(() => {
    if (!isImage) return
    let live = true
    signedUrl(BUCKETS.documents, doc.storage_path, 300)
      .then(u => live && setUrl(u)).catch(() => {})
    return () => { live = false }
  }, [doc.storage_path, isImage])

  const remove = useMutation({
    mutationFn: () => deleteDocument(doc),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['documents'] }); onClose() },
  })

  return (
    <Dialog title={doc.title} onClose={onClose}>
      {isImage && url
        ? <img src={url} alt="" className="w-full max-h-[260px] object-contain bg-card border border-line rounded-lg mb-3.5" />
        : <div className="aspect-[16/6] bg-card border border-line rounded-lg grid place-items-center mb-3.5 text-muted font-mono text-[13px]">
            {extOf(doc)} · {sizeOf(doc.bytes)}
          </div>}
      <div className="grid grid-cols-2 gap-2 mb-3.5">
        <Cell k="Category" v={nice(doc.category)} />
        <Cell k="Added" v={doc.created_at.slice(0, 10)} />
        <Cell k="Expires" v={doc.expires_on ?? 'No expiry'} />
        <Cell k="Linked to" v={doc.document_links.length ? `${doc.document_links.length} record` : 'Nothing'} />
      </div>
      <p className="text-xs text-muted mb-3.5">
        Opening this mints a signed link that expires shortly after. It is never served from a public address,
        and only members of this household can ask for one.
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => remove.mutate()} disabled={remove.isPending}>Delete</Button>
        <Button className="flex-1" disabled={opening} onClick={async () => {
          setOpening(true)
          try {
            const link = await signedUrl(BUCKETS.documents, doc.storage_path, 60)
            window.open(link, '_blank', 'noopener')
          } finally { setOpening(false) }
        }}>
          {opening ? 'Minting a link…' : 'Open the file'}
        </Button>
      </div>
    </Dialog>
  )
}

const Cell = ({ k, v }: { k: string; v: string }) => (
  <div className="bg-card border border-line rounded-lg px-2.5 py-2">
    <div className="text-2xs text-muted">{k}</div>
    <div className="text-[13px] font-medium mt-0.5 truncate">{v}</div>
  </div>
)
