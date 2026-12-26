-- House Dengeal — isolation checks. Run after checks.sql on a seeded database.
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned

-- A second household and an unrelated user.
insert into auth.users (id, email) values ('33333333-3333-4333-8333-333333333333','otto@example.com') on conflict do nothing;
insert into public.users (id, email, full_name) values ('33333333-3333-4333-8333-333333333333','otto@example.com','Otto Outsider');
insert into public.households (id, name, created_by) values ('aaaaaaaa-0000-4000-8000-000000000002','Outsider household','33333333-3333-4333-8333-333333333333');
insert into public.household_memberships (household_id, user_id, role, accepted_at)
  values ('aaaaaaaa-0000-4000-8000-000000000002','33333333-3333-4333-8333-333333333333','owner',now());
insert into public.transactions (household_id, kind, description, amount, occurred_on)
  values ('aaaaaaaa-0000-4000-8000-000000000002','expense','Not your business',999,'2026-12-20');

-- A viewer in the Mwaura household.
insert into auth.users (id, email) values ('44444444-4444-4444-8444-444444444444','vera@example.com') on conflict do nothing;
insert into public.users (id, email, full_name) values ('44444444-4444-4444-8444-444444444444','vera@example.com','Vera Viewer');
insert into public.household_memberships (household_id, user_id, role, accepted_at)
  values ('aaaaaaaa-0000-4000-8000-000000000001','44444444-4444-4444-8444-444444444444','viewer',now());

create or replace function pg_temp.want(label text, got anyelement, expected anyelement)
returns void language plpgsql as $$
begin
  if got is distinct from expected then raise exception '% : got %, expected %', label, got, expected; end if;
  raise notice 'ok  %', label;
end $$;

-- As the outsider ----------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '33333333-3333-4333-8333-333333333333';
select pg_temp.want('outsider sees only their own transactions',
  (select count(*) from public.transactions where household_id='aaaaaaaa-0000-4000-8000-000000000001'), 0::bigint);
select pg_temp.want('outsider sees no Mwaura inventory',
  (select count(*) from public.inventory_items), 0::bigint);
select pg_temp.want('outsider sees no Mwaura children',
  (select count(*) from public.family_profiles where household_id='aaaaaaaa-0000-4000-8000-000000000001'), 0::bigint);
select pg_temp.want('views do not leak across households',
  (select count(*) from public.v_budget_actuals where household_id='aaaaaaaa-0000-4000-8000-000000000001'), 0::bigint);
select pg_temp.want('asset view does not leak',
  (select count(*) from public.v_household_assets where household_id='aaaaaaaa-0000-4000-8000-000000000001'), 0::bigint);
select pg_temp.want('open needs view does not leak',
  (select count(*) from public.v_open_needs), 0::bigint);
do $$
begin
  begin
    insert into public.transactions (household_id, kind, description, amount)
    values ('aaaaaaaa-0000-4000-8000-000000000001','expense','Injected',1);
    raise exception 'FAILED: an outsider wrote into another household';
  exception when insufficient_privilege then raise notice 'ok  outsider cannot write into another household';
  end;
end $$;
rollback;

-- As the owner --------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select pg_temp.want('owner sees their own household only',
  (select count(distinct household_id) from public.transactions), 1::bigint);
select pg_temp.want('owner can read the audit trail',
  (select count(*) > 0 from public.audit_logs), true);
rollback;

-- As the viewer -------------------------------------------------------------
begin;
set local role authenticated;
set local request.jwt.claim.sub = '44444444-4444-4444-8444-444444444444';
select pg_temp.want('viewer can read the household',
  (select count(*) > 0 from public.inventory_items), true);
do $$
begin
  begin
    insert into public.shopping_items (household_id, list_id, title)
    values ('aaaaaaaa-0000-4000-8000-000000000001','a5a5a5a5-0000-4000-8000-000000000001','Viewer was here');
    raise exception 'FAILED: a viewer created a record';
  exception when insufficient_privilege then raise notice 'ok  viewer cannot write';
  end;
end $$;
do $$
begin
  begin
    perform 1 from public.audit_logs limit 1;
    if found then raise exception 'FAILED: a viewer read the audit trail'; end if;
    raise notice 'ok  viewer cannot read the audit trail';
  end;
end $$;
rollback;

-- Members may record spending, but only admins may change the budget --------
insert into auth.users (id, email) values ('55555555-5555-4555-8555-555555555555','mo@example.com') on conflict do nothing;
insert into public.users (id, email, full_name) values ('55555555-5555-4555-8555-555555555555','mo@example.com','Mo Member');
insert into public.household_memberships (household_id, user_id, role, accepted_at)
  values ('aaaaaaaa-0000-4000-8000-000000000001','55555555-5555-4555-8555-555555555555','member',now());
begin;
set local role authenticated;
set local request.jwt.claim.sub = '55555555-5555-4555-8555-555555555555';
insert into public.transactions (household_id, kind, description, amount, occurred_on)
  values ('aaaaaaaa-0000-4000-8000-000000000001','expense','Member bought milk',120,'2026-12-26');
select pg_temp.want('member can record spending', 1, 1);
do $$
begin
  begin
    update public.budgets set planned_amount = 1 where household_id='aaaaaaaa-0000-4000-8000-000000000001';
    if found then raise exception 'FAILED: a member changed the budget'; end if;
    raise notice 'ok  member cannot change the budget';
  end;
end $$;
rollback;

\echo '=== all isolation checks passed ==='
