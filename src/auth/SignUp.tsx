import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Button, Field } from '@/components/ui'
import { AuthLayout } from './SignIn'

export default function SignUp() {
  const navigate = useNavigate()
  const [fullName, setFullName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [sent, setSent] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { data, error } = await supabase.auth.signUp({
      email, password, options: { data: { full_name: fullName } },
    })
    if (error) { setError(error.message); setBusy(false); return }

    // The profile row is created by a trigger on auth.users, not from here.
    // With email confirmation on, sign-up returns no session, so this code
    // would still be the anon role and has no rights to public.users.
    setBusy(false)
    if (data.session) navigate('/', { replace: true })
    else setSent(true)
  }

  if (sent) {
    return (
      <AuthLayout title="Check your email" sub="We sent you a link to confirm your address.">
        <p className="text-sm text-muted">Once confirmed, sign in and set up your household.</p>
        <Link to="/sign-in" className="text-brand text-sm font-medium mt-4 inline-block">Back to sign in</Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Create your account" sub="One account per adult. You will set up the household next.">
      <form onSubmit={onSubmit}>
        <Field label="Your name" required value={fullName} onChange={e => setFullName(e.target.value)} />
        <Field label="Email" type="email" autoComplete="email" required value={email}
               onChange={e => setEmail(e.target.value)} />
        <Field label="Password" type="password" autoComplete="new-password" required minLength={8}
               hint="At least 8 characters." value={password} onChange={e => setPassword(e.target.value)} />
        {error && <p className="text-sm text-danger mb-3">{error}</p>}
        <Button size="lg" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</Button>
      </form>
      <p className="text-sm text-muted mt-5 text-center">
        Already have an account? <Link to="/sign-in" className="text-brand font-medium">Sign in</Link>
      </p>
    </AuthLayout>
  )
}
