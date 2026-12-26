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
