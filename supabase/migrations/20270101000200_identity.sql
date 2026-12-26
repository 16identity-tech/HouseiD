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
