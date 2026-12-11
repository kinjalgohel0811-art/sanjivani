import { useState } from 'react'
import { KeyRound, Pencil, Plus } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, Confirm, DataTable, Drawer, Field, FormError, IconButton, Modal, SearchBox, Select, StatusBadge, Toolbar, Person } from '../../components/ui'
import { useStore, useUser, isRemote } from '../../store/store'
import { passwordProblem } from '../../lib/domain'
import { matches } from '../../lib/utils'
import { hasServer } from '../../store/remote'
import { ROLE_LABEL, type Role, type User } from '../../types'

/** In Supabase mode, setting passwords needs the Render server. */
const canSetPasswords = !isRemote || hasServer

const roleOptions = Object.entries(ROLE_LABEL) as [Role, string][]

function StaffForm({ member, onClose }: { member?: User; onClose: () => void }) {
  const { db, act, toast } = useStore()
  const me = useUser()
  const [f, setF] = useState({
    name: member?.name ?? '', mobile: member?.mobile ?? '', email: member?.email ?? '', username: member?.username ?? '', password: '',
    role: member?.role ?? ('receptionist' as Role), active: member?.active ?? true, qualification: member?.qualification ?? '', regNo: member?.regNo ?? '',
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const self = member?.id === me.id

  const submit = async () => {
    if (!f.name.trim()) return setError('Enter the staff name.')
    if (!/^\d{10}$/.test(f.mobile)) return setError('Mobile number must be 10 digits.')
    if ((f.email || isRemote) && !/^\S+@\S+\.\S+$/.test(f.email)) return setError('Enter a valid email address.')
    if (!/^\S{3,}$/.test(f.username)) return setError('Username needs at least 3 characters and no spaces.')
    if (db.users.some((u) => u.id !== member?.id && u.username.toLowerCase() === f.username.toLowerCase())) return setError('That username is already taken.')
    if (!member && (!isRemote || (hasServer && f.password))) {
      const problem = passwordProblem(db, f.password)
      if (problem) return setError(problem)
    }
    if (!(await act((api) => api.saveStaff(f, member?.id)))) return
    toast('Staff account saved')
    onClose()
  }

  return (
    <Drawer title={member ? 'Edit staff' : 'Add staff'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Save</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" required className="col-span-2"><input className="input" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Mobile number" required><input className="input" inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Email" required={isRemote} hint={isRemote ? (member ? 'The sign-in email' : hasServer ? 'Used to sign in' : 'Create this login in Supabase first') : undefined}><input type="email" className="input" disabled={isRemote && !!member} value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Username" required><input className="input" autoComplete="off" value={f.username} onChange={(e) => set({ username: e.target.value })} /></Field>
        {!member && canSetPasswords && <Field label="Password" required={!isRemote} hint={isRemote ? 'Leave empty if the login already exists' : undefined}><input type="password" className="input" autoComplete="new-password" value={f.password} onChange={(e) => set({ password: e.target.value })} /></Field>}
        <Field label="Role" required hint={self ? 'You cannot change your own role' : undefined}>
          <select className="input" disabled={self} value={f.role} onChange={(e) => set({ role: e.target.value as Role })}>
            {roleOptions.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Account status">
          <select className="input" disabled={self} value={f.active ? '1' : '0'} onChange={(e) => set({ active: e.target.value === '1' })}>
            <option value="1">Active</option><option value="0">Inactive</option>
          </select>
        </Field>
        {f.role === 'admin' && (
          <>
            <Field label="Qualification" hint="Printed on reports"><input className="input" value={f.qualification} onChange={(e) => set({ qualification: e.target.value })} /></Field>
            <Field label="Registration no."><input className="input" value={f.regNo} onChange={(e) => set({ regNo: e.target.value })} /></Field>
          </>
        )}
        <div className="col-span-2"><FormError>{error}</FormError></div>
      </div>
    </Drawer>
  )
}

function ResetPassword({ member, onClose }: { member: User; onClose: () => void }) {
  const { db, act, toast } = useStore()
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const submit = async () => {
    const problem = passwordProblem(db, pw)
    if (problem) return setError(problem)
    if (!(await act((api) => api.resetPassword(member.id, pw)))) return
    toast(`Password reset for ${member.name}`)
    onClose()
  }
  return (
    <Modal title="Reset password" subtitle={member.name} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Reset password</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="New password" hint={`At least ${db.settings.passwordMinLength} characters`}><input type="password" className="input" autoComplete="new-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export default function Staff() {
  const { db, act, toast } = useStore()
  const me = useUser()
  const [q, setQ] = useState('')
  const [role, setRole] = useState('All')
  const [editing, setEditing] = useState<User | 'new' | null>(null)
  const [resetting, setResetting] = useState<User | null>(null)
  const [toggling, setToggling] = useState<User | null>(null)
  const rows = db.users.filter((u) => matches(q, u.name, u.username, u.mobile, u.email) && (role === 'All' || u.role === role))

  const toggle = async (u: User) => {
    if (!(await act((api) => api.setStaffActive(u.id, !u.active)))) return
    toast(`${u.name} ${u.active ? 'deactivated' : 'activated'}`)
  }

  return (
    <>
      <PageHead description="Staff accounts and roles">
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add staff</Button>
      </PageHead>
      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Name, username or mobile" />
          <Select label="Role" value={role} onChange={setRole} options={[['All', 'All roles'], ...roleOptions]} />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(u) => u.id}
          columns={[
            { header: 'Name', cell: (u) => <Person name={u.name} /> },
            { header: 'Username', cell: (u) => u.username },
            { header: 'Mobile', cell: (u) => u.mobile },
            { header: 'Email', cell: (u) => <span className="text-muted">{u.email || '—'}</span> },
            { header: 'Role', cell: (u) => <span className="whitespace-nowrap">{ROLE_LABEL[u.role]}</span> },
            { header: 'Status', cell: (u) => <StatusBadge status={u.active ? 'Active' : 'Inactive'} /> },
            {
              header: 'Actions', className: 'text-right', cell: (u) => (
                <Actions>
                  <Button size="sm" disabled={u.id === me.id} onClick={() => (u.active ? setToggling(u) : toggle(u))}>{u.active ? 'Deactivate' : 'Activate'}</Button>
                  <IconButton icon={Pencil} label="Edit staff" onClick={() => setEditing(u)} />
                  {canSetPasswords && <IconButton icon={KeyRound} label="Reset password" onClick={() => setResetting(u)} />}
                </Actions>
              ),
            },
          ]}
        />
      </Card>
      {editing && <StaffForm member={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetPassword member={resetting} onClose={() => setResetting(null)} />}
      {toggling && <Confirm danger title={`Deactivate ${toggling.name}?`} message="They will be signed out and unable to log in until reactivated." confirmLabel="Deactivate" onConfirm={() => toggle(toggling)} onClose={() => setToggling(null)} />}
    </>
  )
}
