-- House Dengeal — 0011 row level security
-- Nothing is readable across households. Every policy routes through the
-- SECURITY DEFINER helpers in 0002, which is what keeps the membership
-- policy from recursing into itself.

-- Own account row ----------------------------------------------------------
alter table public.users enable row level security;
create policy users_self_read   on public.users for select using (id = auth.uid());
create policy users_self_write  on public.users for update using (id = auth.uid()) with check (id = auth.uid());
create policy users_self_insert on public.users for insert with check (id = auth.uid());

-- Households ---------------------------------------------------------------
alter table public.households enable row level security;
create policy households_read   on public.households for select using (public.is_household_member(id));
create policy households_create on public.households for insert with check (created_by = auth.uid());
create policy households_update on public.households for update
  using (public.has_household_role(id, array['owner']::household_role[]))
  with check (public.has_household_role(id, array['owner']::household_role[]));
create policy households_delete on public.households for delete
  using (public.has_household_role(id, array['owner']::household_role[]));

-- Membership ---------------------------------------------------------------
alter table public.household_memberships enable row level security;
create policy memberships_read on public.household_memberships for select
  using (user_id = auth.uid() or public.is_household_member(household_id));
create policy memberships_admin on public.household_memberships for all
  using (public.can_administer_household(household_id))
  with check (public.can_administer_household(household_id));
-- Accepting your own invitation.
create policy memberships_accept_own on public.household_memberships for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The standard household pattern -------------------------------------------
-- Read: any member, viewers included. Write: everyone but a viewer.
do $$
declare t text;
begin
  foreach t in array array[
    'member_profiles','budget_categories','transactions','recurring_schedules',
    'locations','inventory_categories','inventory_items','item_images','warranties',
    'asset_valuations','maintenance_records','family_profiles','personal_sizes',
    'personal_needs','shopping_lists','shopping_items','purchase_records',
    'reminders','documents','document_links'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select using (public.is_household_member(household_id))',
      t || '_read', t);
    execute format(
      'create policy %I on public.%I for insert with check (public.can_write_household(household_id))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update using (public.can_write_household(household_id))
       with check (public.can_write_household(household_id))', t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete using (public.can_write_household(household_id))',
      t || '_delete', t);
  end loop;
end $$;

-- Money: read by any member, changed by owner or administrator only --------
do $$
declare t text;
begin
  foreach t in array array[
    'financial_accounts','budget_periods','budgets','bills','savings_goals','savings_contributions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select using (public.is_household_member(household_id))',
      t || '_read', t);
    execute format(
      'create policy %I on public.%I for all using (public.can_administer_household(household_id))
       with check (public.can_administer_household(household_id))', t || '_admin', t);
  end loop;
end $$;

-- Append-only histories ----------------------------------------------------
alter table public.inventory_history enable row level security;
create policy inventory_history_read on public.inventory_history for select
  using (public.is_household_member(household_id));
-- No insert policy: rows arrive only through the SECURITY DEFINER trigger.

alter table public.audit_logs enable row level security;
create policy audit_read on public.audit_logs for select
  using (public.can_administer_household(household_id));
-- No insert, update or delete policy. History cannot be rewritten by a client.

-- Notifications and settings ----------------------------------------------
alter table public.notifications enable row level security;
create policy notifications_read on public.notifications for select
  using (user_id = auth.uid() or (user_id is null and public.is_household_member(household_id)));
create policy notifications_mark_read on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.household_settings enable row level security;
create policy settings_read on public.household_settings for select
  using (public.is_household_member(household_id));
create policy settings_write on public.household_settings for all
  using (public.can_administer_household(household_id))
  with check (public.can_administer_household(household_id));

-- Default privileges -------------------------------------------------------
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
