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
