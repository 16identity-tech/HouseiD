# House Dengeal — web application

All seven modules. React + Vite + TypeScript + Tailwind, Supabase for auth,
data and private file storage, Recharts for the trend, installable as a PWA.

It builds clean under `tsc` in strict mode. What is here is finished; the
other modules are routed and honest about which phase builds them, rather
than half-built everywhere.

## What Phases 3 to 5 cover

**Home inventory.** A photo-first catalogue with search, four sort orders,
room and category filters and a "No photograph · N" filter so the gap in the
data is visible. Photographs upload to a private bucket and are shown through
signed URLs that are minted on demand and cached for the session. Registering
an item records an opening valuation and, optionally, a warranty. On any item:
replace the photograph, record a new valuation, log maintenance, transfer it,
change its status. The lifecycle list is built from `inventory_history`, which
a database trigger writes — so it is the real record of what happened, not a
story the interface tells.

Only `professional_appraisal` flips an item from the dashed *estimate* tag to
*Professionally appraised*. Selling or disposing of something removes it from
the asset total and keeps it, with its history, in the catalogue.

**Family spaces.** Belongings come from the inventory by owner, so a thing is
recorded once and appears in both places. Needs can be added and routed to a
shopping list in the same step. Marking a need **Outgrown** offers to pass the
matching item to a sibling, which moves ownership and leaves the history
intact. Sizes are kept as history rather than overwritten.

**Shopping.** Quick add parses a trailing number as the price, so "toothpaste
450" is one keystroke away from a list item. Edit covers quantity, priority,
which list, which budget category and whether it is durable. **Shop mode** is
the phone-first part: tick things into the trolley, type what they actually
rang up, watch the running total against what is left in that category, and
record the trip. One trip becomes one transaction with a purchase record per
item, and the linked family needs resolve.

**Planner.** The calendar is generated from the dates — month navigation, dots
for reminders and bills, and a marked day filters the timeline. Completing a
repeating reminder schedules the next one from its frequency and keeps the
completed one.

**Documents.** Upload to the private bucket with a category, an expiry date
and a link to an item. Images preview inline. "Open the file" mints a signed
link valid for a minute rather than pretending the file sits at a stable
address.

## What Phase 2 covers

- Accounts as a card deck — a horizontal scroller with buttons and arrow
  keys. Cash deliberately breaks the pattern: it is not a card.
- The budget, editable. Allocation is a dialog of its own, because planning
  what to spend and recording what was spent are different acts.
- Transactions with search and type filters, and a record dialog that
  handles expense, income, refund and transfer. A transfer asks for both
  accounts and no category; the database refuses it otherwise.
- Bills with a pay flow. The transaction it creates carries the bill's own
  date, so it lands in the month the bill belongs to rather than the month
  you happened to press the button. `bills.paid_transaction_id` is unique,
  so a bill cannot be paid twice.
- Savings goals with contributions, recorded as transfers into a savings
  account so the money leaves available funds without counting as spending.
- A spending breakdown drawn from the budget rows on one tonal scale.

Every write invalidates the same set of reads, so the dashboard, the trend
and the card balances move together.

## What Phase 1 covers

- Email and password authentication, with the account's own profile row.
- Household creation, currency choice, and adding the people who live here.
- Two adults on one household: invite by email, roles, and accepting an
  invitation on first sign-in.
- The application shell — a rail on desktop, a six-slot app bar on phones
  with a More sheet, and a month stepper in the header.
- A dashboard reading live data: funds, allocation, spend, what remains,
  a six-month income-against-expenditure chart, the budget, what is coming
  up, recent transactions, inventory value, family needs, and anything over
  budget.
- Family profiles with each person's accent colour and open needs.
- Settings: household details, the adults, and invitations.
- Every other module routed, showing its real record counts.

## Getting it live

Two things only you can do, both from a phone:

1. **Create the Supabase project** at supabase.com — note the project URL and
   the `anon` key from Settings → API.
2. **Create a Vercel project** from the repo, with the same two values as
   environment variables.

Then, on a machine with the repo:

```bash
supabase link --project-ref <ref>
supabase db push                  # applies supabase/migrations
psql "$SUPABASE_DB_URL" -f supabase/storage_policies.sql
npm install && npm run build
npx vercel --prod
```

The migrations are in the `house-dengeal-database` package. Apply them before
first sign-in; without them every query fails on a missing table.

## First run

Signing up and creating a household lays down the ordinary starting points so
the app is usable immediately: nine budget categories, nine item categories,
four rooms, three shopping lists and a cash account. All editable.

A month has to be opened before anything can be allocated to it — the budget
card offers that, and opening it adds every category at zero. Nothing is
written to the database just because a screen loaded.

## Running it

```bash
cp .env.example .env     # fill in from Supabase: Settings -> API
npm install
npm run dev
```

The database comes from the `house-dengeal-database` package. Apply its
migrations first; without them every query fails on a missing table. With no
`.env` at all the app shows a setup screen rather than a blank page.

```bash
npm run build       # tsc --build, then vite build
npm run typecheck
```

## How it is put together

```
src/
  lib/
    supabase.ts    the client, and a clear error when it is not configured
    queries.ts     every read and write of household data, in one file
    types.ts       row shapes, named exactly as the tables are
    money.ts       the only place numbers become currency
    period.ts      budget periods, honouring the household's start day
  auth/            provider, sign in, sign up
  household/       provider (current household, role, period), onboarding
  components/      ui/ (button, card, pill, bar, field…), AppShell, Trend
  routes/          Dashboard, Family, Settings, and the module pages
```

**Calculations are not in the components.** Spend comes from
`v_budget_actuals`, balances from `v_account_balances`, asset value from
`v_household_assets`. The database derives them once, so the dashboard and
the assistant can never disagree. `queries.ts` is the only file that talks to
Supabase.

**Colour has a grammar.** `--accent` red is interactive — buttons, active
nav, links. `--data` green is information — charts, progress, bars. They are
not interchangeable, and that rule is what keeps a budget screen from looking
like nine emergencies. Both live in `src/index.css` and are mapped into
Tailwind as `brand` and `data`.

**Estimated values carry the `EstimateTag`.** Anywhere an estimate is shown
it is labelled, because the database distinguishes an estimate from an
appraisal and the interface must not flatten that.

## Known gaps

- Invitations only work for people who already have an account. A real invite
  needs `auth.admin.inviteUserByEmail` and a service role key, which belongs
  on a server, not in the browser.
- No realtime yet. Two adults on the same page will not see each other's
  changes until a refetch.
- No offline queue. The PWA shell caches, but writes need a connection.
- `users` rows are created by the client on sign-up. A database trigger on
  `auth.users` would be sturdier and is worth adding before launch.
