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
