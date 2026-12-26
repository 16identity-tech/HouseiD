-- House Dengeal — schema checks. Run against a seeded database.
\set ON_ERROR_STOP on
\timing off
\pset tuples_only on
\pset format unaligned

create or replace function pg_temp.want(label text, got anyelement, expected anyelement)
returns void language plpgsql as $$
begin
  if got is distinct from expected then
    raise exception '% : got %, expected %', label, got, expected;
  end if;
  raise notice 'ok  %', label;
end $$;

-- 1. Budget actuals come from transactions, never from a stored total -------
select pg_temp.want('groceries allocated', allocated, 35000::numeric)
from public.v_budget_actuals where category_name = 'Groceries';
select pg_temp.want('groceries actual', actual, 14150::numeric)
from public.v_budget_actuals where category_name = 'Groceries';

-- 2. A refund reduces spend rather than counting as income ------------------
select pg_temp.want('supplies actual after refund',
  (select coalesce(sum(case when kind='refund' then -amount else amount end),0)
   from public.transactions
   where category_id = (select id from public.budget_categories where name='Household supplies')),
  -4200::numeric);

-- 3. Transfers are neither income nor expenditure ---------------------------
select pg_temp.want('transfer excluded from spendable',
  (select count(*) from public.v_spendable_transactions where kind='transfer'), 0::bigint);
select pg_temp.want('source account debited',
  (select balance from public.v_account_balances where name='KCB current'),
  (96300 + 145000 + 62000 + 18000 - 45000 - 7310 - 3200 - 15000)::numeric);
select pg_temp.want('destination account credited',
  (select balance from public.v_account_balances where name='Emergency savings'),
  (169000 + 15000)::numeric);

-- 4. The chain: need -> shopping item -> transaction -> inventory -----------
do $$
declare hid uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
        tx  uuid;
        pr  uuid;
begin
  insert into public.transactions (household_id, kind, description, amount, occurred_on, category_id, account_id)
  values (hid,'expense','Text Book Centre - Class 5 set',5150,'2026-12-26',
          (select id from public.budget_categories where name='Children' and household_id=hid),
          (select id from public.financial_accounts where name='M-Pesa'))
  returning id into tx;

  insert into public.purchase_records (household_id, shopping_item_id, need_id, transaction_id, amount, purchased_on, vendor)
  values (hid,'a6a6a6a6-0000-4000-8000-000000000001','a4a4a4a4-0000-4000-8000-000000000001',tx,5150,'2026-12-26','Text Book Centre')
  returning id into pr;

  update public.shopping_items set status='purchased' where id='a6a6a6a6-0000-4000-8000-000000000001';
  update public.personal_needs set status='have_it', resolved_at=now() where id='a4a4a4a4-0000-4000-8000-000000000001';
end $$;

select pg_temp.want('need survives the purchase',
  (select count(*) from public.personal_needs where id='a4a4a4a4-0000-4000-8000-000000000001'), 1::bigint);
select pg_temp.want('need is resolved, not deleted',
  (select resolved_at is not null from public.personal_needs where id='a4a4a4a4-0000-4000-8000-000000000001'), true);
select pg_temp.want('children budget picked up the spend',
  (select actual from public.v_budget_actuals where category_name='Children'), (3200+5150)::numeric);
select pg_temp.want('open needs list shrank',
  (select count(*) from public.v_open_needs), 2::bigint);

-- 5. One trip, one transaction, many items -----------------------------------
-- A supermarket receipt covers a basket, so a transaction may carry several
-- purchase records. The same shopping item twice on one receipt may not.
do $$
declare
  hid uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
  tx  uuid := (select transaction_id from public.purchase_records
               where shopping_item_id='a6a6a6a6-0000-4000-8000-000000000001');
begin
  insert into public.purchase_records (household_id, shopping_item_id, transaction_id, amount)
  values (hid, 'a6a6a6a6-0000-4000-8000-000000000002', tx, 1750);
  raise notice 'ok  a basket can hold several items on one transaction';

  begin
    insert into public.purchase_records (household_id, shopping_item_id, transaction_id, amount)
    values (hid, 'a6a6a6a6-0000-4000-8000-000000000001', tx, 5150);
    raise exception 'FAILED: the same shopping item was recorded twice on one transaction';
  exception when unique_violation then
    raise notice 'ok  the same item twice on one receipt refused';
  end;

  insert into public.purchase_records (household_id, transaction_id, amount) values (hid, tx, 1);
  begin
    insert into public.purchase_records (household_id, transaction_id, amount) values (hid, tx, 1);
    raise exception 'FAILED: two unlinked records shared a transaction';
  exception when unique_violation then
    raise notice 'ok  unlinked duplicates on one transaction refused';
  end;
  delete from public.purchase_records where transaction_id = tx and shopping_item_id is null;
end $$;

-- 6. Groceries are spending, not an asset -----------------------------------
select pg_temp.want('consumable category is marked not durable',
  (select is_durable from public.inventory_categories where name='Groceries'), false);

-- 7. A transfer between children keeps the item history ---------------------
update public.inventory_items
   set owner_member_id = 'bbbbbbbb-0000-4000-8000-000000000004'
 where id = 'a3a3a3a3-0000-4000-8000-000000000003';
select pg_temp.want('ownership change written to history',
  (select count(*) from public.inventory_history
    where item_id='a3a3a3a3-0000-4000-8000-000000000003' and field='owner_member_id'), 1::bigint);
select pg_temp.want('original purchase still on the item',
  (select purchase_price from public.inventory_items where id='a3a3a3a3-0000-4000-8000-000000000003'), 13500::numeric);

-- 8. Valuations are estimates until an appraisal exists ---------------------
select pg_temp.want('fridge value is an estimate',
  (select value_source from public.v_item_value where name='LG 410L fridge'), 'estimate'::text);
select pg_temp.want('household estimated value',
  (select estimated_value from public.v_household_assets), (71000+48500+5200)::numeric);

-- 9. A household keeps an owner ---------------------------------------------
do $$
begin
  begin
    update public.household_memberships set role='member'
     where household_id='aaaaaaaa-0000-4000-8000-000000000001' and role='owner';
    raise exception 'FAILED: the last owner was demoted';
  exception when check_violation then
    raise notice 'ok  last owner protected';
  end;
end $$;

-- 10. Category trees cannot loop --------------------------------------------
do $$
declare a uuid; b uuid;
begin
  insert into public.budget_categories (household_id, name) values ('aaaaaaaa-0000-4000-8000-000000000001','Loop A') returning id into a;
  insert into public.budget_categories (household_id, parent_id, name) values ('aaaaaaaa-0000-4000-8000-000000000001', a, 'Loop B') returning id into b;
  begin
    update public.budget_categories set parent_id = b where id = a;
    raise exception 'FAILED: a cycle was allowed';
  exception when check_violation then
    raise notice 'ok  category cycle refused';
  end;
  delete from public.budget_categories where id in (a,b);
end $$;

-- 11. Changes to money are audited -------------------------------------------
select pg_temp.want('transactions are audited',
  (select count(*) > 0 from public.audit_logs where table_name='transactions'), true);

\echo '=== all schema checks passed ==='
