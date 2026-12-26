import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key)

// Built lazily so a missing .env shows a setup screen rather than a
// blank page with an error in the console.
export const supabase: SupabaseClient = isConfigured
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } })
  : (new Proxy({}, {
      get() {
        throw new Error('Supabase is not configured. Copy .env.example to .env.')
      },
    }) as SupabaseClient)
