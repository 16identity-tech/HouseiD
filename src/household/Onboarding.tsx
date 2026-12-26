import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthProvider'
import { useHousehold } from './HouseholdProvider'
import { acceptInvitation, addFamilyMember, createHousehold } from '@/lib/queries'
import { AuthLayout } from '@/auth/SignIn'
import { Button, Card, Field, Select } from '@/components/ui'

/** Shown when the signed-in adult belongs to no household yet. */
export default function Onboarding() {
  const { user } = useAuth()
  const { pendingInvites, refresh } = useHousehold()
  const qc = useQueryClient()
  const [step, setStep] = React.useState<1 | 2>(1)
  const [householdId, setHouseholdId] = React.useState<string | null>(null)
  const [name, setName] = React.useState('')
  const [currency, setCurrency] = React.useState('KES')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    setBusy(true); setError(null)
    try {
      const household = await createHousehold({
        name,
        currency,
        userId: user.id,
        fullName: (user.user_metadata?.full_name as string) || user.email || 'Me',
      })
      setHouseholdId(household.id)
      setStep(2)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the household.')
    } finally { setBusy(false) }
  }

  if (pendingInvites.length) {
    const invite = pendingInvites[0]
    return (
      <AuthLayout title="You have been invited" sub={`${invite.households?.name ?? 'A household'} would like you to join.`}>
        <Button size="lg" onClick={async () => {
          await acceptInvitation(invite.id)
          await qc.invalidateQueries({ queryKey: ['memberships'] })
          refresh()
        }}>Join the household</Button>
      </AuthLayout>
    )
  }

  if (step === 2 && householdId) return <AddPeople householdId={householdId} onDone={refresh} />

  return (
    <AuthLayout title="Set up your household" sub="You can invite the other adult once this is done.">
      <form onSubmit={create}>
        <Field label="Household name" required placeholder="The Mwaura household"
               value={name} onChange={e => setName(e.target.value)} />
        <Select label="Currency" value={currency} onChange={e => setCurrency(e.target.value)}>
          <option value="KES">Kenyan shilling (KES)</option>
          <option value="UGX">Ugandan shilling (UGX)</option>
          <option value="TZS">Tanzanian shilling (TZS)</option>
          <option value="USD">US dollar (USD)</option>
          <option value="GBP">Pound sterling (GBP)</option>
          <option value="EUR">Euro (EUR)</option>
        </Select>
        {error && <p className="text-sm text-danger mb-3">{error}</p>}
        <Button size="lg" disabled={busy}>{busy ? 'Creating…' : 'Create household'}</Button>
      </form>
    </AuthLayout>
  )
}

function AddPeople({ householdId, onDone }: { householdId: string; onDone: () => void }) {
  const [people, setPeople] = React.useState<{ name: string; relationship: string; isAdult: boolean }[]>([])
  const [name, setName] = React.useState('')
  const [relationship, setRelationship] = React.useState('Daughter')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const adultRelationships = ['Partner', 'Spouse', 'Parent', 'Other adult']

  async function finish() {
    setBusy(true); setError(null)
    try {
      for (const p of people) {
        await addFamilyMember({ householdId, name: p.name, relationship: p.relationship, isAdult: p.isAdult })
      }
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save everyone.')
    } finally { setBusy(false) }
  }

  return (
    <AuthLayout title="Who lives here?" sub="Children are profiles managed by the adults, not accounts.">
      <div className="flex gap-2 items-end mb-4">
        <div className="flex-1"><Field label="Name" value={name} onChange={e => setName(e.target.value)} /></div>
        <div className="w-[128px]">
          <Select label="Relationship" value={relationship} onChange={e => setRelationship(e.target.value)}>
            {['Daughter', 'Son', 'Child', ...adultRelationships].map(r => <option key={r}>{r}</option>)}
          </Select>
        </div>
      </div>
      <Button variant="secondary" className="w-full mb-4" type="button"
        onClick={() => {
          if (!name.trim()) return
          setPeople(p => [...p, { name: name.trim(), relationship, isAdult: adultRelationships.includes(relationship) }])
          setName('')
        }}>Add person</Button>

      {people.length > 0 && (
        <Card className="mb-4 divide-y divide-line">
          {people.map((p, i) => (
            <div key={i} className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="text-sm font-medium flex-1">{p.name}</span>
              <span className="text-xs text-muted">{p.relationship}</span>
              <button type="button" className="text-muted hover:text-danger text-sm"
                      onClick={() => setPeople(list => list.filter((_, j) => j !== i))}>remove</button>
            </div>
          ))}
        </Card>
      )}

      {error && <p className="text-sm text-danger mb-3">{error}</p>}
      <Button size="lg" onClick={finish} disabled={busy}>
        {busy ? 'Saving…' : people.length ? 'Finish setup' : 'Skip for now'}
      </Button>
    </AuthLayout>
  )
}
