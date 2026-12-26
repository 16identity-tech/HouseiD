// Shapes returned by the database. These mirror the migrations in
// house-dengeal-database. Replace with `supabase gen types typescript`
// output once the project exists; the names are deliberately identical.

export type HouseholdRole = 'owner' | 'administrator' | 'member' | 'viewer'
export type TransactionKind = 'income' | 'expense' | 'transfer' | 'refund' | 'adjustment'
export type AccountKind = 'bank' | 'mobile_money' | 'cash' | 'credit' | 'savings' | 'other'
export type NeedStatus =
  | 'have_it' | 'running_low' | 'needs_replacement' | 'outgrown' | 'no_longer_needed' | 'wishlist'

export type Household = {
  id: string
  name: string
  base_currency: string
  country_code: string
  time_zone: string
  period_start_day: number
}

export type Membership = {
  id: string
  household_id: string
  user_id: string
  role: HouseholdRole
  accepted_at: string | null
  households: Household | null
}

export type FamilyProfile = {
  id: string
  household_id: string
  user_id: string | null
  name: string
  relationship: string | null
  is_adult: boolean
  date_of_birth: string | null
  accent_colour: string | null
}

export type AccountBalance = {
  account_id: string
  household_id: string
  name: string
  kind: AccountKind
  currency: string
  is_savings: boolean
  balance: number
}

export type BudgetActual = {
  budget_id: string
  household_id: string
  category_id: string
  category_name: string
  period_label: string
  starts_on: string
  ends_on: string
  allocated: number
  actual: number
  remaining: number
}

export type Transaction = {
  id: string
  kind: TransactionKind
  description: string
  amount: number
  currency: string
  occurred_on: string
  payment_method: string | null
  budget_categories: { name: string } | null
}

export type HouseholdAssets = {
  household_id: string
  item_count: number
  acquisition_value: number
  estimated_value: number
}

export type OpenNeed = {
  id: string
  member_id: string
  member_name: string
  title: string
  status: NeedStatus
  priority: 'low' | 'medium' | 'high'
  estimated_cost: number | null
  currency: string
  needed_by: string | null
}

export type Upcoming = {
  household_id: string
  source: 'bill' | 'reminder' | 'warranty'
  id: string
  title: string
  due_on: string
  assigned_to: string | null
}
