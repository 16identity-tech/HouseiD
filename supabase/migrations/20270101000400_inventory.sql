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
