-- House Dengeal — one-shot setup for a fresh Supabase project.
-- Paste the whole file into the Supabase SQL Editor and run it once.
-- It creates the schema, row level security, reporting views and the
-- two private storage buckets. It adds no household data.

-- ============================================================
-- 20270101000100_extensions.sql
-- ============================================================
-- House Dengeal — 0001 extensions and shared enums
create extension if not exists "pgcrypto";
create extension if not exists "citext";

create schema if not exists app_private;

-- Identity -------------------------------------------------------------
create type household_role as enum ('owner','administrator','member','viewer');

-- Money ----------------------------------------------------------------
create type transaction_kind as enum ('income','expense','transfer','refund','adjustment');
create type account_kind     as enum ('bank','mobile_money','cash','credit','savings','other');
create type bill_status      as enum ('scheduled','due','paid','skipped','cancelled');
create type rollover_mode    as enum ('none','carry_surplus','carry_all');

-- Inventory ------------------------------------------------------------
create type item_status      as enum ('active','under_maintenance','transferred','sold','donated','disposed','lost');
create type item_condition   as enum ('excellent','good','fair','poor','broken');
create type acquisition_kind as enum ('purchased','gift','inherited','built','transferred','unknown');
create type valuation_source as enum ('estimate','purchase_price','market_lookup','professional_appraisal');

-- Family ---------------------------------------------------------------
create type need_status      as enum ('have_it','running_low','needs_replacement','outgrown','no_longer_needed','wishlist');
create type need_priority    as enum ('low','medium','high');

-- Shopping -------------------------------------------------------------
create type shopping_status  as enum ('to_buy','saving','ordered','purchased','cancelled');

-- Planning -------------------------------------------------------------
create type reminder_kind    as enum ('maintenance','warranty','subscription','insurance','school','family','task','other');
create type schedule_freq    as enum ('daily','weekly','fortnightly','monthly','quarterly','biannual','yearly','custom');

-- Documents ------------------------------------------------------------
create type document_category as enum ('receipt','warranty','manual','insurance','property','school','identification','financial_statement','other');

-- ============================================================
-- 20270101000200_identity.sql
-- ============================================================
-- House Dengeal — 0002 identity, membership and the RLS helper functions
-- Every household-owned table carries household_id and is isolated by the
-- helpers at the bottom of this file. Create this before any other domain.

create table public.users (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         citext not null,
  full_name     text   not null default '',
  avatar_url    text,
  locale        text   not null default 'en-KE',
  time_zone     text   not null default 'Africa/Nairobi',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.users is 'Application profile for an authenticated account. One row per auth.users row.';

create table public.households (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (length(btrim(name)) > 0),
  base_currency     char(3) not null default 'KES',
  country_code      char(2) not null default 'KE',
  time_zone         text not null default 'Africa/Nairobi',
  period_start_day  smallint not null default 1 check (period_start_day between 1 and 28),
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table public.household_memberships (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  user_id       uuid not null references public.users (id) on delete cascade,
  role          household_role not null default 'member',
  invited_by    uuid references public.users (id) on delete set null,
  invited_at    timestamptz,
  accepted_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, user_id)
);
create index on public.household_memberships (user_id);
create index on public.household_memberships (household_id);

-- A household must keep at least one owner. Enforced in 0010 by trigger.

create table public.member_profiles (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  user_id       uuid not null references public.users (id) on delete cascade,
  display_name  text not null default '',
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, user_id)
);
comment on table public.member_profiles is
  'Per-household presentation settings for an adult user. The person themself — child or adult — lives in family_profiles.';

-- RLS helpers ----------------------------------------------------------
-- SECURITY DEFINER so they read memberships without re-entering RLS.
-- Without this, a policy on household_memberships that selects from
-- household_memberships recurses and every query fails.

create or replace function app_private.household_ids(uid uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select household_id from public.household_memberships
  where user_id = uid and accepted_at is not null
$$;

create or replace function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.household_memberships
    where household_id = hid
      and user_id = auth.uid()
      and accepted_at is not null
  )
$$;

create or replace function public.has_household_role(hid uuid, allowed household_role[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.household_memberships
    where household_id = hid
      and user_id = auth.uid()
      and accepted_at is not null
      and role = any (allowed)
  )
$$;

-- Anyone who may change household records: everyone except a viewer.
create or replace function public.can_write_household(hid uuid)
returns boolean
language sql
stable
as $$
  select public.has_household_role(hid, array['owner','administrator','member']::household_role[])
$$;

-- Owner or administrator: money, membership and settings.
create or replace function public.can_administer_household(hid uuid)
returns boolean
language sql
stable
as $$
  select public.has_household_role(hid, array['owner','administrator']::household_role[])
$$;

revoke all on function app_private.household_ids(uuid) from public, anon, authenticated;

-- ============================================================
-- 20270101000300_finance.sql
-- ============================================================
-- House Dengeal — 0003 money
-- Amounts are numeric(14,2) and always travel with an explicit currency code.

create table public.financial_accounts (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  name           text not null check (length(btrim(name)) > 0),
  kind           account_kind not null default 'bank',
  institution    text,
  last4          text check (last4 ~ '^[0-9]{4}$'),
  currency       char(3) not null default 'KES',
  opening_balance numeric(14,2) not null default 0,
  is_savings     boolean not null default false,
  is_archived    boolean not null default false,
  sort_order     smallint not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (household_id, name)
);
comment on column public.financial_accounts.last4 is
  'Last four digits only. Full account and card numbers are never stored.';

create table public.budget_categories (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  parent_id     uuid references public.budget_categories (id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0),
  icon          text,
  colour        text,
  is_income     boolean not null default false,
  is_archived   boolean not null default false,
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, parent_id, name)
);
create index on public.budget_categories (household_id, parent_id);
-- A category may not be its own parent. Deeper cycles are blocked in 0010.
alter table public.budget_categories add constraint category_not_self_parent check (id <> parent_id);

create table public.budget_periods (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  starts_on     date not null,
  ends_on       date not null,
  label         text not null,
  rollover      rollover_mode not null default 'none',
  closed_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_on > starts_on),
  unique (household_id, starts_on)
);
create index on public.budget_periods (household_id, starts_on desc);

create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  period_id     uuid not null references public.budget_periods (id) on delete cascade,
  category_id   uuid not null references public.budget_categories (id) on delete cascade,
  planned_amount numeric(14,2) not null default 0 check (planned_amount >= 0),
  currency      char(3) not null default 'KES',
  rolled_in     numeric(14,2) not null default 0,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (period_id, category_id)
);
comment on table public.budgets is
  'Planned allocation only. Actual spend is derived from transactions, never written here.';

create table public.transactions (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  kind            transaction_kind not null,
  description     text not null check (length(btrim(description)) > 0),
  amount          numeric(14,2) not null check (amount > 0),
  currency        char(3) not null default 'KES',
  occurred_on     date not null default current_date,
  category_id     uuid references public.budget_categories (id) on delete set null,
  account_id      uuid references public.financial_accounts (id) on delete set null,
  to_account_id   uuid references public.financial_accounts (id) on delete set null,
  payment_method  text,
  member_id       uuid,                       -- family_profiles, wired up in 0005
  receipt_document_id uuid,                   -- documents, wired up in 0008
  recurring_schedule_id uuid,                 -- recurring_schedules, wired up in 0007
  notes           text,
  created_by      uuid references public.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- A transfer moves money between two of this household's own accounts.
  constraint transfer_has_both_sides check (
    (kind <> 'transfer') or (account_id is not null and to_account_id is not null and account_id <> to_account_id)
  ),
  constraint non_transfer_has_no_destination check (
    (kind = 'transfer') or (to_account_id is null)
  )
);
create index on public.transactions (household_id, occurred_on desc);
create index on public.transactions (household_id, category_id, occurred_on);
create index on public.transactions (account_id);
comment on constraint transfer_has_both_sides on public.transactions is
  'Transfers are one row with a source and a destination, so reporting can exclude them from both income and expenditure.';

create table public.recurring_schedules (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  frequency     schedule_freq not null,
  interval_n    smallint not null default 1 check (interval_n > 0),
  day_of_month  smallint check (day_of_month between 1 and 31),
  day_of_week   smallint check (day_of_week between 0 and 6),
  month_of_year smallint check (month_of_year between 1 and 12),
  starts_on     date not null,
  ends_on       date,
  next_run_on   date,
  last_run_on   date,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index on public.recurring_schedules (household_id, next_run_on) where is_active;

alter table public.transactions
  add constraint transactions_schedule_fk
  foreign key (recurring_schedule_id) references public.recurring_schedules (id) on delete set null;

create table public.bills (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  name           text not null check (length(btrim(name)) > 0),
  amount         numeric(14,2) not null check (amount >= 0),
  currency       char(3) not null default 'KES',
  category_id    uuid references public.budget_categories (id) on delete set null,
  account_id     uuid references public.financial_accounts (id) on delete set null,
  schedule_id    uuid references public.recurring_schedules (id) on delete set null,
  due_on         date not null,
  status         bill_status not null default 'scheduled',
  paid_at        timestamptz,
  paid_transaction_id uuid references public.transactions (id) on delete set null,
  remind_days_before smallint not null default 3 check (remind_days_before >= 0),
  is_variable    boolean not null default false,
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint paid_bill_has_timestamp check ((status <> 'paid') or paid_at is not null),
  unique (paid_transaction_id)
);
create index on public.bills (household_id, due_on) where status in ('scheduled','due');

create table public.savings_goals (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0),
  target_amount numeric(14,2) not null check (target_amount > 0),
  currency      char(3) not null default 'KES',
  target_date   date,
  account_id    uuid references public.financial_accounts (id) on delete set null,
  member_id     uuid,                          -- family_profiles, wired up in 0005
  is_achieved   boolean not null default false,
  achieved_at   timestamptz,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, name)
);

create table public.savings_contributions (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  goal_id        uuid not null references public.savings_goals (id) on delete cascade,
  amount         numeric(14,2) not null check (amount <> 0),
  currency       char(3) not null default 'KES',
  contributed_on date not null default current_date,
  transaction_id uuid references public.transactions (id) on delete set null,
  created_by     uuid references public.users (id) on delete set null,
  notes          text,
  created_at     timestamptz not null default now(),
  unique (transaction_id)
);
create index on public.savings_contributions (goal_id, contributed_on desc);
comment on constraint savings_contributions_transaction_id_key on public.savings_contributions is
  'One contribution per transaction, so moving money to a goal cannot be counted twice.';

-- ============================================================
-- 20270101000400_inventory.sql
-- ============================================================
-- House Dengeal — 0004 home inventory

create table public.locations (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  parent_id     uuid references public.locations (id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0),
  kind          text not null default 'room',
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, parent_id, name),
  check (id <> parent_id)
);

create table public.inventory_categories (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  parent_id     uuid references public.inventory_categories (id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0),
  icon          text,
  is_durable    boolean not null default true,
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, parent_id, name),
  check (id <> parent_id)
);
comment on column public.inventory_categories.is_durable is
  'False for consumables such as groceries, which generate financial records but are not registered as assets.';

create table public.inventory_items (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  name              text not null check (length(btrim(name)) > 0),
  description       text,
  category_id       uuid references public.inventory_categories (id) on delete set null,
  location_id       uuid references public.locations (id) on delete set null,
  owner_member_id   uuid,                        -- family_profiles, wired up in 0005
  acquisition       acquisition_kind not null default 'purchased',
  acquired_on       date,
  purchase_price    numeric(14,2) check (purchase_price >= 0),
  currency          char(3) not null default 'KES',
  condition         item_condition not null default 'good',
  status            item_status not null default 'active',
  serial_number     text,
  model             text,
  brand             text,
  quantity          integer not null default 1 check (quantity > 0),
  primary_image_id  uuid,                        -- item_images, wired up below
  notes             text,
  disposed_on       date,
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint disposed_item_has_date check (
    status not in ('sold','donated','disposed','lost') or disposed_on is not null
  )
);
create index on public.inventory_items (household_id, status);
create index on public.inventory_items (household_id, location_id);
create index on public.inventory_items (household_id, category_id);
create index on public.inventory_items (owner_member_id);

create table public.item_images (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  item_id       uuid not null references public.inventory_items (id) on delete cascade,
  storage_path  text not null,
  width         integer,
  height        integer,
  bytes         bigint,
  caption       text,
  sort_order    smallint not null default 0,
  uploaded_by   uuid references public.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index on public.item_images (item_id, sort_order);

alter table public.inventory_items
  add constraint inventory_items_primary_image_fk
  foreign key (primary_image_id) references public.item_images (id) on delete set null;

create table public.warranties (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  item_id         uuid not null references public.inventory_items (id) on delete cascade,
  provider        text,
  reference       text,
  starts_on       date,
  expires_on      date not null,
  covers          text,
  document_id     uuid,                          -- documents, wired up in 0008
  reminder_days_before smallint not null default 30 check (reminder_days_before >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (starts_on is null or expires_on >= starts_on)
);
create index on public.warranties (household_id, expires_on);

create table public.asset_valuations (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  item_id       uuid not null references public.inventory_items (id) on delete cascade,
  amount        numeric(14,2) not null check (amount >= 0),
  currency      char(3) not null default 'KES',
  valued_on     date not null default current_date,
  source        valuation_source not null default 'estimate',
  method_note   text,
  created_by    uuid references public.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (item_id, valued_on, source)
);
create index on public.asset_valuations (item_id, valued_on desc);
comment on column public.asset_valuations.source is
  'Only professional_appraisal may be presented as a formal valuation. Everything else is an estimate and must be labelled as one in the interface.';

create table public.inventory_history (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  item_id       uuid not null references public.inventory_items (id) on delete cascade,
  field         text not null,
  old_value     text,
  new_value     text,
  changed_by    uuid references public.users (id) on delete set null,
  changed_at    timestamptz not null default now(),
  note          text
);
create index on public.inventory_history (item_id, changed_at desc);
comment on table public.inventory_history is
  'Append-only. Written by a trigger when watched columns change, so a transfer between members keeps the item history.';

create table public.maintenance_records (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  item_id        uuid references public.inventory_items (id) on delete cascade,
  title          text not null,
  performed_on   date,
  due_on         date,
  cost           numeric(14,2) check (cost >= 0),
  currency       char(3) not null default 'KES',
  provider       text,
  transaction_id uuid references public.transactions (id) on delete set null,
  schedule_id    uuid references public.recurring_schedules (id) on delete set null,
  notes          text,
  created_by     uuid references public.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.maintenance_records (household_id, due_on);

-- ============================================================
-- 20270101000500_family.sql
-- ============================================================
-- House Dengeal — 0005 family spaces
-- A family_profile is a person in the household. Children have a profile and
-- no account; adults have a profile and may also be linked to a user.

create table public.family_profiles (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  user_id       uuid references public.users (id) on delete set null,
  name          text not null check (length(btrim(name)) > 0),
  relationship  text,
  is_adult      boolean not null default false,
  date_of_birth date,
  avatar_path   text,
  accent_colour text,
  notes         text,
  is_archived   boolean not null default false,
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, user_id)
);
create index on public.family_profiles (household_id);
comment on column public.family_profiles.user_id is
  'Set when this person also signs in. Children are managed by adults and carry no account.';

-- Deferred foreign keys from earlier migrations.
alter table public.transactions     add constraint transactions_member_fk
  foreign key (member_id) references public.family_profiles (id) on delete set null;
alter table public.savings_goals    add constraint savings_goals_member_fk
  foreign key (member_id) references public.family_profiles (id) on delete set null;
alter table public.inventory_items  add constraint inventory_items_owner_fk
  foreign key (owner_member_id) references public.family_profiles (id) on delete set null;

create table public.personal_sizes (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  member_id     uuid not null references public.family_profiles (id) on delete cascade,
  kind          text not null,                  -- clothing, shoes, height, head, other
  value         text not null,
  unit          text,
  measured_on   date not null default current_date,
  created_at    timestamptz not null default now(),
  unique (member_id, kind, measured_on)
);
create index on public.personal_sizes (member_id, kind, measured_on desc);
comment on table public.personal_sizes is
  'Kept as history, not overwritten, so growth over time is visible and replacement can be anticipated.';

create table public.personal_needs (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households (id) on delete cascade,
  member_id        uuid not null references public.family_profiles (id) on delete cascade,
  title            text not null check (length(btrim(title)) > 0),
  status           need_status not null default 'needs_replacement',
  priority         need_priority not null default 'medium',
  estimated_cost   numeric(14,2) check (estimated_cost >= 0),
  currency         char(3) not null default 'KES',
  needed_by        date,
  category_id      uuid references public.inventory_categories (id) on delete set null,
  linked_item_id   uuid references public.inventory_items (id) on delete set null,
  is_wishlist      boolean not null default false,
  resolved_at      timestamptz,
  notes            text,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on public.personal_needs (household_id, status);
create index on public.personal_needs (member_id, status);
comment on table public.personal_needs is
  'The need record is never deleted when the item is bought. It is resolved, so the history of what the household needed survives the purchase.';

-- ============================================================
-- 20270101000600_shopping.sql
-- ============================================================
-- House Dengeal — 0006 shopping
-- purchase_records is the join that holds the chain together:
-- need -> shopping item -> transaction -> inventory item.

create table public.shopping_lists (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  name          text not null check (length(btrim(name)) > 0),
  kind          text not null default 'general',
  is_archived   boolean not null default false,
  sort_order    smallint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, name)
);

create table public.shopping_items (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households (id) on delete cascade,
  list_id          uuid not null references public.shopping_lists (id) on delete cascade,
  title            text not null check (length(btrim(title)) > 0),
  description      text,
  quantity         numeric(10,2) not null default 1 check (quantity > 0),
  unit             text,
  estimated_price  numeric(14,2) check (estimated_price >= 0),
  currency         char(3) not null default 'KES',
  priority         need_priority not null default 'medium',
  status           shopping_status not null default 'to_buy',
  category_id      uuid references public.budget_categories (id) on delete set null,
  inventory_category_id uuid references public.inventory_categories (id) on delete set null,
  assigned_to      uuid references public.family_profiles (id) on delete set null,
  for_member_id    uuid references public.family_profiles (id) on delete set null,
  need_id          uuid references public.personal_needs (id) on delete set null,
  wanted_by        date,
  savings_goal_id  uuid references public.savings_goals (id) on delete set null,
  cancelled_reason text,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on public.shopping_items (household_id, status, priority);
create index on public.shopping_items (list_id);
create index on public.shopping_items (need_id);

create table public.purchase_records (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  shopping_item_id  uuid references public.shopping_items (id) on delete set null,
  need_id           uuid references public.personal_needs (id) on delete set null,
  transaction_id    uuid references public.transactions (id) on delete set null,
  inventory_item_id uuid references public.inventory_items (id) on delete set null,
  quantity          numeric(10,2) not null default 1 check (quantity > 0),
  amount            numeric(14,2) not null check (amount >= 0),
  currency          char(3) not null default 'KES',
  purchased_on      date not null default current_date,
  vendor            text,
  is_refunded       boolean not null default false,
  refund_transaction_id uuid references public.transactions (id) on delete set null,
  notes             text,
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- A shop is one till receipt covering many items, so a transaction may
  -- carry several purchase records. What must never happen is the same
  -- shopping item being recorded twice against one transaction.
  -- NULLS NOT DISTINCT so two unlinked records cannot share a transaction.
  unique nulls not distinct (shopping_item_id, transaction_id),
  unique (inventory_item_id),
  unique (refund_transaction_id),
  constraint purchase_has_an_anchor check (
    shopping_item_id is not null or need_id is not null or transaction_id is not null
  )
);
create index on public.purchase_records (household_id, purchased_on desc);
create index on public.purchase_records (shopping_item_id);

comment on table public.purchase_records is
  'A purchase may be partial: several rows may point at one shopping item. A supermarket trip is the reverse: one transaction across many rows. A grocery purchase has a transaction and no inventory item; a gift has an inventory item and no transaction.';
comment on constraint purchase_records_shopping_item_id_transaction_id_key on public.purchase_records is
  'One trip, one transaction, many items. The pair is unique so nothing in a basket is counted twice, and bills.paid_transaction_id keeps a bill from being paid twice.';

-- ============================================================
-- 20270101000700_planning.sql
-- ============================================================
-- House Dengeal — 0007 household planner

create table public.reminders (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households (id) on delete cascade,
  title           text not null check (length(btrim(title)) > 0),
  kind            reminder_kind not null default 'task',
  due_on          date not null,
  due_time        time,
  schedule_id     uuid references public.recurring_schedules (id) on delete set null,
  assigned_to     uuid references public.family_profiles (id) on delete set null,
  item_id         uuid references public.inventory_items (id) on delete set null,
  warranty_id     uuid references public.warranties (id) on delete cascade,
  bill_id         uuid references public.bills (id) on delete cascade,
  document_id     uuid,                          -- documents, wired up in 0008
  completed_at    timestamptz,
  completed_by    uuid references public.users (id) on delete set null,
  remind_days_before smallint not null default 1 check (remind_days_before >= 0),
  notes           text,
  created_by      uuid references public.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on public.reminders (household_id, due_on) where completed_at is null;
create index on public.reminders (assigned_to) where completed_at is null;

-- ============================================================
-- 20270101000800_documents.sql
-- ============================================================
-- House Dengeal — 0008 documents and records
-- Files live in a private Storage bucket. Only the path is stored here, and
-- access is always through a signed URL. See README for the bucket policy.

create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  title         text not null check (length(btrim(title)) > 0),
  category      document_category not null default 'other',
  storage_path  text not null,
  mime_type     text,
  bytes         bigint,
  issued_on     date,
  expires_on    date,
  notes         text,
  uploaded_by   uuid references public.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (household_id, storage_path)
);
create index on public.documents (household_id, category);
create index on public.documents (household_id, expires_on) where expires_on is not null;

-- One document can belong to several things: a receipt is both a transaction
-- record and an item's proof of purchase.
create table public.document_links (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  document_id   uuid not null references public.documents (id) on delete cascade,
  entity_type   text not null check (entity_type in
                  ('inventory_item','transaction','warranty','bill','family_profile','maintenance_record','reminder','household')),
  entity_id     uuid not null,
  created_at    timestamptz not null default now(),
  unique (document_id, entity_type, entity_id)
);
create index on public.document_links (entity_type, entity_id);

alter table public.transactions add constraint transactions_receipt_fk
  foreign key (receipt_document_id) references public.documents (id) on delete set null;
alter table public.warranties   add constraint warranties_document_fk
  foreign key (document_id) references public.documents (id) on delete set null;
alter table public.reminders    add constraint reminders_document_fk
  foreign key (document_id) references public.documents (id) on delete set null;

-- ============================================================
-- 20270101000900_system.sql
-- ============================================================
-- House Dengeal — 0009 system tables

create table public.household_settings (
  household_id        uuid primary key references public.households (id) on delete cascade,
  currency            char(3) not null default 'KES',
  date_format         text not null default 'DD MMM YYYY',
  week_starts_on      smallint not null default 1 check (week_starts_on between 0 and 6),
  budget_rollover     rollover_mode not null default 'none',
  valuation_method    text not null default 'straight_line',
  depreciation_years  smallint not null default 7 check (depreciation_years > 0),
  ai_enabled          boolean not null default true,
  ai_training_consent boolean not null default false,
  notify_email        boolean not null default true,
  notify_push         boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
comment on column public.household_settings.ai_training_consent is
  'Defaults to false. No household data may be used for model training unless this is explicitly set by an owner.';

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  user_id       uuid references public.users (id) on delete cascade,
  title         text not null,
  body          text,
  kind          text not null default 'general',
  entity_type   text,
  entity_id     uuid,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc) where read_at is null;

create table public.audit_logs (
  id            bigserial primary key,
  household_id  uuid references public.households (id) on delete cascade,
  actor_id      uuid references public.users (id) on delete set null,
  action        text not null,                  -- insert, update, delete
  table_name    text not null,
  record_id     uuid,
  changed       jsonb,
  occurred_at   timestamptz not null default now()
);
create index on public.audit_logs (household_id, occurred_at desc);
create index on public.audit_logs (table_name, record_id);
comment on table public.audit_logs is
  'Append-only. No update or delete policy exists, so history cannot be rewritten from the client.';

-- ============================================================
-- 20270101001000_functions_triggers.sql
-- ============================================================
-- House Dengeal — 0010 functions and triggers

-- updated_at --------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t record;
begin
  for t in
    select c.table_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
      't_touch_' || t.table_name, t.table_name);
  end loop;
end $$;

-- A household always keeps an owner ----------------------------------------
create or replace function public.guard_last_owner()
returns trigger language plpgsql as $$
declare remaining int;
begin
  if (tg_op = 'DELETE' and old.role = 'owner')
     or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    select count(*) into remaining
    from public.household_memberships
    where household_id = old.household_id and role = 'owner' and id <> old.id;
    if remaining = 0 then
      raise exception 'A household must keep at least one owner'
        using errcode = 'check_violation';
    end if;
  end if;
  return coalesce(new, old);
end $$;

create trigger t_guard_last_owner
  before update or delete on public.household_memberships
  for each row execute function public.guard_last_owner();

-- No cycles in the category and location trees -----------------------------
create or replace function public.guard_tree_cycle()
returns trigger language plpgsql as $$
declare cur uuid; hops int := 0;
begin
  cur := new.parent_id;
  while cur is not null loop
    if cur = new.id then
      raise exception '% would create a cycle in the tree', tg_table_name
        using errcode = 'check_violation';
    end if;
    hops := hops + 1;
    if hops > 20 then
      raise exception '% nested too deeply', tg_table_name using errcode = 'check_violation';
    end if;
    execute format('select parent_id from public.%I where id = $1', tg_table_name)
      into cur using cur;
  end loop;
  return new;
end $$;

create trigger t_category_cycle before insert or update of parent_id on public.budget_categories
  for each row when (new.parent_id is not null) execute function public.guard_tree_cycle();
create trigger t_inv_category_cycle before insert or update of parent_id on public.inventory_categories
  for each row when (new.parent_id is not null) execute function public.guard_tree_cycle();
create trigger t_location_cycle before insert or update of parent_id on public.locations
  for each row when (new.parent_id is not null) execute function public.guard_tree_cycle();

-- Inventory history --------------------------------------------------------
create or replace function public.log_inventory_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  watched text[] := array['name','category_id','location_id','owner_member_id','condition','status','serial_number','quantity'];
  f text;
  o text;
  n text;
begin
  foreach f in array watched loop
    execute format('select ($1).%I::text, ($2).%I::text', f, f) into o, n using old, new;
    if o is distinct from n then
      insert into public.inventory_history (household_id, item_id, field, old_value, new_value, changed_by)
      values (new.household_id, new.id, f, o, n, auth.uid());
    end if;
  end loop;
  return new;
end $$;

create trigger t_inventory_history after update on public.inventory_items
  for each row execute function public.log_inventory_change();

-- Audit --------------------------------------------------------------------
create or replace function public.log_audit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rec_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  rec_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  base    jsonb := coalesce(rec_new, rec_old);
  hid     uuid  := nullif(base ->> 'household_id', '')::uuid;
  rid     uuid  := coalesce(nullif(base ->> 'id', '')::uuid, hid);
  payload jsonb;
begin
  -- Read the row as jsonb rather than by column, so this one function covers
  -- tables with no surrogate id (household_settings keys on household_id).
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(key, jsonb_build_object('from', rec_old -> key, 'to', value))
      into payload
      from jsonb_each(rec_new)
     where key not in ('updated_at')
       and rec_old -> key is distinct from value;
  else
    payload := base;
  end if;

  if payload is null or payload = '{}'::jsonb then
    return coalesce(new, old);
  end if;

  insert into public.audit_logs (household_id, actor_id, action, table_name, record_id, changed)
  values (hid, auth.uid(), lower(tg_op), tg_table_name, rid, payload);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'transactions','budgets','budget_periods','financial_accounts','bills',
    'savings_goals','savings_contributions','inventory_items','purchase_records',
    'documents','household_memberships','household_settings'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
       for each row execute function public.log_audit()', 't_audit_' || t, t);
  end loop;
end $$;

-- Keep a purchase inside one household -------------------------------------
create or replace function public.guard_purchase_household()
returns trigger language plpgsql as $$
begin
  if new.transaction_id is not null and
     (select household_id from public.transactions where id = new.transaction_id) <> new.household_id then
    raise exception 'Transaction belongs to a different household' using errcode = 'check_violation';
  end if;
  if new.inventory_item_id is not null and
     (select household_id from public.inventory_items where id = new.inventory_item_id) <> new.household_id then
    raise exception 'Inventory item belongs to a different household' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger t_purchase_household before insert or update on public.purchase_records
  for each row execute function public.guard_purchase_household();

-- ============================================================
-- 20270101001100_rls.sql
-- ============================================================
-- House Dengeal — 0011 row level security
-- Nothing is readable across households. Every policy routes through the
-- SECURITY DEFINER helpers in 0002, which is what keeps the membership
-- policy from recursing into itself.

-- Own account row ----------------------------------------------------------
alter table public.users enable row level security;
create policy users_self_read   on public.users for select using (id = auth.uid());
create policy users_self_write  on public.users for update using (id = auth.uid()) with check (id = auth.uid());
create policy users_self_insert on public.users for insert with check (id = auth.uid());

-- Households ---------------------------------------------------------------
alter table public.households enable row level security;
create policy households_read   on public.households for select using (public.is_household_member(id));
create policy households_create on public.households for insert with check (created_by = auth.uid());
create policy households_update on public.households for update
  using (public.has_household_role(id, array['owner']::household_role[]))
  with check (public.has_household_role(id, array['owner']::household_role[]));
create policy households_delete on public.households for delete
  using (public.has_household_role(id, array['owner']::household_role[]));

-- Membership ---------------------------------------------------------------
alter table public.household_memberships enable row level security;
create policy memberships_read on public.household_memberships for select
  using (user_id = auth.uid() or public.is_household_member(household_id));
create policy memberships_admin on public.household_memberships for all
  using (public.can_administer_household(household_id))
  with check (public.can_administer_household(household_id));
-- Accepting your own invitation.
create policy memberships_accept_own on public.household_memberships for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The standard household pattern -------------------------------------------
-- Read: any member, viewers included. Write: everyone but a viewer.
do $$
declare t text;
begin
  foreach t in array array[
    'member_profiles','budget_categories','transactions','recurring_schedules',
    'locations','inventory_categories','inventory_items','item_images','warranties',
    'asset_valuations','maintenance_records','family_profiles','personal_sizes',
    'personal_needs','shopping_lists','shopping_items','purchase_records',
    'reminders','documents','document_links'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select using (public.is_household_member(household_id))',
      t || '_read', t);
    execute format(
      'create policy %I on public.%I for insert with check (public.can_write_household(household_id))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update using (public.can_write_household(household_id))
       with check (public.can_write_household(household_id))', t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete using (public.can_write_household(household_id))',
      t || '_delete', t);
  end loop;
end $$;

-- Money: read by any member, changed by owner or administrator only --------
do $$
declare t text;
begin
  foreach t in array array[
    'financial_accounts','budget_periods','budgets','bills','savings_goals','savings_contributions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select using (public.is_household_member(household_id))',
      t || '_read', t);
    execute format(
      'create policy %I on public.%I for all using (public.can_administer_household(household_id))
       with check (public.can_administer_household(household_id))', t || '_admin', t);
  end loop;
end $$;

-- Append-only histories ----------------------------------------------------
alter table public.inventory_history enable row level security;
create policy inventory_history_read on public.inventory_history for select
  using (public.is_household_member(household_id));
-- No insert policy: rows arrive only through the SECURITY DEFINER trigger.

alter table public.audit_logs enable row level security;
create policy audit_read on public.audit_logs for select
  using (public.can_administer_household(household_id));
-- No insert, update or delete policy. History cannot be rewritten by a client.

-- Notifications and settings ----------------------------------------------
alter table public.notifications enable row level security;
create policy notifications_read on public.notifications for select
  using (user_id = auth.uid() or (user_id is null and public.is_household_member(household_id)));
create policy notifications_mark_read on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.household_settings enable row level security;
create policy settings_read on public.household_settings for select
  using (public.is_household_member(household_id));
create policy settings_write on public.household_settings for all
  using (public.can_administer_household(household_id))
  with check (public.can_administer_household(household_id));

-- Default privileges -------------------------------------------------------
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ============================================================
-- 20270101001200_views.sql
-- ============================================================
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

-- ============================================================
-- storage_policies.sql
-- ============================================================
-- House Dengeal — private document storage.
-- Run this inside Supabase (it needs the storage schema). It is kept out of
-- the migrations folder so the migrations stay runnable on plain Postgres.

insert into storage.buckets (id, name, public)
values ('household-documents','household-documents', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('item-images','item-images', false)
on conflict (id) do nothing;

-- Files are addressed as <household_id>/<anything>, so the first path
-- segment decides who may touch them. Nothing is ever public; the client
-- asks for a signed URL.

create policy "household documents are read by members"
on storage.objects for select to authenticated
using (
  bucket_id in ('household-documents','item-images')
  and public.is_household_member(((storage.foldername(name))[1])::uuid)
);

create policy "household documents are written by members"
on storage.objects for insert to authenticated
with check (
  bucket_id in ('household-documents','item-images')
  and public.can_write_household(((storage.foldername(name))[1])::uuid)
);

create policy "household documents are replaced by members"
on storage.objects for update to authenticated
using (
  bucket_id in ('household-documents','item-images')
  and public.can_write_household(((storage.foldername(name))[1])::uuid)
);

create policy "household documents are removed by administrators"
on storage.objects for delete to authenticated
using (
  bucket_id in ('household-documents','item-images')
  and public.can_administer_household(((storage.foldername(name))[1])::uuid)
);
