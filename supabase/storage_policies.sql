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
