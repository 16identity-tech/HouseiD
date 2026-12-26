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
