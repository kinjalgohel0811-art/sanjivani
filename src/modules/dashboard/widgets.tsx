import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { Avatar, Card, Empty, Rings } from '../../components/ui'
import { addDays, cx, datesBetween, fmtDate, money, sum, today, type DateRange } from '../../lib/utils'
import type { Payment } from '../../types'

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** Welcome banner: who you are, what needs attention today, and the main actions. */
export function Hero({ title, subtitle, facts, children }: { title: string; subtitle: string; facts: [LucideIcon, string][]; children?: ReactNode }) {
  return (
    <section className="relative overflow-hidden rounded-2xl bg-linear-to-br from-navy via-[#1f3a72] to-primary-dark p-5 text-white shadow-pop sm:p-7">
      <Rings className="-right-16 -top-24 size-96 text-white/10" />
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-widest text-white/60">{subtitle}</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          <ul className="mt-4 flex flex-wrap gap-2">
            {facts.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium ring-1 ring-inset ring-white/15">
                <Icon size={13} /> {text}
              </li>
            ))}
          </ul>
        </div>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
    </section>
  )
}

export function HeroButton({ icon: Icon, primary, onClick, children }: { icon: LucideIcon; primary?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx('inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors', primary ? 'bg-white text-navy hover:bg-primary-soft' : 'bg-white/10 text-white ring-1 ring-inset ring-white/20 hover:bg-white/20')}
    >
      <Icon size={16} /> {children}
    </button>
  )
}

export const CardTitle = ({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) => (
  <span className="flex items-center gap-2.5">
    <span className="grid size-7 place-items-center rounded-lg bg-primary-soft text-primary"><Icon size={14} /></span>
    {children}
  </span>
)

export const ViewAll = ({ to }: { to: string }) => (
  <Link to={to} className="group inline-flex items-center gap-1 text-xs font-semibold text-primary">
    View all <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
  </Link>
)

export function Rows<T>({ items, empty, render }: { items: T[]; empty: string; render: (x: T) => { key: string; to: string; title: string; sub: ReactNode; right: ReactNode; avatar?: string } }) {
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <ul>
      {items.map((x) => {
        const r = render(x)
        return (
          <li key={r.key} className="border-b border-line last:border-0">
            <Link to={r.to} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-page">
              <Avatar name={r.avatar ?? r.title} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.title}</span>
                <span className="block truncate text-xs text-muted">{r.sub}</span>
              </span>
              <span className="shrink-0 text-right">{r.right}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

const compact = (n: number) => (n >= 1000 ? `₹${+(n / 1000).toFixed(1)}k` : `₹${Math.round(n)}`)

/** Round the axis up to a readable ceiling. */
const ceiling = (max: number) => {
  const step = 10 ** Math.floor(Math.log10(max))
  return Math.ceil(max / step) * step
}

export function CollectionChart({ payments, range }: { payments: Payment[]; range: DateRange }) {
  // A single day makes a poor chart, so "Today" shows the last seven days for context.
  const from = range.key === 'today' ? addDays(range.to, -6) : range.from
  const to = range.to > today() && from <= today() ? today() : range.to
  const days = datesBetween(from, to)
  const data = days.map((date) => ({ date, total: sum(payments.filter((p) => p.date === date), (p) => p.amount) }))
  const top = ceiling(Math.max(...data.map((d) => d.total), 1))
  const total = sum(data, (d) => d.total)
  const labelEvery = Math.ceil(days.length / 8)
  const ticks = [1, 0.75, 0.5, 0.25, 0]

  return (
    <Card className="flex h-full flex-col" title={range.key === 'today' ? 'Daily collection · last 7 days' : 'Daily collection'}>
      <div className="mb-6 flex flex-wrap gap-x-10 gap-y-2">
        {([['Total collected', money(total)], ['Daily average', money(Math.round(total / Math.max(days.length, 1)))], ['Best day', money(Math.max(...data.map((d) => d.total), 0))]] as const).map(([k, v]) => (
          <div key={k}>
            <p className="text-xs text-muted">{k}</p>
            <p className="text-xl font-semibold tabular-nums tracking-tight">{v}</p>
          </div>
        ))}
      </div>
      <div className="flex gap-3">
        <div className="flex h-64 w-10 shrink-0 flex-col justify-between text-right text-[11px] text-muted">
          {ticks.map((t) => <span key={t} className="-my-1.5 leading-3">{compact(top * t)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-64">
            {ticks.map((t) => <div key={t} className={cx('absolute inset-x-0 border-t border-line', t > 0 && 'border-dashed')} style={{ top: `${(1 - t) * 100}%` }} />)}
            <div className="relative flex h-full items-end gap-0.5">
              {data.map((d, i) => (
                <div key={d.date} className="group relative flex h-full flex-1 items-end justify-center rounded-t-lg hover:bg-primary-soft/60" tabIndex={0} aria-label={`${fmtDate(d.date)}: ${money(d.total)}`}>
                  <div
                    className="w-full max-w-9 rounded-t-md bg-linear-to-t from-primary/75 to-primary group-hover:from-primary group-hover:to-primary-dark"
                    style={{ height: `${(d.total / top) * 100}%`, minHeight: d.total ? 3 : 0 }}
                  />
                  <div className={cx('pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5 text-xs text-white shadow-pop group-hover:block group-focus:block', i < data.length / 4 ? 'left-0' : i > (data.length * 3) / 4 ? 'right-0' : '')}>
                    <strong>{money(d.total)}</strong> · {fmtDate(d.date)}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex gap-0.5 text-[11px] text-muted">
            {data.map((d, i) => (
              <span key={d.date} className="flex-1 whitespace-nowrap text-center">
                {i % labelEvery === 0 ? new Date(d.date + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: days.length > 7 ? undefined : 'short' }) : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Card>
  )
}

export function PaymentSplit({ payments, label }: { payments: Payment[]; label: string }) {
  const parts = (['Cash', 'UPI', 'Card'] as const).map((m) => ({ m, value: Math.max(0, sum(payments.filter((p) => p.method === m), (p) => p.amount)), color: m === 'Cash' ? 'bg-primary' : m === 'UPI' ? 'bg-success' : 'bg-warning' }))
  const total = sum(parts, (p) => p.value)
  return (
    <Card title={`Payment methods ${label}`}>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-page">
        {parts.filter((p) => p.value).map((p) => <div key={p.m} className={p.color} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
      <dl className="mt-4 space-y-2.5">
        {parts.map((p) => (
          <div key={p.m} className="flex items-center gap-2.5">
            <span className={cx('size-2.5 rounded-sm', p.color)} />
            <dt className="flex-1 text-subtle">{p.m}</dt>
            <dd className="font-semibold tabular-nums">{money(p.value)}</dd>
            <dd className="w-10 text-right text-xs tabular-nums text-muted">{total ? Math.round((p.value / total) * 100) : 0}%</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
