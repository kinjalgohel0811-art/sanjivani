import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Inbox, Search, X, type LucideIcon } from 'lucide-react'
import { cx, makeRange, type DateRange, type RangeKey } from '../lib/utils'
import { useStore } from '../store/store'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
  icon?: LucideIcon
}

export function Button({ variant = 'secondary', size = 'md', icon: Icon, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors disabled:opacity-50',
        size === 'sm' ? 'h-7.5 px-2.5 text-xs' : 'h-9 px-3.5 text-sm',
        variant === 'primary' && 'bg-primary text-white shadow-[0_4px_12px_-3px_rgb(69_104_238/0.5)] hover:bg-primary-dark',
        variant === 'secondary' && 'border border-line bg-white text-navy shadow-card hover:border-[#d5dce8] hover:bg-page',
        variant === 'ghost' && 'text-muted hover:bg-page hover:text-navy',
        variant === 'danger' && 'border border-danger/30 bg-white text-danger hover:bg-danger/5',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={size === 'sm' ? 13 : 15} />}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" title={label} aria-label={label} className={cx('rounded-lg p-1.5 text-muted transition-colors hover:bg-primary-soft hover:text-primary disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted', className)} {...rest}>
      <Icon size={16} />
    </button>
  )
}

export function Card({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('min-w-0 overflow-hidden rounded-xl border border-line bg-white shadow-card', className)}>
      {(title || action) && (
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  )
}

export type Accent = 'blue' | 'navy' | 'green' | 'amber' | 'red'

const ACCENT: Record<Accent, { tile: string; line: string; bar: string }> = {
  blue: { tile: 'bg-primary text-white', line: 'text-primary', bar: 'bg-primary' },
  navy: { tile: 'bg-navy text-white', line: 'text-navy', bar: 'bg-navy' },
  green: { tile: 'bg-success text-white', line: 'text-success', bar: 'bg-success' },
  amber: { tile: 'bg-warning text-white', line: 'text-warning', bar: 'bg-warning' },
  red: { tile: 'bg-danger text-white', line: 'text-danger', bar: 'bg-danger' },
}

function Sparkline({ values, className }: { values: number[]; className: string }) {
  const max = Math.max(...values, 1)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 96 + 2},${34 - (v / max) * 30}`)
  return (
    <svg viewBox="0 0 100 36" className={cx('h-10 w-24 shrink-0', className)} role="img" aria-label={`Last ${values.length} days: ${values.join(', ')}`}>
      <polygon points={`2,36 ${pts.join(' ')} 98,36`} fill="currentColor" opacity="0.1" />
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Stat({ label, value, hint, icon: Icon, tone, accent, trend }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; tone?: 'danger' | 'success'; accent?: Accent; trend?: number[] }) {
  const color = ACCENT[accent ?? (tone === 'danger' ? 'red' : tone === 'success' ? 'green' : 'blue')]
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-white p-4 shadow-card transition-shadow hover:shadow-pop sm:p-5">
      <span className={cx('absolute inset-y-0 left-0 w-1', color.bar)} />
      <div className="flex items-center gap-3.5">
        {Icon && (
          <span className={cx('grid size-11 shrink-0 place-items-center rounded-xl', color.tile)}>
            <Icon size={20} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-subtle">{label}</p>
          <p className={cx('truncate text-2xl font-bold tabular-nums tracking-tight', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success')}>{value}</p>
          {hint && <p className="truncate text-xs text-muted">{hint}</p>}
        </div>
        {trend && <Sparkline values={trend} className={color.line} />}
      </div>
    </div>
  )
}

export type Tone = 'neutral' | 'blue' | 'green' | 'amber' | 'red'

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
        tone === 'neutral' && 'bg-page text-subtle ring-1 ring-inset ring-line',
        tone === 'blue' && 'bg-primary-soft text-primary',
        tone === 'green' && 'bg-success/10 text-success',
        tone === 'amber' && 'bg-warning/15 text-[#a86a0c]',
        tone === 'red' && 'bg-danger/10 text-danger',
      )}
    >
      <span className="size-1.5 rounded-full bg-current opacity-80" />
      {children}
    </span>
  )
}

const STATUS_TONE: Record<string, Tone> = {
  Booked: 'neutral', Arrived: 'blue', 'In Consultation': 'blue', Waiting: 'amber', Completed: 'green', Cancelled: 'red',
  Admitted: 'blue', Discharged: 'neutral', Paid: 'green', Partial: 'amber', Unpaid: 'red', 'Refund due': 'red',
  Active: 'green', Inactive: 'neutral', Normal: 'neutral', Low: 'amber',
}

export const StatusBadge = ({ status }: { status: string }) => <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{status}</Badge>

export function Field({ label, required, error, hint, children, className }: { label: string; required?: boolean; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-xs font-medium text-navy">
        {label}
        {required && <span className="text-danger"> *</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export const FormError = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-xs text-danger">{children}</p> : null

const overlayStack: string[] = []

function Overlay({ children, onClose, className }: { children: ReactNode; onClose: () => void; className: string }) {
  const id = useId()
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    overlayStack.push(id)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && overlayStack[overlayStack.length - 1] === id) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      overlayStack.splice(overlayStack.indexOf(id), 1)
    }
  }, [id])
  return createPortal(
    <div className={cx('no-print fixed inset-0 z-50 bg-navy/40', className)} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {children}
    </div>,
    document.body,
  )
}

interface PanelProps { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }

function PanelBody({ title, subtitle, onClose, children, footer }: PanelProps) {
  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-page px-6 py-3.5">{footer}</footer>}
    </>
  )
}

export function Modal(props: PanelProps) {
  return (
    <Overlay onClose={props.onClose} className="flex items-center justify-center p-3">
      <div role="dialog" aria-label={props.title} className={cx('flex max-h-full w-full flex-col overflow-hidden rounded-xl bg-white shadow-pop', props.wide ? 'max-w-2xl' : 'max-w-md')}>
        <PanelBody {...props} />
      </div>
    </Overlay>
  )
}

export function Drawer(props: PanelProps) {
  return (
    <Overlay onClose={props.onClose} className="flex justify-end">
      <div role="dialog" aria-label={props.title} className={cx('flex h-full w-full flex-col bg-white shadow-pop', props.wide ? 'max-w-2xl' : 'max-w-md')}>
        <PanelBody {...props} />
      </div>
    </Overlay>
  )
}

export function Confirm({ title, message, confirmLabel, danger, onConfirm, onClose }: { title: string; message: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Go back</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose() }}>{confirmLabel}</Button>
        </>
      }
    >
      <p className="text-sm">{message}</p>
    </Modal>
  )
}

export interface Column<T> { header: string; cell: (row: T) => ReactNode; className?: string }

export function DataTable<T>({ columns, rows, rowKey, onRowClick, empty = 'Nothing to show yet.', pageSize = 10, rowClass }: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  onRowClick?: (row: T) => void
  empty?: string
  pageSize?: number
  rowClass?: (row: T) => string | undefined
}) {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * pageSize, (current + 1) * pageSize)
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-page">
              {columns.map((c) => (
                <th key={c.header} className={cx('whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted first:pl-5 last:pr-5', c.className)}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick && (() => onRowClick(row))}
                className={cx('border-b border-line transition-colors last:border-0 hover:bg-page/70', onRowClick && 'cursor-pointer', rowClass?.(row))}
              >
                {columns.map((c) => (
                  <td key={c.header} className={cx('px-4 py-3 align-middle first:pl-5 last:pr-5', c.className)}>{c.cell(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <Empty>{empty}</Empty>}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-2 text-xs tabular-nums text-muted">
          <span>{current * pageSize + 1}–{current * pageSize + visible.length} of {rows.length}</span>
          <IconButton icon={ChevronLeft} label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)} />
          <IconButton icon={ChevronRight} label="Next page" disabled={current === pages - 1} onClick={() => setPage(current + 1)} />
        </div>
      )}
    </div>
  )
}

/** Wraps row action buttons so clicking them does not also trigger the row click. */
export const Actions = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>{children}</div>
)

export function SearchBox({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
      <input className="input pl-8" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function Select({ value, onChange, options, label, className }: { value: string; onChange: (v: string) => void; options: (string | [string, string])[]; label: string; className?: string }) {
  return (
    <select aria-label={label} className={cx('input w-auto', className)} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => {
        const [v, text] = typeof o === 'string' ? [o, o] : o
        return <option key={v} value={v}>{text}</option>
      })}
    </select>
  )
}

export function Tabs<K extends string>({ tabs, active, onChange }: { tabs: [K, string][]; active: K; onChange: (k: K) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
      {tabs.map(([k, label]) => (
        <button
          key={k}
          role="tab"
          aria-selected={active === k}
          onClick={() => onChange(k)}
          className={cx('-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors', active === k ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-navy')}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function Segmented<K extends string>({ options, value, onChange }: { options: [K, string][]; value: K; onChange: (k: K) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-line bg-page p-0.5">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cx('h-7.5 rounded-md px-3 text-xs font-medium transition-colors', value === k ? 'bg-white text-primary shadow-card ring-1 ring-line' : 'text-subtle hover:text-navy')}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function DateFilter({ value, onChange, allowAll }: { value: DateRange; onChange: (r: DateRange) => void; allowAll?: boolean }) {
  const options: [RangeKey, string][] = [['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['custom', 'Custom']]
  if (allowAll) options.push(['all', 'All'])
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented options={options} value={value.key} onChange={(k) => onChange(makeRange(k, k === 'custom' ? makeRange('month').from : undefined))} />
      {value.key === 'custom' && (
        <div className="flex items-center gap-1.5">
          <input type="date" aria-label="From date" className="input w-auto py-1" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
          <span className="text-muted">to</span>
          <input type="date" aria-label="To date" className="input w-auto py-1" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
        </div>
      )}
    </div>
  )
}

export const Toolbar = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-5 py-3.5">{children}</div>

export function Info({ items, cols = 3 }: { items: [string, ReactNode][]; cols?: 2 | 3 | 4 }) {
  return (
    <dl className={cx('grid grid-cols-2 gap-x-4 gap-y-3', cols === 3 && 'sm:grid-cols-3', cols === 4 && 'sm:grid-cols-4')}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium">{v || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-page text-muted ring-1 ring-line"><Inbox size={18} /></span>
      <p className="text-sm text-muted">{children}</p>
    </div>
  )
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'md' | 'lg' }) {
  const initials = name.replace(/^Dr\.\s*/, '').split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full bg-primary-soft font-semibold text-primary', size === 'lg' ? 'size-11 text-sm' : 'size-8 text-[11px]')}>
      {initials}
    </span>
  )
}

/** Avatar, name and a secondary line: the standard way a person appears in a list. */
export function Person({ name = '—', sub }: { name?: string; sub?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 whitespace-nowrap">
      <Avatar name={name} />
      <div className="min-w-0">
        <p className="font-medium">{name}</p>
        {sub && <p className="text-xs text-muted">{sub}</p>}
      </div>
    </div>
  )
}

/** Concentric rings, a quiet nod to a CT gantry. Purely decorative. */
export function Rings({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 200" fill="none" stroke="currentColor" className={cx('pointer-events-none absolute', className)}>
      {[96, 78, 60, 42, 24].map((r) => <circle key={r} cx="100" cy="100" r={r} strokeWidth={r === 78 ? 7 : 1.5} />)}
      <path d="M100 4v40M100 156v40M4 100h40M156 100h40" strokeWidth="1.5" />
    </svg>
  )
}

/** The first letter of the hospital name. The uploaded logo is only ever shown in the PDF. */
export function Logo({ size = 40 }: { size?: number }) {
  const { settings } = useStore().db
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.45 }} className="grid shrink-0 place-items-center rounded-md bg-primary font-bold text-white">
      {settings.hospitalName.charAt(0)}
    </span>
  )
}
