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
