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
