import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { BedDouble, ChevronRight, ClipboardList, Eye, EyeOff, Pill, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react'
import { Button, Field, FormError, IconButton, Logo, Rings } from '../../components/ui'
import { useStore, isRemote } from '../../store/store'
import { ROLE_LABEL, type Role } from '../../types'

const ROLE_ICON: Record<Role, LucideIcon> = { admin: ShieldCheck, receptionist: UserRound }

const HIGHLIGHTS: [LucideIcon, string, string][] = [
  [ClipboardList, 'Front desk', 'Registration, appointments and OPD tokens'],
  [BedDouble, 'OPD & IPD', 'Consultations, beds, admissions and discharge'],
  [Pill, 'Pharmacy & billing', 'Stock, bills, payments and live balances'],
]

export default function Login() {
  const { db, user, login } = useStore()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to="/" replace />

  const submit = async (u: string, p: string) => {
    setBusy(true)
    const problem = await login(u, p)
    setBusy(false)
    setError(problem)
    if (!problem) navigate('/')
  }
  const demos = (['admin', 'receptionist'] as Role[])
    .map((role) => db.users.find((u) => u.role === role && u.active))
    .filter((u) => u !== undefined)
  const s = db.settings

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden flex-col justify-between gap-8 overflow-hidden bg-linear-to-br from-navy via-[#1f3a72] to-primary-dark p-12 text-white lg:flex">
        <Rings className="-bottom-40 -right-40 size-[34rem] text-white/10" />
        <div className="relative flex items-center gap-3">
          <Logo size={40} />
          <div className="leading-tight">
            <p className="font-semibold">{s.hospitalName}</p>
            <p className="text-xs text-white/60">{s.tagline}</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight">Your hospital, in one place.</h2>
          <ul className="mt-8 space-y-5">
            {HIGHLIGHTS.map(([Icon, title, text]) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/10"><Icon size={18} /></span>
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-white/60">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">{[s.address, s.phone].filter(Boolean).join(' · ')}</p>
      </aside>

      <main className="grid place-items-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Logo />
            <p className="font-semibold">{s.hospitalName}</p>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 text-subtle">Enter your staff account details.</p>
          <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); submit(username, password) }}>
            <Field label={isRemote ? 'Email' : 'Username'}><input type={isRemote ? 'email' : 'text'} className="input min-h-10" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required /></Field>
            <div className="relative">
              <Field label="Password"><input type={show ? 'text' : 'password'} className="input min-h-10 pr-10" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
              <IconButton icon={show ? EyeOff : Eye} label={show ? 'Hide password' : 'Show password'} className="absolute bottom-1.5 right-1.5" onClick={() => setShow(!show)} />
            </div>
            <FormError>{error}</FormError>
            <Button type="submit" variant="primary" className="h-10! w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
          </form>

          {!isRemote && <div className="mt-8">
            <p className="mb-3 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">Demo sign-in by role</p>
            <div className="grid grid-cols-2 gap-2">
              {demos.map((u) => {
                const Icon = ROLE_ICON[u.role]
                return (
                  <button key={u.id} type="button" aria-label={ROLE_LABEL[u.role]} onClick={() => submit(u.username, u.password)} className="group flex items-center gap-2 rounded-lg border border-line px-3 py-2.5 text-left transition-colors hover:border-primary hover:bg-primary-soft">
                    <Icon size={16} className="shrink-0 text-primary" />
                    <span className="flex-1 text-xs font-medium">{ROLE_LABEL[u.role]}</span>
                    <ChevronRight size={14} className="text-muted group-hover:text-primary" />
                  </button>
                )
              })}
            </div>
          </div>}
        </div>
      </main>
    </div>
  )
}
