-- House Dengeal — 0012 derived reporting
-- Calculations live here so the interface and the assistant read the same
-- numbers. Nothing recomputes spend in application code.

-- security_invoker = true on every view. Without it a view runs with its
-- owner's rights and quietly bypasses the row level security of the tables
-- underneath, which would let any signed-in user read every household.

-- Transfers are excluded from both income and expenditure.
create or replace view public.v_spendable_transactions with (security_invoker = true) as
  select * from public.transactions where kind <> 'transfer';

create or replace view public.v_account_balances with (security_invoker = true) as
  select a.id as account_id, a.household_id, a.name, a.kind, a.currency, a.is_savings,
         a.opening_balance
         + coalesce((select sum(case when t.kind in ('income','refund') then t.amount
                                     when t.kind in ('expense') then -t.amount
                                     when t.kind = 'adjustment' then t.amount
                                     else 0 end)
                     from public.transactions t
                     where t.account_id = a.id and t.kind <> 'transfer'), 0)
         - coalesce((select sum(t.amount) from public.transactions t
                     where t.account_id = a.id and t.kind = 'transfer'), 0)
         + coalesce((select sum(t.amount) from public.transactions t
                     where t.to_account_id = a.id and t.kind = 'transfer'), 0)
         as balance
  from public.financial_accounts a
  where not a.is_archived;

create or replace view public.v_budget_actuals with (security_invoker = true) as
  select b.id as budget_id, b.household_id, b.period_id, b.category_id,
         c.name as category_name, p.label as period_label, p.starts_on, p.ends_on,
         b.planned_amount + b.rolled_in as allocated,
         coalesce(sum(case when t.kind = 'refund' then -t.amount else t.amount end), 0) as actual,
         (b.planned_amount + b.rolled_in)
           - coalesce(sum(case when t.kind = 'refund' then -t.amount else t.amount end), 0) as remaining
  from public.budgets b
  join public.budget_periods p on p.id = b.period_id
  join public.budget_categories c on c.id = b.category_id
  left join public.transactions t
    on t.category_id = b.category_id
   and t.household_id = b.household_id
   and t.occurred_on between p.starts_on and p.ends_on
   and t.kind in ('expense','refund')
  group by b.id, c.name, p.label, p.starts_on, p.ends_on;

-- Latest valuation per item, falling back to the purchase price.
create or replace view public.v_item_value with (security_invoker = true) as
  select i.id as item_id, i.household_id, i.name, i.category_id, i.location_id,
         i.owner_member_id, i.status, i.purchase_price, i.currency,
         coalesce(v.amount, i.purchase_price, 0) as estimated_value,
         coalesce(v.source::text, 'purchase_price') as value_source,
         v.valued_on
  from public.inventory_items i
  left join lateral (
    select amount, source, valued_on from public.asset_valuations av
    where av.item_id = i.id order by av.valued_on desc, av.created_at desc limit 1
  ) v on true
  where i.status in ('active','under_maintenance');

comment on view public.v_item_value is
  'value_source is estimate or purchase_price unless a professional_appraisal exists. The interface must say so.';

create or replace view public.v_household_assets with (security_invoker = true) as
  select household_id,
         count(*) as item_count,
         sum(coalesce(purchase_price,0)) as acquisition_value,
         sum(estimated_value) as estimated_value
  from public.v_item_value
  group by household_id;

create or replace view public.v_open_needs with (security_invoker = true) as
  select n.id, n.household_id, n.member_id, f.name as member_name, n.title,
         n.status, n.priority, n.estimated_cost, n.currency, n.needed_by
  from public.personal_needs n
  join public.family_profiles f on f.id = n.member_id
  where n.resolved_at is null
    and n.status in ('running_low','needs_replacement','outgrown');

create or replace view public.v_upcoming with (security_invoker = true) as
  select household_id, 'bill'::text as source, id, name as title, due_on, null::uuid as assigned_to
  from public.bills where status in ('scheduled','due')
  union all
  select household_id, 'reminder', id, title, due_on, assigned_to
  from public.reminders where completed_at is null
  union all
  select w.household_id, 'warranty', w.id, i.name || ' warranty ends', w.expires_on, null
  from public.warranties w join public.inventory_items i on i.id = w.item_id;

-- The views are created after the grants in 0011, so grant on them here.
grant select on all tables in schema public to authenticated;
