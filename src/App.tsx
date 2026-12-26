import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/auth/AuthProvider'
import { HouseholdProvider, useHousehold } from '@/household/HouseholdProvider'
import { isConfigured } from '@/lib/supabase'
import AppShell from '@/components/AppShell'
import SignIn, { AuthLayout } from '@/auth/SignIn'
import SignUp from '@/auth/SignUp'
import Onboarding from '@/household/Onboarding'
import Dashboard from '@/routes/Dashboard'
import Family from '@/routes/Family'
import SettingsPage from '@/routes/Settings'
import Money from '@/routes/money'
import Reports from '@/routes/reports'
import Inventory from '@/routes/inventory'
import Shopping from '@/routes/shopping'
import Planner from '@/routes/planner'
import Documents from '@/routes/documents'
import { Card, ErrorNote } from '@/components/ui'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false } },
})

export default function App() {
  if (!isConfigured) return <SetupNeeded />
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/sign-in" element={<SignIn />} />
            <Route path="/sign-up" element={<SignUp />} />
            <Route path="/*" element={<Private />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

function Private() {
  const { session, loading } = useAuth()
  if (loading) return <FullPageLoading />
  if (!session) return <Navigate to="/sign-in" replace />
  return (
    <HouseholdProvider>
      <HouseholdRoutes />
    </HouseholdProvider>
  )
}

function HouseholdRoutes() {
  const { loading, error, household } = useHousehold()
  if (loading) return <FullPageLoading />
  if (error) return <div className="p-5"><ErrorNote error={error} /></div>
  if (!household) return <Onboarding />

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Dashboard />} />
        <Route path="money" element={<Money />} />
        <Route path="reports" element={<Reports />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="family" element={<Family />} />
        <Route path="shopping" element={<Shopping />} />
        <Route path="planner" element={<Planner />} />
        <Route path="documents" element={<Documents />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

function FullPageLoading() {
  // The same mark and sweep as the boot splash, so signing in and loading a
  // household feel like one continuous wait rather than three different ones.
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-7 bg-bg">
      <img
        src="/logo-lockup.png" alt="House Dengeal" width={560} height={183}
        className="w-[min(260px,62vw)] h-auto"
      />
      <div className="h-0.5 w-[min(160px,40vw)] overflow-hidden rounded-sm bg-line">
        <i className="block h-full w-2/5 rounded-sm bg-brand animate-sweep" />
      </div>
    </div>
  )
}

function SetupNeeded() {
  return (
    <AuthLayout title="Connect your database" sub="House Dengeal needs a Supabase project before it can run.">
      <Card className="p-4 bg-surface">
        <ol className="text-sm text-muted space-y-2.5 list-decimal pl-4 marker:text-brand">
          <li>Create a project at supabase.com.</li>
          <li>Apply the migrations from <code className="font-mono text-xs text-ink">house-dengeal-database</code> with <code className="font-mono text-xs text-ink">supabase db reset</code>.</li>
          <li>Run <code className="font-mono text-xs text-ink">supabase/storage_policies.sql</code> once against the project.</li>
          <li>Copy <code className="font-mono text-xs text-ink">.env.example</code> to <code className="font-mono text-xs text-ink">.env</code> and fill in the project URL and anon key.</li>
          <li>Restart the dev server.</li>
        </ol>
      </Card>
    </AuthLayout>
  )
}
