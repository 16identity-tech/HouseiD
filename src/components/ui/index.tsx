import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'
import { cn } from '@/lib/cn'

// Small component set in the shadcn idiom (cva + tailwind-merge), written
// here rather than pulled in, so every class is visible and on-token.

const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-[filter,background,border,transform] active:scale-[.985] disabled:opacity-50 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        // Brand red is for actions only. As a surface it runs warm, so a
        // button carries the same light as the hero card.
        primary: 'brand-wash text-white font-semibold shadow-[0_10px_24px_-14px_rgba(255,100,55,.9)] hover:brightness-[1.07]',
        secondary: 'bg-card2 border border-line hover:border-[#4a403a] hover:bg-[#312a26]',
        ghost: 'text-muted hover:text-ink hover:bg-card',
        danger: 'bg-danger/15 text-danger border border-danger/30 hover:bg-danger/20',
      },
      size: { sm: 'h-8 px-3.5 text-xs', md: 'h-10 px-5 text-sm', lg: 'h-12 px-6 text-[15px] w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof button> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(button({ variant, size }), className)} {...props} />
  ),
)
Button.displayName = 'Button'

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('slab rounded-2xl', className)} {...props} />
}

/** A card that is the brand itself — one per screen at most. */
export function HeroCard({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('brand-wash brand-glow rounded-2xl text-white', className)} {...props} />
}

/** The pill row used to switch a range or a view. */
export function Segmented<T extends string>({ value, onChange, options, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string
}) {
  return (
    <div className={cn('inline-flex items-center gap-0.5 rounded-full bg-bg/60 p-1 border border-line', className)}>
      {options.map(o => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={cn('rounded-full px-3 h-7 text-xs font-medium transition',
            o.value === value ? 'bg-card2 text-ink shadow-[0_1px_0_rgba(255,255,255,.05)_inset]' : 'text-muted hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function CardHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3.5 border-b border-line">
      <h3 className="label-xs flex-1">{title}</h3>
      {action}
    </div>
  )
}

export function Row({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center gap-3 px-5 py-3.5 border-b border-line last:border-0', className)} {...props} />
}

const pill = cva('inline-flex items-center rounded-full border px-2.5 py-[3px] text-2xs font-medium whitespace-nowrap', {
  variants: {
    tone: {
      neutral: 'bg-card2 border-line text-muted',
      ok: 'bg-ok/10 border-ok/30 text-ok',
      warn: 'bg-warn/10 border-warn/30 text-warn',
      danger: 'bg-danger/10 border-danger/30 text-danger',
      data: 'bg-data/10 border-data/30 text-data',
    },
  },
  defaultVariants: { tone: 'neutral' },
})

export function Pill({ tone, className, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof pill>) {
  return <span className={cn(pill({ tone }), className)} {...props} />
}

/** Progress is data, so it is green, and red only when something is over. */
export function Bar({ value, max, over }: { value: number; max: number; over?: boolean }) {
  const w = max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100))
  return (
    <div className="h-[6px] rounded-full bg-bg/80 overflow-hidden mt-2.5">
      <div className="h-full rounded-full transition-[width] duration-500"
           style={{
             width: `${w}%`,
             background: over
               ? 'linear-gradient(90deg, #C2453F, var(--danger))'
               : 'linear-gradient(90deg, #7FB84A, var(--data))',
           }} />
    </div>
  )
}

export function Field({ label, hint, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = React.useId()
  return (
    <div className="mb-3.5">
      <label htmlFor={id} className="block text-xs text-muted mb-1.5 font-medium">{label}</label>
      <input id={id}
        className="w-full bg-card border border-line rounded-lg px-3 py-2.5 text-[15px] placeholder:text-muted/70"
        {...props} />
      {hint && <p className="text-2xs text-muted mt-1.5">{hint}</p>}
    </div>
  )
}

export function Select({ label, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = React.useId()
  return (
    <div className="mb-3.5">
      <label htmlFor={id} className="block text-xs text-muted mb-1.5 font-medium">{label}</label>
      <select id={id} className="w-full bg-card border border-line rounded-lg px-3 py-2.5 text-[15px]" {...props}>
        {children}
      </select>
    </div>
  )
}

export function Stat({ label, value, sub, tone, size = 'lg' }: {
  label: string; value: string; sub?: React.ReactNode
  tone?: 'data' | 'warn' | 'ok'
  // 'sm' keeps six- and seven-figure sums on one line in a half-width card
  size?: 'lg' | 'sm'
}) {
  return (
    <Card className="p-5">
      <div className="label-xs">{label}</div>
      <div className={cn('font-semibold leading-tight tracking-tight mt-2 num tabular-nums',
        size === 'sm' ? 'text-[19px]' : 'text-[26px]',
        tone === 'data' && 'text-data', tone === 'warn' && 'text-warn', tone === 'ok' && 'text-ok')}>{value}</div>
      {sub && <div className="text-xs text-muted mt-1">{sub}</div>}
    </Card>
  )
}

export function Empty({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <Card className="p-8 text-center">
      <h3 className="text-base">{title}</h3>
      <p className="text-sm text-muted mt-2 max-w-sm mx-auto">{body}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </Card>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-card2', className)} />
}

export function ErrorNote({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.'
  return (
    <Card className="p-4 border-danger/40">
      <div className="text-sm text-danger font-medium">{message}</div>
      <p className="text-xs text-muted mt-1">If this keeps happening, check that your database migrations have been applied.</p>
    </Card>
  )
}

/** Estimated values must never be presented as an appraisal. */
export function EstimateTag() {
  return <span className="font-mono text-[10px] text-muted border border-dashed border-line rounded px-1.5 py-px">estimate, not an appraisal</span>
}

export function Dialog({
  title, onClose, children, footer,
}: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <>
      <div className="fixed inset-0 bg-black/70 z-50" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title}
        className="fixed z-[60] bg-surface border border-line overflow-auto
                   inset-x-0 bottom-0 rounded-t-2xl max-h-[90vh]
                   sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2
                   sm:w-[min(520px,calc(100%-24px))] sm:rounded-2xl sm:max-h-[86vh]">
        <header className="flex items-center gap-3 px-4 py-3.5 border-b border-line sticky top-0 bg-surface z-10">
          <h3 className="flex-1 text-[15px]">{title}</h3>
          <button onClick={onClose} aria-label="Close"
                  className="text-muted hover:text-ink rounded px-1.5 text-xl leading-none">×</button>
        </header>
        <div className="p-4">{children}</div>
        {footer && <div className="px-4 pb-4">{footer}</div>}
      </div>
    </>
  )
}
