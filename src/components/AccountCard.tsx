import { Plus } from 'lucide-react'
import type { AccountBalance } from '@/lib/types'
import { money } from '@/lib/money'

/**
 * Accounts are shown as cards because that is how people picture them.
 * Cash deliberately breaks the pattern: it is not a card, and the household's
 * cash position is worth reading differently.
 */
export function AccountCard({ account, holder }: { account: AccountBalance; holder: string }) {
  const cash = account.kind === 'cash'
  const warm = account.kind === 'bank' || account.kind === 'credit'

  if (cash) {
    return (
      <article className="shrink-0 w-[270px] sm:w-[300px] aspect-[1.586] snap-start rounded-[15px] border border-dashed border-line p-4 flex flex-col"
               style={{ background: 'linear-gradient(145deg,#232221,#17191A)' }}>
        <Head name={account.name} sub="Household cash" />
        <svg viewBox="0 0 24 24" className="w-9 h-9 mt-auto stroke-[#6E7471] fill-none"
             strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="2" y="6.5" width="20" height="11" rx="2" /><circle cx="12" cy="12" r="2.8" />
          <path d="M5.5 10v4M18.5 10v4" />
        </svg>
        <Foot left="Counted at the last reconciliation" value={money(Number(account.balance), account.currency)} />
      </article>
    )
  }

  return (
    <article className="relative shrink-0 w-[270px] sm:w-[300px] aspect-[1.586] snap-start rounded-[15px] border border-line p-4 flex flex-col overflow-hidden"
             style={{ background: warm
               ? 'linear-gradient(145deg,#2A1D1B,#1B1D1E 48%,#141617)'
               : 'linear-gradient(145deg,#1B2A1D,#181C19 48%,#141716)' }}>
      <span aria-hidden className="absolute -left-[28%] -top-[62%] w-[116%] h-[124%] rounded-full"
            style={{ background: warm
              ? 'radial-gradient(circle,rgba(255,75,58,.17),transparent 62%)'
              : 'radial-gradient(circle,rgba(199,243,107,.15),transparent 62%)' }} />
      <div className="relative flex items-start gap-2.5">
        <Head name={account.name} sub={label(account.kind)} />
        <svg viewBox="0 0 24 24" className="w-4 h-4 stroke-muted fill-none shrink-0 mt-0.5"
             strokeWidth={1.5} strokeLinecap="round" aria-hidden>
          <path d="M8.5 8.5a5 5 0 0 1 0 7" /><path d="M12 5.5a9 9 0 0 1 0 13" /><path d="M15.5 2.5a13 13 0 0 1 0 19" />
        </svg>
      </div>
      <div className="relative w-8 h-6 rounded-[5px] mt-3.5"
           style={{ background: 'linear-gradient(135deg,#D9C07C,#9A7F3E 52%,#C9A961)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.25)' }}>
        <svg viewBox="0 0 32 24" className="absolute inset-0 w-full h-full fill-none" style={{ stroke: 'rgba(0,0,0,.4)', strokeWidth: 1 }} aria-hidden>
          <path d="M11 0v24M21 0v24M0 8h32M0 16h32" /><rect x="11" y="8" width="10" height="8" rx="1" />
        </svg>
      </div>
      <div className="relative font-mono text-[13px] tracking-[0.17em] mt-3 text-[#D7DAD4]">•••• •••• •••• ••••</div>
      <Foot left={holder} value={money(Number(account.balance), account.currency)} />
    </article>
  )
}

const Head = ({ name, sub }: { name: string; sub: string }) => (
  <div className="relative flex-1 min-w-0">
    <div className="font-bold text-[14.5px] tracking-[0.16em] uppercase truncate">{name}</div>
    <div className="font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted mt-0.5 truncate">{sub}</div>
  </div>
)

const Foot = ({ left, value }: { left: string; value: string }) => (
  <div className="relative flex items-end gap-2.5 mt-auto">
    <div className="min-w-0 font-mono text-[9.5px] uppercase tracking-[0.09em] text-muted truncate">{left}</div>
    <div className="ml-auto font-semibold text-lg num whitespace-nowrap">{value}</div>
  </div>
)

const label = (kind: string) =>
  ({ bank: 'Current account', mobile_money: 'Mobile money', savings: 'Savings', credit: 'Credit', other: 'Account' } as Record<string, string>)[kind] ?? 'Account'

export function AddAccountCard({ onClick }: { onClick?: () => void }) {
  return (
    <button onClick={onClick}
      className="shrink-0 w-[270px] sm:w-[300px] aspect-[1.586] snap-start rounded-[15px] border border-dashed border-line
                 grid place-items-center text-muted text-sm hover:border-[#454a4b] hover:text-ink">
      <span className="flex flex-col items-center gap-1"><Plus size={18} />Add an account</span>
    </button>
  )
}
