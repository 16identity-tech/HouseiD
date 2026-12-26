-- House Dengeal — development seed: the Mwaura household.
-- Fictional people and figures, for local development only.
begin;

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111','brian@example.com'),
  ('22222222-2222-4222-8222-222222222222','lillian@example.com')
on conflict do nothing;

insert into public.users (id, email, full_name) values
  ('11111111-1111-4111-8111-111111111111','brian@example.com','Brian Mwaura'),
  ('22222222-2222-4222-8222-222222222222','lillian@example.com','Lillian Mwaura');

insert into public.households (id, name, created_by) values
  ('aaaaaaaa-0000-4000-8000-000000000001','Mwaura household','11111111-1111-4111-8111-111111111111');

insert into public.household_memberships (household_id, user_id, role, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','owner',now()),
  ('aaaaaaaa-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','administrator',now());

insert into public.household_settings (household_id) values ('aaaaaaaa-0000-4000-8000-000000000001');

-- People ------------------------------------------------------------------
insert into public.family_profiles (id, household_id, user_id, name, relationship, is_adult, accent_colour) values
  ('bbbbbbbb-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Brian','Father',true,'#FF4B3A'),
  ('bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222','Lillian','Mother',true,'#C7F36B'),
  ('bbbbbbbb-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001',null,'Janine','Daughter',false,'#9DB6EC'),
  ('bbbbbbbb-0000-4000-8000-000000000004','aaaaaaaa-0000-4000-8000-000000000001',null,'Nia','Daughter',false,'#7FD1B9');

insert into public.personal_sizes (household_id, member_id, kind, value, measured_on) values
  ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000003','clothing','9-10 yrs','2026-11-01'),
  ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000003','shoes','33','2026-11-01'),
  ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000004','clothing','5-6 yrs','2026-11-01'),
  ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000004','shoes','27','2026-11-01')
  on conflict do nothing;

-- Money -------------------------------------------------------------------
insert into public.financial_accounts (id, household_id, name, kind, institution, last4, opening_balance, is_savings) values
  ('cccccccc-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','KCB current','bank','KCB','4417',  96300, false),
  ('cccccccc-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','M-Pesa','mobile_money','Safaricom','0142', 36900, false),
  ('cccccccc-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Household cash','cash',null,null,          17200, false),
  ('cccccccc-0000-4000-8000-000000000004','aaaaaaaa-0000-4000-8000-000000000001','Emergency savings','savings','KCB','9930',169000, true);

insert into public.budget_categories (id, household_id, name) values
  ('dddddddd-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Rent'),
  ('dddddddd-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Groceries'),
  ('dddddddd-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','School fees'),
  ('dddddddd-0000-4000-8000-000000000004','aaaaaaaa-0000-4000-8000-000000000001','Transport'),
  ('dddddddd-0000-4000-8000-000000000005','aaaaaaaa-0000-4000-8000-000000000001','Children'),
  ('dddddddd-0000-4000-8000-000000000006','aaaaaaaa-0000-4000-8000-000000000001','Utilities'),
  ('dddddddd-0000-4000-8000-000000000007','aaaaaaaa-0000-4000-8000-000000000001','Household supplies'),
  ('dddddddd-0000-4000-8000-000000000008','aaaaaaaa-0000-4000-8000-000000000001','Health'),
  ('dddddddd-0000-4000-8000-000000000009','aaaaaaaa-0000-4000-8000-000000000001','Household capital');

insert into public.budget_periods (id, household_id, starts_on, ends_on, label) values
  ('eeeeeeee-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','2026-12-01','2026-12-31','December 2026');

insert into public.budgets (household_id, period_id, category_id, planned_amount)
select 'aaaaaaaa-0000-4000-8000-000000000001','eeeeeeee-0000-4000-8000-000000000001', c.id, v.amount
from (values ('Rent',45000),('Groceries',35000),('School fees',28000),('Transport',12000),
             ('Children',10000),('Utilities',9000),('Household supplies',7000),('Health',4000)) as v(name, amount)
join public.budget_categories c on c.name = v.name
 and c.household_id = 'aaaaaaaa-0000-4000-8000-000000000001';

insert into public.transactions (household_id, kind, description, amount, occurred_on, category_id, account_id, payment_method, created_by) values
  ('aaaaaaaa-0000-4000-8000-000000000001','income','Brian - salary',145000,'2026-12-01',null,'cccccccc-0000-4000-8000-000000000001','Bank','11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-0000-4000-8000-000000000001','income','Lillian - consulting',62000,'2026-12-03',null,'cccccccc-0000-4000-8000-000000000001','Bank','22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-0000-4000-8000-000000000001','income','Rental income - Kahawa unit',18000,'2026-12-05',null,'cccccccc-0000-4000-8000-000000000001','Bank','11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-0000-4000-8000-000000000001','expense','Rent - Kileleshwa',45000,'2026-12-02','dddddddd-0000-4000-8000-000000000001','cccccccc-0000-4000-8000-000000000001','Bank','11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-0000-4000-8000-000000000001','expense','Quickmart - weekly shop',7310,'2026-12-18','dddddddd-0000-4000-8000-000000000002','cccccccc-0000-4000-8000-000000000001','Card','22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-0000-4000-8000-000000000001','expense','Naivas - festive shop',6840,'2026-12-24','dddddddd-0000-4000-8000-000000000002','cccccccc-0000-4000-8000-000000000002','M-Pesa','22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-0000-4000-8000-000000000001','expense','KPLC tokens',2000,'2026-12-23','dddddddd-0000-4000-8000-000000000006','cccccccc-0000-4000-8000-000000000002','M-Pesa','11111111-1111-4111-8111-111111111111'),
  ('aaaaaaaa-0000-4000-8000-000000000001','refund','Jumia - blender returned',4200,'2026-12-12','dddddddd-0000-4000-8000-000000000007','cccccccc-0000-4000-8000-000000000002','M-Pesa','22222222-2222-4222-8222-222222222222'),
  ('aaaaaaaa-0000-4000-8000-000000000001','expense','Bata - Janine school shoes',3200,'2026-12-22','dddddddd-0000-4000-8000-000000000005','cccccccc-0000-4000-8000-000000000001','Card','22222222-2222-4222-8222-222222222222');

-- A transfer carries both sides in one row and no budget category, so it is
-- counted as neither income nor expenditure.
insert into public.transactions (household_id, kind, description, amount, occurred_on, account_id, to_account_id, payment_method, created_by) values
  ('aaaaaaaa-0000-4000-8000-000000000001','transfer','To emergency fund',15000,'2026-12-20',
   'cccccccc-0000-4000-8000-000000000001','cccccccc-0000-4000-8000-000000000004','Bank','11111111-1111-4111-8111-111111111111');

insert into public.savings_goals (id, household_id, name, target_amount, target_date) values
  ('ffffffff-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Emergency fund',300000,'2027-12-31'),
  ('ffffffff-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Replacement fridge',85000,'2027-03-31');
insert into public.savings_contributions (household_id, goal_id, amount, contributed_on) values
  ('aaaaaaaa-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000001',15000,'2026-12-20'),
  ('aaaaaaaa-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000002',32000,'2026-11-28');

insert into public.bills (household_id, name, amount, category_id, due_on, status) values
  ('aaaaaaaa-0000-4000-8000-000000000001','Rent - Kileleshwa',45000,'dddddddd-0000-4000-8000-000000000001','2027-01-01','scheduled'),
  ('aaaaaaaa-0000-4000-8000-000000000001','Zuku fibre',4499,'dddddddd-0000-4000-8000-000000000006','2027-01-03','scheduled');

-- Home --------------------------------------------------------------------
insert into public.locations (id, household_id, name) values
  ('a1a1a1a1-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Kitchen'),
  ('a1a1a1a1-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Living room'),
  ('a1a1a1a1-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Store');

insert into public.inventory_categories (id, household_id, name, is_durable) values
  ('a2a2a2a2-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Appliances',true),
  ('a2a2a2a2-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Electronics',true),
  ('a2a2a2a2-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Groceries',false);

insert into public.inventory_items (id, household_id, name, category_id, location_id, acquired_on, purchase_price, condition, serial_number, created_by) values
  ('a3a3a3a3-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','LG 410L fridge','a2a2a2a2-0000-4000-8000-000000000001','a1a1a1a1-0000-4000-8000-000000000001','2025-02-14',92000,'good','LG-410-77213','11111111-1111-4111-8111-111111111111'),
  ('a3a3a3a3-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Samsung 55 inch TV','a2a2a2a2-0000-4000-8000-000000000002','a1a1a1a1-0000-4000-8000-000000000002','2023-11-12',78000,'good','SN-55CU-0094','11111111-1111-4111-8111-111111111111');

insert into public.inventory_items (id, household_id, name, category_id, location_id, owner_member_id, acquired_on, purchase_price, condition, created_by) values
  ('a3a3a3a3-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Mountain bike 16 inch','a2a2a2a2-0000-4000-8000-000000000002','a1a1a1a1-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000003','2022-12-18',13500,'fair','11111111-1111-4111-8111-111111111111');

insert into public.asset_valuations (household_id, item_id, amount, valued_on, source) values
  ('aaaaaaaa-0000-4000-8000-000000000001','a3a3a3a3-0000-4000-8000-000000000001',71000,'2026-12-01','estimate'),
  ('aaaaaaaa-0000-4000-8000-000000000001','a3a3a3a3-0000-4000-8000-000000000002',48500,'2026-12-01','estimate'),
  ('aaaaaaaa-0000-4000-8000-000000000001','a3a3a3a3-0000-4000-8000-000000000003', 5200,'2026-12-01','estimate');

insert into public.warranties (household_id, item_id, provider, expires_on) values
  ('aaaaaaaa-0000-4000-8000-000000000001','a3a3a3a3-0000-4000-8000-000000000001','LG Kenya','2027-02-14');

-- Needs and shopping -------------------------------------------------------
insert into public.personal_needs (id, household_id, member_id, title, status, priority, estimated_cost, needed_by) values
  ('a4a4a4a4-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000003','Class 5 textbooks','needs_replacement','high',4800,'2027-01-05'),
  ('a4a4a4a4-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000003','School sweater','outgrown','high',2200,'2027-01-05'),
  ('a4a4a4a4-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000004','Uniform shorts x2','needs_replacement','high',3000,'2027-01-05');

insert into public.shopping_lists (id, household_id, name) values
  ('a5a5a5a5-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','Groceries'),
  ('a5a5a5a5-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','Children''s needs'),
  ('a5a5a5a5-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','Furniture and appliances');

insert into public.shopping_items (id, household_id, list_id, title, estimated_price, priority, category_id, for_member_id, need_id) values
  ('a6a6a6a6-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','a5a5a5a5-0000-4000-8000-000000000002','Class 5 textbooks - Janine',4800,'high','dddddddd-0000-4000-8000-000000000005','bbbbbbbb-0000-4000-8000-000000000003','a4a4a4a4-0000-4000-8000-000000000001'),
  ('a6a6a6a6-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000001','a5a5a5a5-0000-4000-8000-000000000001','Unga ya ugali 12kg',1750,'high','dddddddd-0000-4000-8000-000000000002',null,null);
insert into public.shopping_items (id, household_id, list_id, title, estimated_price, priority, category_id, status, savings_goal_id) values
  ('a6a6a6a6-0000-4000-8000-000000000003','aaaaaaaa-0000-4000-8000-000000000001','a5a5a5a5-0000-4000-8000-000000000003','Replacement fridge 450L',85000,'medium','dddddddd-0000-4000-8000-000000000009','saving','ffffffff-0000-4000-8000-000000000002');

insert into public.reminders (household_id, title, kind, due_on, assigned_to, item_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001','Washing machine service','maintenance','2027-01-10','bbbbbbbb-0000-4000-8000-000000000001',null),
  ('aaaaaaaa-0000-4000-8000-000000000001','Term 1 opens','school','2027-01-05','bbbbbbbb-0000-4000-8000-000000000002',null);

commit;
