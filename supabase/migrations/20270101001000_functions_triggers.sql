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
