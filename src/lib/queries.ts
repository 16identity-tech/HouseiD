// Every read of household data lives here. Components never build their own
// queries, and nothing recomputes a total that the database already derives:
// spend comes from v_budget_actuals, balances from v_account_balances,
// asset value from v_household_assets.

import { supabase } from './supabase'
import type {
  AccountBalance, AccountKind, BudgetActual, FamilyProfile, Household, HouseholdAssets,
  Membership, OpenNeed, Transaction, Upcoming,
} from './types'
import type { Period } from './period'

const fail = (context: string, error: { message: string } | null) => {
  if (error) throw new Error(`${context}: ${error.message}`)
}

export async function getMemberships(): Promise<Membership[]> {
  const { data, error } = await supabase
    .from('household_memberships')
    .select('id, household_id, user_id, role, accepted_at, households(id, name, base_currency, country_code, time_zone, period_start_day)')
    .order('created_at', { ascending: true })
  fail('Could not load households', error)
  return (data ?? []) as unknown as Membership[]
}

export async function getAccounts(householdId: string): Promise<AccountBalance[]> {
  const { data, error } = await supabase
    .from('v_account_balances')
    .select('*')
    .eq('household_id', householdId)
  fail('Could not load accounts', error)
  return (data ?? []) as AccountBalance[]
}

export async function getBudget(householdId: string, period: Period): Promise<BudgetActual[]> {
  const { data, error } = await supabase
    .from('v_budget_actuals')
    .select('*')
    .eq('household_id', householdId)
    .eq('starts_on', period.startsOn)
    .order('allocated', { ascending: false })
  fail('Could not load the budget', error)
  return (data ?? []) as BudgetActual[]
}

export async function getTransactions(householdId: string, period: Period, limit = 50): Promise<Transaction[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select('id, kind, description, amount, currency, occurred_on, payment_method, budget_categories(name)')
    .eq('household_id', householdId)
    .gte('occurred_on', period.startsOn)
    .lte('occurred_on', period.endsOn)
    .order('occurred_on', { ascending: false })
    .limit(limit)
  fail('Could not load transactions', error)
  return (data ?? []) as unknown as Transaction[]
}

/** Income and expenditure for the period. Transfers are excluded by the view. */
export async function getFlow(householdId: string, period: Period) {
  const { data, error } = await supabase
    .from('v_spendable_transactions')
    .select('kind, amount')
    .eq('household_id', householdId)
    .gte('occurred_on', period.startsOn)
    .lte('occurred_on', period.endsOn)
  fail('Could not load the monthly flow', error)
  const rows = (data ?? []) as { kind: string; amount: number }[]
  const income = rows.filter(r => r.kind === 'income').reduce((t, r) => t + Number(r.amount), 0)
  const spend = rows.reduce((t, r) =>
    r.kind === 'expense' ? t + Number(r.amount) : r.kind === 'refund' ? t - Number(r.amount) : t, 0)
  return { income, spend }
}

export async function getAssets(householdId: string): Promise<HouseholdAssets | null> {
  const { data, error } = await supabase
    .from('v_household_assets')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  fail('Could not load the inventory total', error)
  return (data ?? null) as HouseholdAssets | null
}

export async function getOpenNeeds(householdId: string): Promise<OpenNeed[]> {
  const { data, error } = await supabase
    .from('v_open_needs')
    .select('*')
    .eq('household_id', householdId)
  fail('Could not load family needs', error)
  return (data ?? []) as OpenNeed[]
}

export async function getUpcoming(householdId: string, withinDays = 30): Promise<Upcoming[]> {
  const until = new Date()
  until.setDate(until.getDate() + withinDays)
  const { data, error } = await supabase
    .from('v_upcoming')
    .select('*')
    .eq('household_id', householdId)
    .lte('due_on', until.toISOString().slice(0, 10))
    .order('due_on', { ascending: true })
  fail('Could not load what is coming up', error)
  return (data ?? []) as Upcoming[]
}

export async function getFamily(householdId: string): Promise<FamilyProfile[]> {
  const { data, error } = await supabase
    .from('family_profiles')
    .select('id, household_id, user_id, name, relationship, is_adult, date_of_birth, accent_colour')
    .eq('household_id', householdId)
    .eq('is_archived', false)
    .order('is_adult', { ascending: false })
    .order('sort_order', { ascending: true })
  fail('Could not load the family', error)
  return (data ?? []) as FamilyProfile[]
}

export async function countRows(table: string, householdId: string) {
  const { count, error } = await supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('household_id', householdId)
  fail(`Could not count ${table}`, error)
  return count ?? 0
}

// Writes ------------------------------------------------------------------

export async function createHousehold(input: {
  name: string; currency: string; userId: string; fullName: string
}): Promise<Household> {
  // One call. The database creates the household, the owner membership, the
  // settings, your profile and the starting categories, rooms, lists and
  // account in a single transaction — and takes the owner from the session
  // rather than from anything sent here.
  const { data: id, error } = await supabase.rpc('create_household', {
    p_name: input.name,
    p_currency: input.currency,
    p_full_name: input.fullName,
  })
  fail('Could not create the household', error)

  const { data: household, error: readError } = await supabase
    .from('households').select('*').eq('id', id as string).single()
  fail('The household was created but could not be read back', readError)
  return household as Household
}

export async function addFamilyMember(input: {
  householdId: string; name: string; relationship: string; isAdult: boolean; dateOfBirth?: string | null
}) {
  const { error } = await supabase.from('family_profiles').insert({
    household_id: input.householdId,
    name: input.name,
    relationship: input.relationship,
    is_adult: input.isAdult,
    date_of_birth: input.dateOfBirth || null,
  })
  fail('Could not add that person', error)
}

export async function inviteAdult(input: { householdId: string; email: string; role: 'administrator' | 'member' | 'viewer' }) {
  // The invited adult must already have an account; Supabase Auth admin
  // invites need a service role key and belong on the server, not here.
  const { data: user, error: lookupError } = await supabase
    .from('users').select('id').eq('email', input.email).maybeSingle()
  fail('Could not look that person up', lookupError)
  if (!user) throw new Error('No account uses that email address yet. Ask them to sign up first.')

  const { error } = await supabase.from('household_memberships').insert({
    household_id: input.householdId,
    user_id: (user as { id: string }).id,
    role: input.role,
    invited_at: new Date().toISOString(),
  })
  fail('Could not send that invitation', error)
}

export async function acceptInvitation(membershipId: string) {
  const { error } = await supabase
    .from('household_memberships')
    .update({ accepted_at: new Date().toISOString() })
    .eq('id', membershipId)
  fail('Could not accept the invitation', error)
}

/** Six months of income against expenditure, for the dashboard trend. */
export async function getTrend(householdId: string, months = 6) {
  const start = new Date()
  start.setMonth(start.getMonth() - (months - 1))
  start.setDate(1)
  const from = start.toISOString().slice(0, 10)

  const { data, error } = await supabase
    .from('v_spendable_transactions')
    .select('kind, amount, occurred_on')
    .eq('household_id', householdId)
    .gte('occurred_on', from)
  fail('Could not load the trend', error)

  const buckets = new Map<string, { month: string; income: number; spend: number }>()
  for (let i = 0; i < months; i++) {
    const d = new Date(start)
    d.setMonth(d.getMonth() + i)
    buckets.set(d.toISOString().slice(0, 7), {
      month: d.toLocaleDateString('en-GB', { month: 'short' }), income: 0, spend: 0,
    })
  }
  for (const row of (data ?? []) as { kind: string; amount: number; occurred_on: string }[]) {
    const b = buckets.get(row.occurred_on.slice(0, 7))
    if (!b) continue
    if (row.kind === 'income') b.income += Number(row.amount)
    else if (row.kind === 'expense') b.spend += Number(row.amount)
    else if (row.kind === 'refund') b.spend -= Number(row.amount)
  }
  return [...buckets.values()]
}

// Money module -------------------------------------------------------------

export type Category = {
  id: string; name: string; is_income: boolean
  parent_id: string | null; sort_order: number
}
export type Bill = {
  id: string; name: string; amount: number; currency: string; due_on: string
  status: 'scheduled' | 'due' | 'paid' | 'skipped' | 'cancelled'
  category_id: string | null; account_id: string | null
}
export type Goal = {
  id: string; name: string; target_amount: number; currency: string
  target_date: string | null; account_id: string | null; is_achieved: boolean
  savings_contributions: { amount: number }[]
}

export async function getCategories(householdId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from('budget_categories')
    .select('id, name, is_income, parent_id, sort_order')
    .eq('household_id', householdId)
    .eq('is_archived', false)
    .order('sort_order')
    .order('name')
  fail('Could not load categories', error)
  return (data ?? []) as Category[]
}

export async function getBills(householdId: string): Promise<Bill[]> {
  const { data, error } = await supabase
    .from('bills')
    .select('id, name, amount, currency, due_on, status, category_id, account_id')
    .eq('household_id', householdId)
    .order('due_on')
  fail('Could not load bills', error)
  return (data ?? []) as Bill[]
}

export async function getGoals(householdId: string): Promise<Goal[]> {
  const { data, error } = await supabase
    .from('savings_goals')
    .select('id, name, target_amount, currency, target_date, account_id, is_achieved, savings_contributions(amount)')
    .eq('household_id', householdId)
    .order('created_at')
  fail('Could not load savings goals', error)
  return (data ?? []) as unknown as Goal[]
}

export const goalBalance = (g: Goal) =>
  (g.savings_contributions ?? []).reduce((t, c) => t + Number(c.amount), 0)

export type NewTransaction = {
  householdId: string
  kind: 'income' | 'expense' | 'transfer' | 'refund'
  description: string
  amount: number
  occurredOn: string
  categoryId?: string | null
  accountId?: string | null
  toAccountId?: string | null
  paymentMethod?: string | null
}

export async function createTransaction(tx: NewTransaction): Promise<string> {
  // A transfer carries both accounts and no category; the database refuses
  // it otherwise, and reporting leaves it out of income and expenditure.
  const row = {
    household_id: tx.householdId,
    kind: tx.kind,
    description: tx.description,
    amount: tx.amount,
    occurred_on: tx.occurredOn,
    category_id: tx.kind === 'transfer' ? null : (tx.categoryId ?? null),
    account_id: tx.accountId ?? null,
    to_account_id: tx.kind === 'transfer' ? (tx.toAccountId ?? null) : null,
    payment_method: tx.paymentMethod ?? null,
  }
  const { data, error } = await supabase.from('transactions').insert(row).select('id').single()
  fail('Could not record that transaction', error)
  return (data as { id: string }).id
}

export async function payBill(input: { bill: Bill; householdId: string; accountId: string; paymentMethod: string }) {
  const { bill } = input
  // Dated to the bill, so it lands in the period the bill belongs to.
  const transactionId = await createTransaction({
    householdId: input.householdId,
    kind: 'expense',
    description: bill.name,
    amount: Number(bill.amount),
    occurredOn: bill.due_on,
    categoryId: bill.category_id,
    accountId: input.accountId,
    paymentMethod: input.paymentMethod,
  })
  const { error } = await supabase.from('bills')
    .update({ status: 'paid', paid_at: new Date().toISOString(), paid_transaction_id: transactionId })
    .eq('id', bill.id)
  // bills.paid_transaction_id is unique, so a second payment is refused.
  fail('Could not mark the bill paid', error)
}

export async function saveBudgets(rows: { id: string; planned_amount: number }[]) {
  for (const row of rows) {
    const { error } = await supabase.from('budgets')
      .update({ planned_amount: row.planned_amount }).eq('id', row.id)
    fail('Could not save the allocation', error)
  }
}

export async function addContribution(input: {
  householdId: string; goal: Goal; amount: number; fromAccountId: string; toAccountId: string
}) {
  const transactionId = await createTransaction({
    householdId: input.householdId,
    kind: 'transfer',
    description: `To ${input.goal.name}`,
    amount: input.amount,
    occurredOn: new Date().toISOString().slice(0, 10),
    accountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    paymentMethod: 'Bank',
  })
  const { error } = await supabase.from('savings_contributions').insert({
    household_id: input.householdId,
    goal_id: input.goal.id,
    amount: input.amount,
    transaction_id: transactionId,
  })
  fail('Could not record the contribution', error)
}

// Inventory ----------------------------------------------------------------

export type Item = {
  id: string; name: string; description: string | null
  category_id: string | null; location_id: string | null; owner_member_id: string | null
  acquisition: string; acquired_on: string | null
  purchase_price: number | null; currency: string
  condition: string; status: string; serial_number: string | null
  primary_image_id: string | null
  inventory_categories: { name: string } | null
  locations: { name: string } | null
  family_profiles: { name: string } | null
  item_images: { id: string; storage_path: string }[]
  warranties: { id: string; expires_on: string; provider: string | null }[]
  asset_valuations: { amount: number; source: string; valued_on: string }[]
}
export type Named = { id: string; name: string }
export type HistoryRow = { id: string; field: string; old_value: string | null; new_value: string | null; changed_at: string; note: string | null }

const ITEM_SELECT = `
  id, description, name, category_id, location_id, owner_member_id, acquisition, acquired_on,
  purchase_price, currency, condition, status, serial_number, primary_image_id,
  inventory_categories(name), locations(name), family_profiles(name),
  item_images!item_images_item_id_fkey(id, storage_path),
  warranties(id, expires_on, provider),
  asset_valuations(amount, source, valued_on)`

export async function getItems(householdId: string): Promise<Item[]> {
  const { data, error } = await supabase
    .from('inventory_items').select(ITEM_SELECT)
    .eq('household_id', householdId)
    .order('created_at', { ascending: false })
  fail('Could not load the inventory', error)
  return (data ?? []) as unknown as Item[]
}

export async function getRooms(householdId: string): Promise<Named[]> {
  const { data, error } = await supabase.from('locations').select('id, name')
    .eq('household_id', householdId).order('sort_order')
  fail('Could not load rooms', error)
  return (data ?? []) as Named[]
}

export async function getItemCategories(householdId: string): Promise<(Named & { is_durable: boolean })[]> {
  const { data, error } = await supabase.from('inventory_categories').select('id, name, is_durable')
    .eq('household_id', householdId).order('name')
  fail('Could not load item categories', error)
  return (data ?? []) as (Named & { is_durable: boolean })[]
}

export async function getItemHistory(itemId: string): Promise<HistoryRow[]> {
  const { data, error } = await supabase.from('inventory_history')
    .select('id, field, old_value, new_value, changed_at, note')
    .eq('item_id', itemId).order('changed_at', { ascending: true })
  fail('Could not load the item history', error)
  return (data ?? []) as HistoryRow[]
}

/** Latest valuation, falling back to what was paid. */
export const itemValue = (i: Item) => {
  const latest = [...(i.asset_valuations ?? [])]
    .sort((a, b) => b.valued_on.localeCompare(a.valued_on))[0]
  return { amount: Number(latest?.amount ?? i.purchase_price ?? 0), source: latest?.source ?? 'purchase_price' }
}

export async function createItem(input: {
  householdId: string; name: string; categoryId: string | null; locationId: string | null
  ownerMemberId: string | null; acquisition: string; acquiredOn: string | null
  price: number | null; condition: string; serial: string | null
  warrantyExpires: string | null; file: File | null
}): Promise<{ itemId: string; photoError: string | null }> {
  const { data, error } = await supabase.from('inventory_items').insert({
    household_id: input.householdId,
    name: input.name,
    category_id: input.categoryId,
    location_id: input.locationId,
    owner_member_id: input.ownerMemberId,
    acquisition: input.acquisition,
    acquired_on: input.acquiredOn,
    purchase_price: input.price,
    condition: input.condition,
    serial_number: input.serial,
  }).select('id').single()
  fail('Could not register that item', error)
  const itemId = (data as { id: string }).id

  if (input.price !== null) {
    // The figure recorded today is an estimate until someone appraises it.
    const { error: vErr } = await supabase.from('asset_valuations').insert({
      household_id: input.householdId, item_id: itemId,
      amount: input.price, source: 'purchase_price',
    })
    fail('Could not record the opening value', vErr)
  }
  if (input.warrantyExpires) {
    const { error: wErr } = await supabase.from('warranties').insert({
      household_id: input.householdId, item_id: itemId, expires_on: input.warrantyExpires,
    })
    fail('Could not record the warranty', wErr)
  }
  // The photograph is the one step that reaches outside the database, and it
  // is the least important part of the record. Losing a whole registration
  // because a file would not upload is the wrong trade, so the item stands and
  // the failure is reported instead.
  let photoError: string | null = null
  if (input.file) {
    try {
      await attachItemPhoto(input.householdId, itemId, input.file)
    } catch (e) {
      photoError = e instanceof Error ? e.message : 'The photograph could not be uploaded.'
    }
  }
  return { itemId, photoError }
}

export async function attachItemPhoto(householdId: string, itemId: string, file: File) {
  const { uploadFile, BUCKETS } = await import('./storage')
  const { path, bytes } = await uploadFile(BUCKETS.items, householdId, file)
  const { data, error } = await supabase.from('item_images')
    .insert({ household_id: householdId, item_id: itemId, storage_path: path, bytes })
    .select('id').single()
  fail('Could not attach that photograph', error)
  const { error: uErr } = await supabase.from('inventory_items')
    .update({ primary_image_id: (data as { id: string }).id }).eq('id', itemId)
  fail('Could not set the main photograph', uErr)
}

export async function addValuation(input: {
  householdId: string; itemId: string; amount: number; source: 'estimate' | 'market_lookup' | 'professional_appraisal'; note?: string
}) {
  const { error } = await supabase.from('asset_valuations').insert({
    household_id: input.householdId, item_id: input.itemId,
    amount: input.amount, source: input.source, method_note: input.note ?? null,
  })
  fail('Could not record the valuation', error)
}

export async function logMaintenance(input: {
  householdId: string; itemId: string; title: string; cost: number | null
  provider: string | null; categoryId: string | null; accountId: string | null; nextInMonths: number
}) {
  let transactionId: string | null = null
  if (input.cost) {
    transactionId = await createTransaction({
      householdId: input.householdId, kind: 'expense', description: input.title,
      amount: input.cost, occurredOn: new Date().toISOString().slice(0, 10),
      categoryId: input.categoryId, accountId: input.accountId, paymentMethod: 'M-Pesa',
    })
  }
  const { error } = await supabase.from('maintenance_records').insert({
    household_id: input.householdId, item_id: input.itemId, title: input.title,
    performed_on: new Date().toISOString().slice(0, 10),
    cost: input.cost, provider: input.provider, transaction_id: transactionId,
  })
  fail('Could not log that maintenance', error)

  if (input.nextInMonths > 0) {
    const due = new Date()
    due.setMonth(due.getMonth() + input.nextInMonths)
    const { error: rErr } = await supabase.from('reminders').insert({
      household_id: input.householdId, title: input.title, kind: 'maintenance',
      due_on: due.toISOString().slice(0, 10), item_id: input.itemId,
    })
    fail('Could not schedule the next service', rErr)
  }
  await supabase.from('inventory_items').update({ status: 'active' }).eq('id', input.itemId)
}

/** Ownership and location only. The trigger writes the history row. */
export async function updateItem(itemId: string, patch: Record<string, unknown>) {
  const { error } = await supabase.from('inventory_items').update(patch).eq('id', itemId)
  fail('Could not update that item', error)
}

// Family -------------------------------------------------------------------

export type Need = {
  id: string; member_id: string; title: string; status: NeedStatusValue
  priority: 'low' | 'medium' | 'high'; estimated_cost: number | null; currency: string
  needed_by: string | null; resolved_at: string | null
}
export type NeedStatusValue =
  'have_it' | 'running_low' | 'needs_replacement' | 'outgrown' | 'no_longer_needed' | 'wishlist'
export type Size = { id: string; member_id: string; kind: string; value: string; measured_on: string }

export async function getNeeds(householdId: string): Promise<Need[]> {
  const { data, error } = await supabase.from('personal_needs')
    .select('id, member_id, title, status, priority, estimated_cost, currency, needed_by, resolved_at')
    .eq('household_id', householdId).order('created_at', { ascending: false })
  fail('Could not load needs', error)
  return (data ?? []) as Need[]
}

export async function getSizes(householdId: string): Promise<Size[]> {
  const { data, error } = await supabase.from('personal_sizes')
    .select('id, member_id, kind, value, measured_on')
    .eq('household_id', householdId).order('measured_on', { ascending: false })
  fail('Could not load sizes', error)
  return (data ?? []) as Size[]
}

export async function addNeed(input: {
  householdId: string; memberId: string; title: string; status: NeedStatusValue
  priority: 'low' | 'medium' | 'high'; cost: number | null; neededBy: string | null
  listId?: string | null; memberName?: string
}) {
  const { data, error } = await supabase.from('personal_needs').insert({
    household_id: input.householdId, member_id: input.memberId, title: input.title,
    status: input.status, priority: input.priority,
    estimated_cost: input.cost, needed_by: input.neededBy,
    is_wishlist: input.status === 'wishlist',
  }).select('id').single()
  fail('Could not save that need', error)

  if (input.listId) {
    const { error: sErr } = await supabase.from('shopping_items').insert({
      household_id: input.householdId, list_id: input.listId,
      title: `${input.title}${input.memberName ? ` — ${input.memberName}` : ''}`,
      estimated_price: input.cost, priority: input.priority,
      for_member_id: input.memberId, need_id: (data as { id: string }).id,
    })
    fail('Could not add it to the shopping list', sErr)
  }
}

export async function updateNeed(id: string, patch: Record<string, unknown>) {
  const { error } = await supabase.from('personal_needs').update(patch).eq('id', id)
  fail('Could not update that need', error)
}

export async function addSize(input: { householdId: string; memberId: string; kind: string; value: string }) {
  const { error } = await supabase.from('personal_sizes').insert({
    household_id: input.householdId, member_id: input.memberId,
    kind: input.kind, value: input.value,
  })
  fail('Could not record that measurement', error)
}

// Shopping -----------------------------------------------------------------

export type ShoppingList = { id: string; name: string; kind: string }
export type ShoppingItem = {
  id: string; list_id: string; title: string; quantity: number
  estimated_price: number | null; currency: string
  priority: 'low' | 'medium' | 'high'; status: string
  category_id: string | null; for_member_id: string | null; need_id: string | null
  inventory_category_id: string | null
  family_profiles: { name: string } | null
}

export async function getLists(householdId: string): Promise<ShoppingList[]> {
  const { data, error } = await supabase.from('shopping_lists').select('id, name, kind')
    .eq('household_id', householdId).eq('is_archived', false).order('sort_order')
  fail('Could not load the shopping lists', error)
  return (data ?? []) as ShoppingList[]
}

export async function getShoppingItems(householdId: string): Promise<ShoppingItem[]> {
  const { data, error } = await supabase.from('shopping_items')
    .select(`id, list_id, title, quantity, estimated_price, currency, priority, status,
             category_id, for_member_id, need_id, inventory_category_id,
             family_profiles!shopping_items_for_member_id_fkey(name)`)
    .eq('household_id', householdId).order('created_at', { ascending: false })
  fail('Could not load the shopping items', error)
  return (data ?? []) as unknown as ShoppingItem[]
}

export async function addShoppingItem(input: {
  householdId: string; listId: string; title: string; price: number | null
  priority?: 'low' | 'medium' | 'high'; categoryId?: string | null
}) {
  const { error } = await supabase.from('shopping_items').insert({
    household_id: input.householdId, list_id: input.listId, title: input.title,
    estimated_price: input.price, priority: input.priority ?? 'medium',
    category_id: input.categoryId ?? null,
  })
  fail('Could not add that item', error)
}

export async function updateShoppingItem(id: string, patch: Record<string, unknown>) {
  const { error } = await supabase.from('shopping_items').update(patch).eq('id', id)
  fail('Could not update that item', error)
}

export async function deleteShoppingItem(id: string) {
  const { error } = await supabase.from('shopping_items').delete().eq('id', id)
  fail('Could not remove that item', error)
}

/**
 * One trip, one transaction, many purchase records. The database allows
 * several records against one transaction but refuses the same shopping
 * item twice, so a basket cannot be double counted.
 */
export async function recordShop(input: {
  householdId: string; listName: string; categoryId: string | null; accountId: string | null
  lines: { item: ShoppingItem; paid: number }[]
}) {
  const total = input.lines.reduce((t, l) => t + l.paid * Number(l.item.quantity), 0)
  const occurredOn = new Date().toISOString().slice(0, 10)
  const transactionId = await createTransaction({
    householdId: input.householdId, kind: 'expense',
    description: `${input.listName} — ${input.lines.length} items`,
    amount: total, occurredOn, categoryId: input.categoryId,
    accountId: input.accountId, paymentMethod: 'M-Pesa',
  })

  const records = input.lines.map(l => ({
    household_id: input.householdId,
    shopping_item_id: l.item.id,
    need_id: l.item.need_id,
    transaction_id: transactionId,
    quantity: l.item.quantity,
    amount: l.paid * Number(l.item.quantity),
    purchased_on: occurredOn,
  }))
  const { error } = await supabase.from('purchase_records').insert(records)
  fail('Could not record the purchases', error)

  for (const line of input.lines) {
    await updateShoppingItem(line.item.id, { status: 'purchased' })
    // The need is resolved, never deleted.
    if (line.item.need_id) {
      await updateNeed(line.item.need_id, { status: 'have_it', resolved_at: new Date().toISOString() })
    }
  }
  return { transactionId, total }
}

// Planner ------------------------------------------------------------------

export type Reminder = {
  id: string; title: string; kind: string; due_on: string
  assigned_to: string | null; item_id: string | null; completed_at: string | null
  notes: string | null
  recurring_schedules: { frequency: string; interval_n: number } | null
  family_profiles: { name: string } | null
  inventory_items: { name: string } | null
}

export async function getReminders(householdId: string): Promise<Reminder[]> {
  const { data, error } = await supabase.from('reminders')
    .select(`id, title, kind, due_on, assigned_to, item_id, completed_at, notes,
             recurring_schedules(frequency, interval_n), family_profiles(name), inventory_items(name)`)
    .eq('household_id', householdId).order('due_on')
  fail('Could not load reminders', error)
  return (data ?? []) as unknown as Reminder[]
}

export async function createReminder(input: {
  householdId: string; title: string; dueOn: string; kind: string
  assignedTo: string | null; itemId: string | null
  frequency: string | null; notes?: string | null
}) {
  let scheduleId: string | null = null
  if (input.frequency) {
    const { data, error } = await supabase.from('recurring_schedules').insert({
      household_id: input.householdId, frequency: input.frequency,
      starts_on: input.dueOn, next_run_on: input.dueOn,
    }).select('id').single()
    fail('Could not save the repeat', error)
    scheduleId = (data as { id: string }).id
  }
  const { error } = await supabase.from('reminders').insert({
    household_id: input.householdId, title: input.title, due_on: input.dueOn,
    kind: input.kind, assigned_to: input.assignedTo, item_id: input.itemId,
    schedule_id: scheduleId, notes: input.notes ?? null,
  })
  fail('Could not add that reminder', error)
}

const MONTHS_PER: Record<string, number> = {
  monthly: 1, quarterly: 3, biannual: 6, yearly: 12, fortnightly: 0, weekly: 0, daily: 0, custom: 0,
}

/** Completing a repeating reminder schedules the next one and keeps this one. */
export async function completeReminder(r: Reminder, householdId: string) {
  const { error } = await supabase.from('reminders')
    .update({ completed_at: new Date().toISOString() }).eq('id', r.id)
  fail('Could not mark that done', error)

  const freq = r.recurring_schedules?.frequency
  const months = freq ? MONTHS_PER[freq] ?? 0 : 0
  if (months > 0) {
    const next = new Date(r.due_on + 'T00:00:00Z')
    next.setUTCMonth(next.getUTCMonth() + months * (r.recurring_schedules?.interval_n ?? 1))
    const { error: nErr } = await supabase.from('reminders').insert({
      household_id: householdId, title: r.title, kind: r.kind,
      due_on: next.toISOString().slice(0, 10),
      assigned_to: r.assigned_to, item_id: r.item_id, notes: r.notes,
    })
    fail('Could not schedule the next one', nErr)
  }
}

export async function updateReminder(id: string, patch: Record<string, unknown>) {
  const { error } = await supabase.from('reminders').update(patch).eq('id', id)
  fail('Could not update that reminder', error)
}

export async function deleteReminder(id: string) {
  const { error } = await supabase.from('reminders').delete().eq('id', id)
  fail('Could not delete that reminder', error)
}

// Documents ----------------------------------------------------------------

export type Doc = {
  id: string; title: string; category: string; storage_path: string
  mime_type: string | null; bytes: number | null
  issued_on: string | null; expires_on: string | null; created_at: string
  document_links: { entity_type: string; entity_id: string }[]
}

export async function getDocuments(householdId: string): Promise<Doc[]> {
  const { data, error } = await supabase.from('documents')
    .select('id, title, category, storage_path, mime_type, bytes, issued_on, expires_on, created_at, document_links(entity_type, entity_id)')
    .eq('household_id', householdId).order('created_at', { ascending: false })
  fail('Could not load documents', error)
  return (data ?? []) as unknown as Doc[]
}

export async function uploadDocument(input: {
  householdId: string; file: File; title: string; category: string
  expiresOn: string | null; linkItemId: string | null
}) {
  const { uploadFile, BUCKETS } = await import('./storage')
  const { path, bytes, mime } = await uploadFile(BUCKETS.documents, input.householdId, input.file)
  const { data, error } = await supabase.from('documents').insert({
    household_id: input.householdId, title: input.title, category: input.category,
    storage_path: path, mime_type: mime || null, bytes, expires_on: input.expiresOn,
  }).select('id').single()
  fail('Could not save that document', error)

  if (input.linkItemId) {
    const { error: lErr } = await supabase.from('document_links').insert({
      household_id: input.householdId, document_id: (data as { id: string }).id,
      entity_type: 'inventory_item', entity_id: input.linkItemId,
    })
    fail('Could not link it to the item', lErr)
  }
}

export async function deleteDocument(doc: Doc) {
  const { removeFile, BUCKETS } = await import('./storage')
  const { error } = await supabase.from('documents').delete().eq('id', doc.id)
  fail('Could not delete that document', error)
  await removeFile(BUCKETS.documents, doc.storage_path).catch(() => {})
}


/**
 * A budget period has to exist before anything can be allocated to it.
 * Nothing is written on load — the interface offers it and the household
 * decides.
 */
export async function openBudgetPeriod(input: { householdId: string; period: Period }) {
  const { data, error } = await supabase.from('budget_periods').insert({
    household_id: input.householdId,
    starts_on: input.period.startsOn,
    ends_on: input.period.endsOn,
    label: input.period.label,
  }).select('id').single()
  fail('Could not open that month', error)
  const periodId = (data as { id: string }).id

  const categories = await getCategories(input.householdId)
  if (categories.length) {
    const { error: bErr } = await supabase.from('budgets').insert(
      categories.filter(c => !c.is_income).map(c => ({
        household_id: input.householdId, period_id: periodId, category_id: c.id, planned_amount: 0,
      })))
    fail('Could not add the categories to that month', bErr)
  }
  return periodId
}

export async function createAccount(input: {
  householdId: string; name: string; kind: AccountKind; currency: string
  opening: number; last4: string | null; institution: string | null; isSavings: boolean
}) {
  const { error } = await supabase.from('financial_accounts').insert({
    household_id: input.householdId,
    name: input.name,
    kind: input.kind,
    currency: input.currency,
    opening_balance: input.opening,
    last4: input.last4 || null,
    institution: input.institution || null,
    is_savings: input.isSavings,
  })
  fail('Could not add that account', error)
}

export async function createBill(input: {
  householdId: string; name: string; amount: number; dueOn: string
  categoryId: string | null; accountId: string | null
}) {
  const { error } = await supabase.from('bills').insert({
    household_id: input.householdId, name: input.name, amount: input.amount,
    due_on: input.dueOn, category_id: input.categoryId, account_id: input.accountId,
  })
  fail('Could not add that bill', error)
}

export async function createGoal(input: {
  householdId: string; name: string; target: number; targetDate: string | null; accountId: string | null
}) {
  const { error } = await supabase.from('savings_goals').insert({
    household_id: input.householdId, name: input.name, target_amount: input.target,
    target_date: input.targetDate, account_id: input.accountId,
  })
  fail('Could not add that goal', error)
}

// ---------- categories as a two-level tree ----------
// The planner groups its lines (Home, Food, Children…) and each line sits under
// one. A group is a heading, never something you book against, so pickers show
// the groups as headings and only the lines as choices.

export type CategoryTree = { group: Category | null; items: Category[] }[]

export function categoryTree(categories: Category[]): CategoryTree {
  const groups = categories.filter(c => !c.parent_id)
  const byParent = new Map<string, Category[]>()
  for (const c of categories) {
    if (!c.parent_id) continue
    const list = byParent.get(c.parent_id) ?? []
    list.push(c); byParent.set(c.parent_id, list)
  }
  const tree: CategoryTree = groups
    .filter(g => (byParent.get(g.id) ?? []).length > 0)
    .map(g => ({ group: g, items: byParent.get(g.id)! }))
  // a flat household (no groups yet) still needs its categories offered
  const loose = groups.filter(g => (byParent.get(g.id) ?? []).length === 0)
  if (loose.length) tree.push({ group: null, items: loose })
  return tree
}

/** Every category that can actually be booked against. */
export function leafCategories(categories: Category[]): Category[] {
  return categoryTree(categories).flatMap(t => t.items)
}

// ---------- the quarter ----------

export type QuarterReport = {
  months: { label: string; startsOn: string; income: number; spend: number }[]
  lines: {
    categoryId: string; name: string; group: string
    planned: number; actual: number
  }[]
  income: number
  spend: number
  planned: number
  transactions: number
}

export async function getQuarterReport(
  householdId: string,
  range: { startsOn: string; endsOn: string; months: { startsOn: string; label: string }[] },
  categories: Category[],
): Promise<QuarterReport> {
  const [tx, budgets] = await Promise.all([
    supabase.from('transactions')
      .select('kind, amount, occurred_on, category_id')
      .eq('household_id', householdId)
      .gte('occurred_on', range.startsOn)
      .lte('occurred_on', range.endsOn)
      .in('kind', ['expense', 'income', 'refund']),
    supabase.from('v_budget_actuals')
      .select('category_id, category_name, starts_on, allocated')
      .eq('household_id', householdId)
      .gte('starts_on', range.startsOn)
      .lte('starts_on', range.endsOn),
  ])
  fail('Could not load the quarter', tx.error)
  fail('Could not load the quarter budget', budgets.error)

  const nameOf = new Map(categories.map(c => [c.id, c]))
  const groupOf = (id: string | null) => {
    const c = id ? nameOf.get(id) : undefined
    if (!c) return 'Uncategorised'
    const parent = c.parent_id ? nameOf.get(c.parent_id) : undefined
    return parent?.name ?? c.name
  }

  const months = range.months.map(m => ({ label: m.label, startsOn: m.startsOn, income: 0, spend: 0 }))
  const monthOf = (date: string) => {
    for (let i = months.length - 1; i >= 0; i--) if (date >= months[i].startsOn) return months[i]
    return undefined
  }

  const actual = new Map<string, number>()
  let income = 0, spend = 0
  for (const t of tx.data ?? []) {
    const amount = Number(t.amount)
    const m = monthOf(t.occurred_on as string)
    // a refund is spending handed back, so it reduces the category it came from
    const signed = t.kind === 'refund' ? -amount : amount
    if (t.kind === 'income') { income += amount; if (m) m.income += amount }
    else {
      spend += signed
      if (m) m.spend += signed
      if (t.category_id) actual.set(t.category_id, (actual.get(t.category_id) ?? 0) + signed)
    }
  }

  const planned = new Map<string, { name: string; planned: number }>()
  for (const b of budgets.data ?? []) {
    const key = b.category_id as string
    const row = planned.get(key) ?? { name: b.category_name as string, planned: 0 }
    row.planned += Number(b.allocated)
    planned.set(key, row)
  }

  const ids = new Set([...planned.keys(), ...actual.keys()])
  const lines = [...ids].map(id => ({
    categoryId: id,
    name: planned.get(id)?.name ?? nameOf.get(id)?.name ?? 'Uncategorised',
    group: groupOf(id),
    planned: planned.get(id)?.planned ?? 0,
    actual: actual.get(id) ?? 0,
  })).sort((a, b) => b.actual - a.actual || b.planned - a.planned)

  return {
    months, lines, income, spend,
    planned: [...planned.values()].reduce((t, r) => t + r.planned, 0),
    transactions: (tx.data ?? []).length,
  }
}
