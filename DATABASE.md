# House Dengeal — database foundation

Phase 0 deliverable: the Postgres schema, row level security, reporting views
and an entity relationship diagram. 33 tables, 102 foreign keys, PostgreSQL 16
and Supabase.

Every migration here has been run end to end on a clean database, and the
33 checks in `tests/` pass against it.

```
supabase/
  migrations/      0001 … 0012, run in filename order
  seed.sql         the Mwaura household, for local development
  storage_policies.sql   run inside Supabase: private buckets for documents and photos
tests/
  checks.sql       19 schema and calculation checks
  rls_checks.sql   14 household isolation checks
```

## Running it

With the Supabase CLI, from the project root:

```bash
supabase start
supabase db reset          # applies every migration, then seed.sql
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2-)" -f tests/checks.sql
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2-)" -f tests/rls_checks.sql
```

Then run `supabase/storage_policies.sql` once against the project.

On a plain Postgres you need a small stand-in for Supabase first — a schema
`auth`, a table `auth.users`, a function `auth.uid()`, and the roles `anon`
and `authenticated`. The migrations touch nothing else that Supabase provides.

## The decisions worth knowing

**Money.** `numeric(14,2)` with an explicit `currency char(3)` on every row
that holds an amount. Exact, and the household can change base currency later
without rewriting history.

**Transfers are one row.** A transfer carries `account_id` and
`to_account_id`, has no budget category, and a check constraint refuses it
without both sides. `v_spendable_transactions` drops them, so a transfer can
never be counted as income or as expenditure — the one rule the spec is most
explicit about.

**purchase_records is the chain.** It points at the shopping item, the need,
the transaction and the inventory item. A grocery purchase has a transaction
and no inventory item; a gift has an inventory item and no transaction; a
part delivery is several rows against one shopping item; and a supermarket
trip is the reverse — one transaction across many rows, because a till
receipt covers a basket.

What must never happen is the same item being counted twice on one receipt,
so the constraint is `unique nulls not distinct (shopping_item_id,
transaction_id)` plus `unique (inventory_item_id)`. `NULLS NOT DISTINCT`
matters: without it, two unlinked records could share a transaction and the
money would be double counted. Together with `bills.paid_transaction_id`,
that is what makes "purchasing should not automatically create duplicate
financial records" structurally true rather than something the application
has to remember.

**Needs are resolved, not deleted.** `personal_needs.resolved_at` is set when
the item is bought. The record of what the household needed outlives the
purchase.

**Estimates are not valuations.** `asset_valuations.source` is an enum, and
only `professional_appraisal` is a real valuation. `v_item_value` returns the
source alongside the number so the interface can never present an estimate as
an appraisal.

**Spend is never stored.** `budgets` holds the allocation only.
`v_budget_actuals` derives what was spent from transactions. There is no
counter to drift out of step, and the assistant reads the same view the
dashboard does.

**Sizes are history.** `personal_sizes` keeps a row per measurement rather
than overwriting, which is what makes "outgrown" predictable.

**Audit and item history are append-only.** Both are written by
`SECURITY DEFINER` triggers. Neither has an insert, update or delete policy,
so nothing can rewrite history from the client.

**ai_training_consent defaults to false** on `household_settings`.

## Security

Row level security is on for every table. Policies route through four
`SECURITY DEFINER` helpers in migration 0002:

| helper | answers |
|---|---|
| `is_household_member(hid)` | may this user read the household |
| `can_write_household(hid)` | everyone except a viewer |
| `can_administer_household(hid)` | owner or administrator |
| `has_household_role(hid, roles[])` | the general case |

They are `SECURITY DEFINER` for a reason: a policy on
`household_memberships` that reads `household_memberships` recurses and every
query in the database fails. This is the single most common way an RLS setup
on Supabase breaks.

| | owner | administrator | member | viewer |
|---|---|---|---|---|
| read everything in the household | ✓ | ✓ | ✓ | ✓ |
| add and edit records | ✓ | ✓ | ✓ | |
| change budgets, accounts, bills, goals | ✓ | ✓ | | |
| invite and remove people | ✓ | ✓ | | |
| read the audit trail | ✓ | ✓ | | |
| delete the household | ✓ | | | |

Two things the tests caught that are worth not undoing:

- **Views carry `security_invoker = true`.** Without it a view runs with its
  owner's rights and silently bypasses row level security underneath, so any
  signed-in user could read every household through `v_budget_actuals`.
- **A household always keeps an owner.** A trigger refuses the update or
  delete that would remove the last one.

## Open questions

1. **`member_profiles` and `family_profiles` overlap.** The spec lists both.
   Here, `family_profiles` is a person in the household — adult or child, with
   belongings, sizes and needs — and `member_profiles` holds per-household
   display settings for an adult who signs in. If that distinction is not
   earning its keep, `member_profiles` should be folded into
   `family_profiles` before any data exists.
2. **Budget rollover** is stored as a mode on the period but nothing computes
   `rolled_in` yet. The rule needs writing down: surplus only, or deficits
   too.
3. **Recurring transactions.** `recurring_schedules` exists and bills point at
   it, but nothing generates the next instance. That wants a scheduled
   function, and a decision on whether an instance appears as pending before
   its date or only on the day.
4. **No vehicles and no pets** anywhere in the spec. Both are normal household
   assets with their own maintenance and renewals, and both would fit the
   existing inventory tables with a category and a few extra fields.
5. **Multi-currency** is stored but not converted. If a household ever holds
   two currencies, totals need a rate table and a decision about the rate on
   the day against the rate now.
