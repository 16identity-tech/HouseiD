import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  addContribution, createAccount, createBill, createGoal, createTransaction, goalBalance,
  openBudgetPeriod, payBill, saveBudgets,
  categoryTree, leafCategories, type Bill, type Category, type Goal,
} from '@/lib/queries'
import type { Period } from '@/lib/period'
import type { AccountBalance, BudgetActual } from '@/lib/types'
import { money } from '@/lib/money'
import { Button, Dialog, Field, Select } from '@/components/ui'

/** Everything the money module writes invalidates the same set of reads. */
function useMoneyMutation<T>(fn: (input: T) => Promise<unknown>, onDone: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['tx'] }),
        qc.invalidateQueries({ queryKey: ['budget'] }),
        qc.invalidateQueries({ queryKey: ['accounts'] }),
        qc.invalidateQueries({ queryKey: ['flow'] }),
        qc.invalidateQueries({ queryKey: ['trend'] }),
        qc.invalidateQueries({ queryKey: ['bills'] }),
        qc.invalidateQueries({ queryKey: ['goals'] }),
      ])
      onDone()
    },
  })
}

const Err = ({ e }: { e: unknown }) =>
  e ? <p className="text-sm text-danger mb-3">{e instanceof Error ? e.message : 'That did not save.'}</p> : null


/** The planner's groups as headings, with only the lines beneath them pickable. */
function CategoryOptions({ categories }: { categories: Category[] }) {
  return (
    <>
      {categoryTree(categories).map((t, i) =>
        t.group
          ? <optgroup key={t.group.id} label={t.group.name}>
              {t.items.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          : <React.Fragment key={`loose-${i}`}>
              {t.items.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </React.Fragment>)}
    </>
  )
}

export function TransactionDialog({
  householdId, accounts, categories, onClose, preset,
}: {
  householdId: string; accounts: AccountBalance[]; categories: Category[]; onClose: () => void
  /** Opened from a budget line: that category is chosen, with where it stands. */
  preset?: { categoryId: string; name: string; standing: string }
}) {
  const [kind, setKind] = React.useState<'expense' | 'income' | 'transfer' | 'refund'>('expense')
  const [description, setDescription] = React.useState('')
  const [amount, setAmount] = React.useState('')
  const [categoryId, setCategoryId] = React.useState(preset?.categoryId ?? leafCategories(categories)[0]?.id ?? '')
  const [accountId, setAccountId] = React.useState(accounts[0]?.account_id ?? '')
  const [toAccountId, setToAccountId] = React.useState(accounts[1]?.account_id ?? '')
  const [occurredOn, setOccurredOn] = React.useState(new Date().toISOString().slice(0, 10))
  const [paymentMethod, setPaymentMethod] = React.useState('M-Pesa')

  const save = useMoneyMutation(createTransaction, onClose)
  const transfer = kind === 'transfer'

  const note = transfer
    ? 'A transfer moves money between your own accounts. It counts as neither income nor expenditure, and touches no budget category.'
    : kind === 'refund'
    ? 'A refund reduces what that category has spent rather than counting as income.'
    : null

  return (
    <Dialog title={preset ? `Pay towards ${preset.name}` : 'Record a transaction'} onClose={onClose}>
      {preset && (
        <p className="text-xs text-muted -mt-1 mb-3.5">{preset.standing}</p>
      )}
      <Select label="Type" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
        <option value="expense">Expense</option>
        <option value="income">Income</option>
        <option value="transfer">Transfer between accounts</option>
        <option value="refund">Refund</option>
      </Select>
      <Field label="Description" value={description} onChange={e => setDescription(e.target.value)}
             placeholder="Naivas — weekly shop" />
      <Field label="Amount" type="number" inputMode="decimal" value={amount}
             onChange={e => setAmount(e.target.value)} />
      {!transfer && (
        <Select label="Category" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
          <CategoryOptions categories={categories} />
        </Select>
      )}
      <Select label={transfer ? 'From account' : 'Account'} value={accountId} onChange={e => setAccountId(e.target.value)}>
        {accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
      </Select>
      {transfer && (
        <Select label="To account" value={toAccountId} onChange={e => setToAccountId(e.target.value)}>
          {accounts.filter(a => a.account_id !== accountId)
            .map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
        </Select>
      )}
      <Field label="Date" type="date" value={occurredOn} onChange={e => setOccurredOn(e.target.value)} />
      {!transfer && (
        <Select label="Paid with" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
          {['M-Pesa', 'Card', 'Bank', 'Cash'].map(m => <option key={m}>{m}</option>)}
        </Select>
      )}
      {note && <p className="text-xs text-muted -mt-1 mb-3.5">{note}</p>}
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending || !Number(amount)}
        onClick={() => save.mutate({
          householdId, kind, description: description.trim() || kind,
          amount: Math.abs(Number(amount)), occurredOn,
          categoryId: transfer ? null : categoryId,
          accountId, toAccountId: transfer ? toAccountId : null, paymentMethod,
        })}>
        {save.isPending ? 'Recording…' : 'Record it'}
      </Button>
    </Dialog>
  )
}

export function BudgetDialog({
  rows, currency, onClose,
}: { rows: BudgetActual[]; currency: string; onClose: () => void }) {
  const [draft, setDraft] = React.useState<Record<string, string>>(
    () => Object.fromEntries(rows.map(r => [r.budget_id, String(r.allocated)])))
  const save = useMoneyMutation(saveBudgets, onClose)
  const total = Object.values(draft).reduce((t, v) => t + (Number(v) || 0), 0)

  return (
    <Dialog title="Edit the allocations" onClose={onClose}>
      <p className="text-xs text-muted mb-4">
        Allocation is what you plan to spend. It never moves on its own when money is spent.
      </p>
      <div className="space-y-2 mb-4">
        {rows.map(r => (
          <div key={r.budget_id} className="flex items-center gap-2.5">
            <span className="flex-1 text-sm truncate">{r.category_name}</span>
            <span className="text-[11px] text-muted whitespace-nowrap num">spent {money(Number(r.actual), currency)}</span>
            <input type="number" inputMode="numeric" value={draft[r.budget_id] ?? ''}
              onChange={e => setDraft(d => ({ ...d, [r.budget_id]: e.target.value }))}
              className="w-[108px] bg-card border border-line rounded-lg px-2.5 py-1.5 text-sm text-right num" />
          </div>
        ))}
      </div>
      <div className="flex justify-between items-center py-3 border-t border-line mb-4">
        <span className="text-sm text-muted">Total allocated</span>
        <b className="num text-[17px]">{money(total, currency)}</b>
      </div>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending}
        onClick={() => save.mutate(Object.entries(draft).map(([id, v]) => ({ id, planned_amount: Number(v) || 0 })))}>
        {save.isPending ? 'Saving…' : 'Save allocations'}
      </Button>
    </Dialog>
  )
}

export function PayBillDialog({
  bill, householdId, accounts, onClose,
}: { bill: Bill; householdId: string; accounts: AccountBalance[]; onClose: () => void }) {
  const [accountId, setAccountId] = React.useState(bill.account_id ?? accounts[0]?.account_id ?? '')
  const [paymentMethod, setPaymentMethod] = React.useState('M-Pesa')
  const pay = useMoneyMutation(payBill, onClose)

  return (
    <Dialog title={`Pay ${bill.name}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 mb-4">
        <Cell k="Amount" v={money(Number(bill.amount), bill.currency)} />
        <Cell k="Due" v={bill.due_on} />
      </div>
      <Select label="Paid from" value={accountId} onChange={e => setAccountId(e.target.value)}>
        {accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
      </Select>
      <Select label="Paid with" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
        {['M-Pesa', 'Card', 'Bank', 'Cash'].map(m => <option key={m}>{m}</option>)}
      </Select>
      <p className="text-xs text-muted -mt-1 mb-3.5">
        One transaction is created and linked to this bill, dated {bill.due_on}, so it counts against
        that month. The link is unique in the database, so the same bill cannot be paid twice.
      </p>
      <Err e={pay.error} />
      <Button size="lg" disabled={pay.isPending || !accountId}
        onClick={() => pay.mutate({ bill, householdId, accountId, paymentMethod })}>
        {pay.isPending ? 'Recording…' : `Mark paid and record ${money(Number(bill.amount), bill.currency)}`}
      </Button>
    </Dialog>
  )
}

export function ContributionDialog({
  goals, householdId, accounts, onClose,
}: { goals: Goal[]; householdId: string; accounts: AccountBalance[]; onClose: () => void }) {
  const savings = accounts.filter(a => a.is_savings)
  const spending = accounts.filter(a => !a.is_savings)
  const [goalId, setGoalId] = React.useState(goals[0]?.id ?? '')
  const [amount, setAmount] = React.useState('5000')
  const [fromAccountId, setFromAccountId] = React.useState(spending[0]?.account_id ?? '')
  const [toAccountId, setToAccountId] = React.useState(savings[0]?.account_id ?? '')
  const add = useMoneyMutation(addContribution, onClose)
  const goal = goals.find(g => g.id === goalId)

  if (!savings.length) {
    return (
      <Dialog title="Add to a savings goal" onClose={onClose}>
        <p className="text-sm text-muted">
          Contributions move money into a savings account, and this household has none yet.
          Add one marked as savings first.
        </p>
      </Dialog>
    )
  }

  return (
    <Dialog title="Add to a savings goal" onClose={onClose}>
      <Select label="Goal" value={goalId} onChange={e => setGoalId(e.target.value)}>
        {goals.map(g => (
          <option key={g.id} value={g.id}>
            {g.name} — {money(goalBalance(g), g.currency)} of {money(Number(g.target_amount), g.currency)}
          </option>
        ))}
      </Select>
      <Field label="Amount" type="number" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} />
      <Select label="From" value={fromAccountId} onChange={e => setFromAccountId(e.target.value)}>
        {spending.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
      </Select>
      <Select label="Into" value={toAccountId} onChange={e => setToAccountId(e.target.value)}>
        {savings.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
      </Select>
      <p className="text-xs text-muted -mt-1 mb-3.5">
        Recorded as a transfer, so it leaves your available funds without counting as spending.
      </p>
      <Err e={add.error} />
      <Button size="lg" disabled={add.isPending || !goal || !Number(amount)}
        onClick={() => goal && add.mutate({
          householdId, goal, amount: Math.abs(Number(amount)), fromAccountId, toAccountId,
        })}>
        {add.isPending ? 'Adding…' : 'Add contribution'}
      </Button>
    </Dialog>
  )
}

const Cell = ({ k, v }: { k: string; v: string }) => (
  <div className="bg-card border border-line rounded-lg px-2.5 py-2">
    <div className="text-2xs text-muted">{k}</div>
    <div className="text-sm font-medium num mt-0.5">{v}</div>
  </div>
)

export function AccountDialog({ householdId, currency, onClose }: {
  householdId: string; currency: string; onClose: () => void
}) {
  const [name, setName] = React.useState('')
  const [kind, setKind] = React.useState<'bank' | 'mobile_money' | 'cash' | 'savings'>('bank')
  const [opening, setOpening] = React.useState('')
  const [last4, setLast4] = React.useState('')
  const [institution, setInstitution] = React.useState('')
  const save = useMoneyMutation(createAccount, onClose)

  return (
    <Dialog title="Add an account" onClose={onClose}>
      <Field label="What it is called" value={name} onChange={e => setName(e.target.value)}
             placeholder="KCB, M-Pesa, cash tin" />
      <Select label="Kind" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
        <option value="bank">Bank account</option>
        <option value="mobile_money">Mobile money</option>
        <option value="cash">Cash</option>
        <option value="savings">Savings</option>
      </Select>
      <div className="grid grid-cols-2 gap-x-2.5">
        <Field label={`What is in it now (${currency})`} type="number" inputMode="numeric"
               value={opening} onChange={e => setOpening(e.target.value)} />
        <Field label="Last four digits" value={last4} maxLength={4}
               onChange={e => setLast4(e.target.value.replace(/\D/g, ''))} placeholder="Optional" />
      </div>
      <Field label="Bank or provider" value={institution} onChange={e => setInstitution(e.target.value)}
             placeholder="Optional" />
      <p className="text-xs text-muted -mt-1 mb-3.5">
        Only the last four digits — the database will not take a full account or card number.
        The balance moves on its own as transactions are recorded.
      </p>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending || !name.trim()}
        onClick={() => save.mutate({
          householdId, name: name.trim(),
          kind: kind === 'savings' ? 'savings' : kind,
          currency, opening: Math.abs(Number(opening) || 0),
          last4: last4.length === 4 ? last4 : null,
          institution: institution.trim() || null,
          isSavings: kind === 'savings',
        })}>
        {save.isPending ? 'Adding…' : 'Add it'}
      </Button>
    </Dialog>
  )
}

export function BillDialog({ householdId, categories, accounts, onClose }: {
  householdId: string; categories: Category[]; accounts: AccountBalance[]; onClose: () => void
}) {
  const [name, setName] = React.useState('')
  const [amount, setAmount] = React.useState('')
  const [dueOn, setDueOn] = React.useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
  const [categoryId, setCategoryId] = React.useState(leafCategories(categories)[0]?.id ?? '')
  const [accountId, setAccountId] = React.useState(accounts[0]?.account_id ?? '')
  const save = useMoneyMutation(createBill, onClose)

  return (
    <Dialog title="Add a bill" onClose={onClose}>
      <Field label="What" value={name} onChange={e => setName(e.target.value)} placeholder="Rent, internet, insurance" />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Field label="Amount" type="number" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} />
        <Field label="Due" type="date" value={dueOn} onChange={e => setDueOn(e.target.value)} />
      </div>
      <Select label="Budget category" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
        <CategoryOptions categories={categories} />
      </Select>
      <Select label="Usually paid from" value={accountId} onChange={e => setAccountId(e.target.value)}>
        {accounts.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
      </Select>
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending || !name.trim() || !Number(amount)}
        onClick={() => save.mutate({
          householdId, name: name.trim(), amount: Math.abs(Number(amount)),
          dueOn, categoryId: categoryId || null, accountId: accountId || null,
        })}>
        {save.isPending ? 'Adding…' : 'Add it'}
      </Button>
    </Dialog>
  )
}

export function GoalDialog({ householdId, accounts, onClose }: {
  householdId: string; accounts: AccountBalance[]; onClose: () => void
}) {
  const savings = accounts.filter(a => a.is_savings)
  const [name, setName] = React.useState('')
  const [target, setTarget] = React.useState('')
  const [targetDate, setTargetDate] = React.useState('')
  const [accountId, setAccountId] = React.useState(savings[0]?.account_id ?? '')
  const save = useMoneyMutation(createGoal, onClose)

  return (
    <Dialog title="Add a savings goal" onClose={onClose}>
      <Field label="What for" value={name} onChange={e => setName(e.target.value)}
             placeholder="Emergency fund, replacement fridge" />
      <div className="grid grid-cols-2 gap-x-2.5">
        <Field label="Target" type="number" inputMode="numeric" value={target} onChange={e => setTarget(e.target.value)} />
        <Field label="By when" type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} />
      </div>
      <Select label="Held in" value={accountId} onChange={e => setAccountId(e.target.value)}>
        <option value="">Not tied to an account</option>
        {savings.map(a => <option key={a.account_id} value={a.account_id}>{a.name}</option>)}
      </Select>
      {savings.length === 0 && (
        <p className="text-xs text-muted -mt-1 mb-3.5">
          No savings account yet. Contributions need one, so add an account marked as savings when you can.
        </p>
      )}
      <Err e={save.error} />
      <Button size="lg" disabled={save.isPending || !name.trim() || !Number(target)}
        onClick={() => save.mutate({
          householdId, name: name.trim(), target: Math.abs(Number(target)),
          targetDate: targetDate || null, accountId: accountId || null,
        })}>
        {save.isPending ? 'Adding…' : 'Add it'}
      </Button>
    </Dialog>
  )
}

export function OpenMonthCard({ householdId, period, onDone }: {
  householdId: string; period: Period; onDone: () => void
}) {
  const open = useMoneyMutation(openBudgetPeriod, onDone)
  return (
    <div className="bg-card border border-line rounded-xl p-6 text-center">
      <h3 className="text-base">{period.label} is not open yet</h3>
      <p className="text-sm text-muted mt-2 mb-4 max-w-sm mx-auto">
        Opening it adds every category at zero. Allocate what you plan to spend, and the actuals
        fill in from your transactions.
      </p>
      <Err e={open.error} />
      <Button disabled={open.isPending} onClick={() => open.mutate({ householdId, period })}>
        {open.isPending ? 'Opening…' : `Open ${period.label}`}
      </Button>
    </div>
  )
}
