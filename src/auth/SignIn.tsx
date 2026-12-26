import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Button, Card, Field } from '@/components/ui'

export default function SignIn() {
  const navigate = useNavigate()
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) { setError(error.message); return }
    navigate('/', { replace: true })
  }

  return (
    <AuthLayout title="Welcome back" sub="Sign in to your household.">
      <form onSubmit={onSubmit}>
        <Field label="Email" type="email" autoComplete="email" required value={email}
               onChange={e => setEmail(e.target.value)} />
        <Field label="Password" type="password" autoComplete="current-password" required value={password}
               onChange={e => setPassword(e.target.value)} />
        {error && <p className="text-sm text-danger mb-3">{error}</p>}
        <Button size="lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <p className="text-sm text-muted mt-5 text-center">
        No account yet? <Link to="/sign-up" className="text-brand font-medium">Create one</Link>
      </p>
    </AuthLayout>
  )
}

export function AuthLayout({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="min-h-full grid place-items-center p-5">
      <div className="w-full max-w-[380px]">
        <div className="flex items-center gap-2.5 mb-7">
          <div className="w-8 h-8 rounded-lg bg-brand text-[#101112] grid place-items-center font-bold">H</div>
          <div>
            <div className="font-semibold leading-tight">House Dengeal</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">Household</div>
          </div>
        </div>
        <Card className="p-5">
          <h1 className="text-xl">{title}</h1>
          <p className="text-sm text-muted mt-1 mb-5">{sub}</p>
          {children}
        </Card>
      </div>
    </div>
  )
}
