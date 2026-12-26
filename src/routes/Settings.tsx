import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useHousehold } from '@/household/HouseholdProvider'
import { inviteAdult } from '@/lib/queries'
import { Button, Card, CardHead, Field, Pill, Row, Select } from '@/components/ui'
import { useAuth } from '@/auth/AuthProvider'

export default function SettingsPage() {
  const { household, memberships, role, can } = useHousehold()
  const { user } = useAuth()
  const qc = useQueryClient()
  const [email, setEmail] = React.useState('')
  const [inviteRole, setInviteRole] = React.useState<'administrator' | 'member' | 'viewer'>('administrator')
  const [msg, setMsg] = React.useState<{ kind: 'ok' | 'bad'; text: string } | null>(null)
  const [busy, setBusy] = React.useState(false)

  const people = memberships.filter(m => m.household_id === household?.id)

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    if (!household) return
    setBusy(true); setMsg(null)
    try {
      await inviteAdult({ householdId: household.id, email: email.trim(), role: inviteRole })
      setEmail('')
      setMsg({ kind: 'ok', text: 'Invitation created. They will see it next time they sign in.' })
      await qc.invalidateQueries({ queryKey: ['memberships'] })
    } catch (e) {
      setMsg({ kind: 'bad', text: e instanceof Error ? e.message : 'Could not invite them.' })
    } finally { setBusy(false) }
  }

  return (
    <div className="space-y-5 max-w-[720px]">
      <Card className="p-0">
        <CardHead title="Household" />
        <Row><div className="flex-1 text-sm">Name</div><div className="text-sm font-medium">{household?.name}</div></Row>
        <Row><div className="flex-1 text-sm">Currency</div><div className="text-sm font-medium num">{household?.base_currency}</div></Row>
        <Row><div className="flex-1 text-sm">Time zone</div><div className="text-sm font-medium">{household?.time_zone}</div></Row>
        <Row><div className="flex-1 text-sm">Your role</div><Pill tone="data">{role}</Pill></Row>
      </Card>

      <Card className="p-0">
        <CardHead title="Adults" />
        {people.map(m => (
          <Row key={m.id}>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium">
                {m.user_id === user?.id ? 'You' : m.user_id.slice(0, 8)}
              </div>
              <div className="text-[11px] text-muted">
                {m.accepted_at ? 'Active' : 'Invited, not yet accepted'}
              </div>
            </div>
            <Pill tone={m.role === 'owner' ? 'data' : 'neutral'}>{m.role}</Pill>
          </Row>
        ))}
      </Card>

      {can.administer && (
        <Card className="p-4">
          <h3 className="label-xs mb-3">Invite another adult</h3>
          <form onSubmit={invite}>
            <Field label="Their email" type="email" required value={email}
                   onChange={e => setEmail(e.target.value)}
                   hint="They need an account first. Both adults then share one household, with no separate records." />
            <Select label="Role" value={inviteRole} onChange={e => setInviteRole(e.target.value as typeof inviteRole)}>
              <option value="administrator">Administrator — manages money, inventory and people</option>
              <option value="member">Member — adds and edits records</option>
              <option value="viewer">Viewer — read only</option>
            </Select>
            {msg && <p className={`text-sm mb-3 ${msg.kind === 'ok' ? 'text-ok' : 'text-danger'}`}>{msg.text}</p>}
            <Button disabled={busy}>{busy ? 'Inviting…' : 'Send invitation'}</Button>
          </form>
        </Card>
      )}
    </div>
  )
}
