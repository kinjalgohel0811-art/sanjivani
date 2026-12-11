import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Award, BarChart3, BedDouble, Bell, CalendarDays, ChevronRight, CircleAlert, CircleCheck, ClipboardList, KeyRound, LayoutDashboard,
  LogOut, Menu, Package, Phone, ReceiptText, Settings as SettingsIcon, Stethoscope, UserCog, Users, Wallet, X, type LucideIcon,
} from 'lucide-react'
import { useStore, useUser } from '../store/store'
import { MODULE_LABEL } from '../data/permissions'
import { ROLE_LABEL, type ModuleKey } from '../types'
import { Avatar, Button, Field, FormError, IconButton, Logo, Modal, SearchBox } from './ui'
import { billTotals, lowStock, passwordProblem } from '../lib/domain'
import { cx, matches, today } from '../lib/utils'

export const NAV: { key: ModuleKey; to: string; icon: LucideIcon; group: string }[] = [
  { key: 'dashboard', to: '/', icon: LayoutDashboard, group: 'Overview' },
  { key: 'patients', to: '/patients', icon: Users, group: 'Front desk' },
  { key: 'appointments', to: '/appointments', icon: CalendarDays, group: 'Front desk' },
  { key: 'referrals', to: '/referrals', icon: Stethoscope, group: 'Front desk' },
  { key: 'opd', to: '/opd', icon: ClipboardList, group: 'Clinical' },
  { key: 'ipd', to: '/ipd', icon: BedDouble, group: 'Clinical' },
  { key: 'certificates', to: '/certificates', icon: Award, group: 'Clinical' },
  { key: 'products', to: '/products', icon: Package, group: 'Pharmacy' },
  { key: 'billing', to: '/billing', icon: ReceiptText, group: 'Finance' },
  { key: 'payments', to: '/payments', icon: Wallet, group: 'Finance' },
  { key: 'analytics', to: '/analytics', icon: BarChart3, group: 'Finance' },
  { key: 'staff', to: '/staff', icon: UserCog, group: 'Administration' },
  { key: 'settings', to: '/settings', icon: SettingsIcon, group: 'Administration' },
]

const useSection = () => {
  const { pathname } = useLocation()
  return NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)))
}

export function Toasts() {
  const { toasts } = useStore()
  return (
    <div aria-live="polite" className="no-print fixed bottom-4 right-4 z-[70] flex max-w-[90vw] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium shadow-pop">
          {t.tone === 'success' ? <CircleCheck size={16} className="text-success" /> : <CircleAlert size={16} className="text-danger" />}
          {t.message}
        </div>
      ))}
    </div>
  )
}

/** Closes a header dropdown on outside click, Escape or navigation. */
function useDropdown() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [])
  return { open, setOpen, ref }
}

const Dropdown = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('absolute right-0 top-full z-40 mt-2 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-pop', className)}>{children}</div>
)

function GlobalSearch() {
  const { db, can } = useStore()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const { open, setOpen, ref } = useDropdown()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.querySelector('input')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ref])

  const results = q.trim() ? db.patients.filter((p) => matches(q, p.name, p.mobile, p.id)).slice(0, 6) : []

  const go = (id: string) => {
    setQ('')
    setOpen(false)
    if (can('patients')) navigate(`/patients/${id}`)
    else navigate('/')
  }

  return (
    <div ref={ref} className="relative ml-auto min-w-0 flex-1 sm:flex-none">
      <SearchBox value={q} onChange={(v) => { setQ(v); setOpen(true) }} placeholder="Search patient, mobile or ID" />
      {!q && <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-page px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted sm:block">Ctrl K</kbd>}
      {open && q.trim() && (
        <Dropdown className="left-0 w-full min-w-64">
          {results.map((p) => (
            <button key={p.id} className="flex w-full justify-between gap-3 px-3 py-2 text-left hover:bg-page" onClick={() => go(p.id)}>
              <span className="font-medium">{p.name}</span>
              <span className="text-xs text-muted">{p.id} · {p.mobile}</span>
            </button>
          ))}
          {!results.length && <p className="px-3 py-2 text-xs text-muted">No matching patient.</p>}
        </Dropdown>
      )}
    </div>
  )
}

function Notifications() {
  const { db, can } = useStore()
  const navigate = useNavigate()
  const { open, setOpen, ref } = useDropdown()
  const items: { text: string; to: string }[] = []
  const add = (count: number, text: string, to: string) => count > 0 && items.push({ text: `${count} ${text}`, to })

  if (can('opd')) add(db.opdVisits.filter((v) => v.date === today() && v.status === 'Waiting').length, 'patient(s) waiting in OPD', '/opd')
  if (can('appointments')) add(db.appointments.filter((a) => a.date === today() && a.status === 'Booked').length, 'appointment(s) booked today', '/appointments')
  if (can('billing')) add(db.bills.filter((b) => billTotals(db, b).outstanding > 0).length, 'bill(s) with outstanding balance', '/billing?filter=Outstanding')
  if (can('ipd')) add(db.admissions.filter((a) => a.status === 'Admitted').length, 'active admission(s)', '/ipd')
  if (can('products')) add(lowStock(db).length, 'product(s) at or below reorder level', '/products')

  return (
    <div ref={ref} className="relative">
      <button aria-label={`Notifications (${items.length})`} className="relative rounded-md p-2 text-muted hover:bg-page hover:text-navy" onClick={() => setOpen(!open)}>
        <Bell size={18} />
        {items.length > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white">{items.length}</span>}
      </button>
      {open && (
        <Dropdown className="w-72">
          <p className="border-b border-line px-3 py-2 text-xs font-semibold">Notifications</p>
          {items.map((n) => (
            <button key={n.text} className="block w-full px-3 py-2 text-left text-sm hover:bg-page" onClick={() => { setOpen(false); navigate(n.to) }}>{n.text}</button>
          ))}
          {!items.length && <p className="px-3 py-3 text-xs text-muted">You're all caught up.</p>}
        </Dropdown>
      )}
    </div>
  )
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const { db, act, toast } = useStore()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [error, setError] = useState('')
  const submit = async () => {
    const problem = passwordProblem(db, next)
    if (problem) return setError(problem)
    if (!(await act((api) => api.changeOwnPassword(current, next)))) return
    toast('Password changed')
    onClose()
  }
  return (
    <Modal title="Change password" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Update password</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Current password"><input type="password" className="input" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus /></Field>
        <Field label="New password" hint={`At least ${db.settings.passwordMinLength} characters`}><input type="password" className="input" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

function Profile() {
  const { logout } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  const { open, setOpen, ref } = useDropdown()
  const [changing, setChanging] = useState(false)
  return (
    <div ref={ref} className="relative">
      <button aria-label="Account menu" className="flex items-center gap-2 rounded-md p-1 hover:bg-page" onClick={() => setOpen(!open)}>
        <Avatar name={user.name} />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block text-sm font-medium">{user.name}</span>
          <span className="block text-xs text-muted">{ROLE_LABEL[user.role]}</span>
        </span>
      </button>
      {open && (
        <Dropdown className="w-48">
          <button className="flex w-full items-center gap-2 px-3 py-2 hover:bg-page" onClick={() => { setOpen(false); setChanging(true) }}><KeyRound size={14} /> Change password</button>
          <button className="flex w-full items-center gap-2 px-3 py-2 text-danger hover:bg-page" onClick={() => { logout(); navigate('/login') }}><LogOut size={14} /> Sign out</button>
        </Dropdown>
      )}
      {changing && <PasswordModal onClose={() => setChanging(false)} />}
    </div>
  )
}

export function Layout() {
  const { db, can } = useStore()
  const { pathname } = useLocation()
  const [sidebar, setSidebar] = useState(false)
  useEffect(() => { setSidebar(false); window.scrollTo(0, 0) }, [pathname])

  const section = useSection()
  const title = section ? MODULE_LABEL[section.key] : 'Not found'

  return (
    <div className="min-h-screen">
      {sidebar && <div className="fixed inset-0 z-30 bg-navy/40 lg:hidden" onClick={() => setSidebar(false)} />}
      <aside className={cx('fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy text-white lg:visible lg:translate-x-0', sidebar ? 'translate-x-0' : 'invisible -translate-x-full')}>
        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-white/10 px-5">
          <Logo size={34} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="line-clamp-2 text-[13px] font-semibold">{db.settings.hospitalName}</p>
            <p className="truncate text-[11px] text-white/55">{db.settings.tagline}</p>
          </div>
          <IconButton icon={X} label="Close menu" className="text-white/70! hover:bg-white/10! lg:hidden" onClick={() => setSidebar(false)} />
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4 [scrollbar-color:rgb(255_255_255/0.15)_transparent]">
          {[...new Set(NAV.map((n) => n.group))].map((group) => {
            const links = NAV.filter((n) => n.group === group && can(n.key))
            if (!links.length) return null
            return (
              <div key={group} className="space-y-0.5">
                <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-white/35">{group}</p>
                {links.map((n) => (
                  <NavLink
                    key={n.key}
                    to={n.to}
                    end={n.to === '/'}
                    className={({ isActive }) => cx('relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors', isActive ? 'bg-primary text-white shadow-[0_6px_16px_-6px_rgb(69_104_238/0.9)]' : 'text-white/65 hover:bg-white/8 hover:text-white')}
                  >
                    <n.icon size={17} strokeWidth={1.9} />
                    {MODULE_LABEL[n.key]}
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
        <div className="m-3 flex shrink-0 items-center gap-3 rounded-xl bg-white/6 p-3 ring-1 ring-inset ring-white/10">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10"><Phone size={15} /></span>
          <div className="min-w-0 leading-tight">
            <p className="text-[11px] text-white/55">Hospital helpline</p>
            <p className="truncate text-xs font-semibold">{db.settings.phone}</p>
          </div>
        </div>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-white px-3 sm:gap-3 sm:px-6">
          <IconButton icon={Menu} label="Open menu" className="lg:hidden" onClick={() => setSidebar(true)} />
          <div className="hidden items-center gap-2 text-[13px] md:flex">
            <span className="text-muted">{section?.group}</span>
            <ChevronRight size={14} className="text-muted/60" />
            <span className="font-semibold">{title}</span>
          </div>
          <GlobalSearch />
          <Notifications />
          <span className="hidden h-6 w-px bg-line sm:block" />
          <Profile />
        </header>
        <main className="mx-auto max-w-[1440px] space-y-4 p-3 sm:p-6">
          <Outlet key={pathname} />
        </main>
      </div>
    </div>
  )
}

/** Page heading row: title (defaults to the module name) and purpose on the left, actions on the right. */
export function PageHead({ title, description, avatar, children }: { title?: string; description?: string; avatar?: string; children?: ReactNode }) {
  const section = useSection()
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-1">
      <div className="flex min-w-0 items-center gap-3">
        {avatar ? <Avatar name={avatar} size="lg" /> : section && (
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-primary shadow-card ring-1 ring-line"><section.icon size={20} /></span>
        )}
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title ?? (section && MODULE_LABEL[section.key])}</h1>
          {description && <p className="mt-0.5 text-[13px] text-subtle">{description}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}
