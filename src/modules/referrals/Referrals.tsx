import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Eye, Pencil, Plus } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, DataTable, DateFilter, Drawer, Field, FormError, IconButton, Info, SearchBox, Select, StatusBadge, Toolbar, Person } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { lookup } from '../../lib/domain'
import { fmtDate, inRange, makeRange, matches } from '../../lib/utils'
import type { DB, ReferringDoctor } from '../../types'

const referredPatientIds = (db: DB, doctorId: string) =>
  new Set([
    ...db.patients.filter((p) => p.referringDoctorId === doctorId).map((p) => p.id),
    ...db.appointments.filter((a) => a.referringDoctorId === doctorId && !a.cancelled).map((a) => a.patientId),
  ])

function DoctorForm({ doctor, onClose }: { doctor?: ReferringDoctor; onClose: () => void }) {
  const { act, toast } = useStore()
  const [f, setF] = useState({
    name: doctor?.name ?? '', speciality: doctor?.speciality ?? '', mobile: doctor?.mobile ?? '',
    clinic: doctor?.clinic ?? '', address: doctor?.address ?? '', active: doctor?.active ?? true,
  })
  const [error, setError] = useState('')
  const submit = async () => {
    if (!f.name.trim() || !f.speciality.trim()) return setError('Doctor name and speciality are required.')
    if (!/^\d{10}$/.test(f.mobile)) return setError('Mobile number must be 10 digits.')
    if (!(await act((api) => api.saveReferringDoctor(f, doctor?.id)))) return
    toast('Referring doctor saved')
    onClose()
  }
  return (
    <Drawer title={doctor ? 'Edit doctor' : 'Add referring doctor'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Save doctor</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Doctor name" required><input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Speciality" required><input className="input" value={f.speciality} onChange={(e) => setF({ ...f, speciality: e.target.value })} /></Field>
        <Field label="Mobile number" required><input className="input" inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Clinic / Hospital name"><input className="input" value={f.clinic} onChange={(e) => setF({ ...f, clinic: e.target.value })} /></Field>
        <Field label="Address"><textarea className="input" rows={3} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (available in booking forms)</label>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Drawer>
  )
}

export default function Referrals() {
  const { db } = useStore()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [editing, setEditing] = useState<ReferringDoctor | 'new' | null>(null)
  const rows = db.doctors.filter((d) => matches(q, d.name, d.speciality, d.mobile, d.clinic) && (status === 'All' || d.active === (status === 'Active')))
  return (
    <>
      <PageHead description="Directory of referring doctors">
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add doctor</Button>
      </PageHead>
      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Name, speciality, mobile or clinic" />
          <Select label="Status" value={status} onChange={setStatus} options={[['All', 'All statuses'], 'Active', 'Inactive']} />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(d) => d.id}
          onRowClick={(d) => navigate(`/referrals/${d.id}`)}
          empty="No doctors found."
          columns={[
            { header: 'Doctor name', cell: (d) => <Person name={d.name} /> },
            { header: 'Speciality', cell: (d) => d.speciality },
            { header: 'Mobile', cell: (d) => d.mobile },
            { header: 'Address', cell: (d) => <div className="min-w-40">{d.clinic}<p className="text-xs text-muted">{d.address}</p></div> },
            { header: 'Referred patients', cell: (d) => referredPatientIds(db, d.id).size },
            { header: 'Status', cell: (d) => <StatusBadge status={d.active ? 'Active' : 'Inactive'} /> },
            {
              header: 'Actions', className: 'text-right', cell: (d) => (
                <Actions>
                  <IconButton icon={Eye} label="View doctor" onClick={() => navigate(`/referrals/${d.id}`)} />
                  <IconButton icon={Pencil} label="Edit doctor" onClick={() => setEditing(d)} />
                </Actions>
              ),
            },
          ]}
        />
      </Card>
      {editing && <DoctorForm doctor={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function ReferralCut({ doctor }: { doctor: ReferringDoctor }) {
  const { db, act, toast } = useStore()
  const user = useUser()
  const [type, setType] = useState(doctor.cut?.type ?? 'percent')
  const [value, setValue] = useState(doctor.cut ? String(doctor.cut.value) : '')
  const [error, setError] = useState('')
  const history = db.audit.filter((a) => a.action === 'Referral cut' && a.detail.startsWith(`${doctor.id}:`))
  const approve = async () => {
    const v = Number(value)
    if (!(v >= 0) || value === '' || (type === 'percent' && v > 100)) return setError('Enter a valid value.')
    setError('')
    if (!(await act((api) => api.setReferralCut(doctor.id, type, v)))) return
    toast('Referral cut approved and logged')
  }
  return (
    <Card title="Refer doctor cut">
      <p className="mb-3 text-xs text-muted">Recorded for reference only. It is not deducted from any bill or payment until the business rules are defined.</p>
      {user.role === 'admin' ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Basis"><select className="input" value={type} onChange={(e) => setType(e.target.value as 'percent' | 'flat')}><option value="percent">Percentage</option><option value="flat">Flat ₹ per referral</option></select></Field>
          <Field label="Value"><input type="number" min={0} className="input w-28" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          <Button variant="primary" onClick={approve}>Approve change</Button>
        </div>
      ) : <p>{doctor.cut ? `${doctor.cut.value}${doctor.cut.type === 'percent' ? '%' : ' ₹ per referral'}` : 'Not configured'}</p>}
      <FormError>{error}</FormError>
      {history.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs">
          {history.map((h) => <li key={h.id}><span className="text-muted">{fmtDate(h.at)} · {lookup(db).userName(h.userId)}:</span> {h.detail.slice(doctor.id.length + 2)}</li>)}
        </ul>
      )}
    </Card>
  )
}

export function ReferralDetail() {
  const { id } = useParams()
  const { db, can } = useStore()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [range, setRange] = useState(() => makeRange('all'))
  const l = lookup(db)
  const doctor = db.doctors.find((d) => d.id === id)
  if (!doctor) return <Card>Doctor not found. <Link className="text-primary" to="/referrals">Back to directory</Link></Card>

  const ids = referredPatientIds(db, doctor.id)
  const patients = db.patients.filter((p) => ids.has(p.id))
  const history = db.appointments.filter((a) => a.referringDoctorId === doctor.id && !a.cancelled && inRange(a.date, range)).sort((a, b) => b.date.localeCompare(a.date))
  const byDate = [...history.reduce((m, a) => m.set(a.date, (m.get(a.date) ?? new Set<string>()).add(a.patientId)), new Map<string, Set<string>>())]

  return (
    <>
      <PageHead title={doctor.name} description={`${doctor.speciality} · ${doctor.clinic}`}>
        <Button icon={ArrowLeft} onClick={() => navigate('/referrals')}>Directory</Button>
        <Button variant="primary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
      </PageHead>
      <Card title="Doctor information">
        <Info cols={3} items={[
          ['Mobile', doctor.mobile], ['Clinic / Hospital', doctor.clinic], ['Address', doctor.address],
          ['Status', <StatusBadge status={doctor.active ? 'Active' : 'Inactive'} />], ['Referred patients', patients.length], ['Total referrals', db.appointments.filter((a) => a.referringDoctorId === doctor.id && !a.cancelled).length],
        ]} />
      </Card>
      <ReferralCut doctor={doctor} />
      <Card title="Referred patients" flush>
        <DataTable rows={patients} rowKey={(p) => p.id} onRowClick={can('patients') ? (p) => navigate(`/patients/${p.id}`) : undefined} empty="No patients referred yet." columns={[
          { header: 'Patient ID', cell: (p) => p.id },
          { header: 'Name', cell: (p) => <span className="font-medium">{p.name}</span> },
          { header: 'Mobile', cell: (p) => p.mobile },
          { header: 'Registered', cell: (p) => fmtDate(p.registeredOn) },
        ]} />
      </Card>
      <DateFilter value={range} onChange={setRange} allowAll />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Referral history" flush className="lg:col-span-2">
          <DataTable rows={history} rowKey={(a) => a.id} empty="No referrals in this period." columns={[
            { header: 'Date', cell: (a) => <span className="whitespace-nowrap">{fmtDate(a.date)}</span> },
            { header: 'Appointment', cell: (a) => a.id },
            { header: 'Patient', cell: (a) => l.patient(a.patientId)?.name },
            { header: 'Reason', cell: (a) => a.reason },
          ]} />
        </Card>
        <Card title="Date-wise patient count" flush>
          <DataTable rows={byDate} rowKey={([d]) => d} empty="No referrals in this period." columns={[
            { header: 'Date', cell: ([d]) => fmtDate(d) },
            { header: 'Patients', className: 'text-right', cell: ([, set]) => set.size },
          ]} />
        </Card>
      </div>
      {editing && <DoctorForm doctor={doctor} onClose={() => setEditing(false)} />}
    </>
  )
}
