import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BedDouble, Plus, Settings, UserPlus } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, DataTable, Drawer, Field, FormError, SearchBox, Segmented, Select, Stat, StatusBadge, Toolbar, Person } from '../../components/ui'
import { useStore } from '../../store/store'
import { bedOccupancy, lookup } from '../../lib/domain'
import { fmtDateTime, matches, money, nowStamp } from '../../lib/utils'
import type { Bed, Ward, WardType } from '../../types'
import PatientForm from '../patients/PatientForm'

const WARD_TYPES: WardType[] = ['General', 'Private', 'Semi-Private', 'ICU']

function AdmitForm({ patientId, bedId, onClose }: { patientId?: string; bedId?: string; onClose: () => void }) {
  const { db, act, toast } = useStore()
  const doctors = db.users.filter((u) => u.role === 'admin' && u.active)
  const takenBeds = new Set(db.admissions.filter((a) => a.status === 'Admitted').map((a) => a.bedId))
  const freeBeds = db.beds.filter((b) => b.active && !takenBeds.has(b.id))
  const [pid, setPid] = useState(patientId ?? '')
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const bed0 = db.beds.find((b) => b.id === bedId)
  const [f, setF] = useState({
    bedId: bed0?.id ?? freeBeds[0]?.id ?? '',
    doctorId: doctors[0]?.id ?? '',
    admittedAt: nowStamp(),
    diagnosis: '',
    notes: '',
    mediclaim: false,
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const patient = db.patients.find((p) => p.id === pid)
  const found = query.trim() ? db.patients.filter((p) => matches(query, p.name, p.mobile, p.id)).slice(0, 5) : []
  const bed = db.beds.find((b) => b.id === f.bedId)

  const submit = async () => {
    if (!patient) return setError('Select a patient.')
    if (!bed) return setError('Select a free bed.')
    if (!f.diagnosis.trim()) return setError('Enter the admitting diagnosis.')
    const id = await act((api) => api.saveAdmission({ patientId: patient.id, bedId: bed.id, doctorId: f.doctorId, admittedAt: f.admittedAt, diagnosis: f.diagnosis.trim(), notes: f.notes, dailyCharge: bed.dailyCharge, mediclaim: f.mediclaim }))
    if (!id) return
    toast(`Patient admitted · ${id}`)
    onClose()
  }

  return (
    <>
      <Drawer
        wide
        title="Admit patient"
        subtitle="An IPD bill is opened automatically; room charges accrue daily"
        onClose={onClose}
        footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Admit patient</Button></>}
      >
        <div className="space-y-4">
          <div>
            <p className="mb-1 text-xs font-medium">Patient <span className="text-danger">*</span></p>
            {patient ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-page px-3 py-2">
                <div><p className="font-medium">{patient.name}</p><p className="text-xs text-muted">{patient.id} · {patient.age} yrs · {patient.gender}</p></div>
                <Button size="sm" onClick={() => setPid('')}>Change</Button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <div className="min-w-56 flex-1">
                  <SearchBox value={query} onChange={setQuery} placeholder="Search name, mobile or ID" />
                  {query.trim() && (
                    <div className="mt-1 rounded-md border border-line">
                      {found.map((p) => <button key={p.id} type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-page" onClick={() => { setPid(p.id); setQuery('') }}><span className="font-medium">{p.name}</span><span className="text-xs text-muted">{p.id}</span></button>)}
                      {!found.length && <p className="px-3 py-2 text-xs text-muted">No match. Register as a new patient.</p>}
                    </div>
                  )}
                </div>
                <Button icon={UserPlus} onClick={() => setAdding(true)}>New patient</Button>
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Bed" required hint={bed ? `${money(bed.dailyCharge)} per day` : 'No free beds available'}>
              <select className="input" value={f.bedId} onChange={(e) => set({ bedId: e.target.value })}>
                {!freeBeds.length && <option value="">No free beds</option>}
                {freeBeds.map((b) => {
                  const w = db.wards.find((x) => x.id === b.wardId)
                  return <option key={b.id} value={b.id}>{b.code} — {w?.name ?? ''}</option>
                })}
              </select>
            </Field>
            <Field label="Attending doctor" required>
              <select className="input" value={f.doctorId} onChange={(e) => set({ doctorId: e.target.value })}>
                {doctors.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
            <Field label="Admitted at" required><input type="datetime-local" className="input" value={f.admittedAt} onChange={(e) => set({ admittedAt: e.target.value })} /></Field>
            <Field label="Diagnosis" required className="sm:col-span-2"><input className="input" value={f.diagnosis} onChange={(e) => set({ diagnosis: e.target.value })} placeholder="e.g. Community acquired pneumonia" /></Field>
            <Field label="Notes" className="sm:col-span-2"><textarea rows={2} className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
            <Field label="Mediclaim" className="sm:col-span-2">
              <Segmented options={[['yes', 'YES'], ['no', 'NO']]} value={f.mediclaim ? 'yes' : 'no'} onChange={(k) => set({ mediclaim: k === 'yes' })} />
            </Field>
          </div>
          <FormError>{error}</FormError>
        </div>
      </Drawer>
      {adding && <PatientForm initialName={query.trim()} onClose={() => setAdding(false)} onSaved={(id) => { setPid(id); setQuery('') }} />}
    </>
  )
}

function BedsDrawer({ onClose }: { onClose: () => void }) {
  const { db, act, toast } = useStore()
  const [ward, setWard] = useState({ name: '', type: 'General' as WardType, floor: '' })
  const [bed, setBed] = useState({ wardId: db.wards[0]?.id ?? '', code: '', dailyCharge: 800 })
  const addWard = async () => {
    if (!ward.name.trim()) return toast('Enter a ward name', 'error')
    if (await act((api) => api.saveWard({ ...ward, name: ward.name.trim(), active: true }))) { toast('Ward added'); setWard({ name: '', type: 'General', floor: '' }) }
  }
  const addBed = async () => {
    if (!bed.code.trim() || !bed.wardId) return toast('Enter bed code and ward', 'error')
    if (await act((api) => api.saveBed({ ...bed, code: bed.code.trim(), active: true }))) { toast('Bed added'); setBed({ ...bed, code: '' }) }
  }
  return (
    <Drawer title="Wards & beds" onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-5">
        <div className="space-y-2">
          <h3 className="font-semibold">Add ward</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Name"><input className="input" value={ward.name} onChange={(e) => setWard({ ...ward, name: e.target.value })} /></Field>
            <Field label="Type"><select className="input" value={ward.type} onChange={(e) => setWard({ ...ward, type: e.target.value as WardType })}>{WARD_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Floor"><input className="input" value={ward.floor} onChange={(e) => setWard({ ...ward, floor: e.target.value })} /></Field>
          </div>
          <Button variant="primary" icon={Plus} onClick={addWard}>Add ward</Button>
        </div>
        <div className="space-y-2 border-t border-line pt-4">
          <h3 className="font-semibold">Add bed</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="Ward"><select className="input" value={bed.wardId} onChange={(e) => setBed({ ...bed, wardId: e.target.value })}>{db.wards.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Field>
            <Field label="Bed code"><input className="input" value={bed.code} onChange={(e) => setBed({ ...bed, code: e.target.value })} placeholder="GEN-05" /></Field>
            <Field label="Daily charge (₹)"><input type="number" min={0} className="input" value={bed.dailyCharge} onChange={(e) => setBed({ ...bed, dailyCharge: Math.max(0, Number(e.target.value)) })} /></Field>
          </div>
          <Button variant="primary" icon={Plus} onClick={addBed}>Add bed</Button>
        </div>
        <div className="border-t border-line pt-4">
          <h3 className="mb-2 font-semibold">Current beds</h3>
          <ul className="space-y-1 text-sm">
            {db.wards.map((w) => (
              <li key={w.id}>
                <p className="font-medium">{w.name} <span className="text-xs text-muted">({w.type}, {w.floor || '—'})</span></p>
                <p className="text-xs text-muted">{db.beds.filter((b) => b.wardId === w.id).map((b) => b.code).join(', ') || 'No beds'}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Drawer>
  )
}

export default function Ipd() {
  const { db } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('Admitted')
  const [admitting, setAdmitting] = useState(false)
  const [admitBed, setAdmitBed] = useState<string | undefined>()
  const [beds, setBeds] = useState(false)

  const occ = bedOccupancy(db)
  const occupiedBed = new Map(db.admissions.filter((a) => a.status === 'Admitted').map((a) => [a.bedId, a]))

  const rows = db.admissions
    .filter((a) => status === 'All' || a.status === status)
    .filter((a) => matches(q, a.id, a.patientId, l.patient(a.patientId)?.name, l.bed(a.bedId)?.code, a.diagnosis))
    .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt))

  return (
    <>
      <PageHead description="Wards, beds and admissions">
        <Button icon={Settings} onClick={() => setBeds(true)}>Wards & beds</Button>
        <Button variant="primary" icon={Plus} onClick={() => { setAdmitBed(undefined); setAdmitting(true) }}>Admit patient</Button>
      </PageHead>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={BedDouble} label="Total beds" value={occ.total} />
        <Stat icon={BedDouble} accent="blue" label="Occupied" value={occ.occupied} />
        <Stat icon={BedDouble} accent="green" label="Free" value={occ.free} />
      </div>

      <Card title="Bed map" flush>
        <div className="space-y-4 p-4">
          {db.wards.map((w: Ward) => (
            <div key={w.id}>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{w.name} · {w.type}</p>
              <div className="flex flex-wrap gap-2">
                {db.beds.filter((b) => b.wardId === w.id).map((b: Bed) => {
                  const a = occupiedBed.get(b.id)
                  return (
                    <button
                      key={b.id}
                      onClick={() => (a ? navigate(`/ipd/${a.id}`) : (setAdmitBed(b.id), setAdmitting(true)))}
                      className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${a ? 'border-primary/30 bg-primary-soft hover:border-primary' : 'border-line bg-white hover:border-primary'}`}
                    >
                      <span className="block font-semibold">{b.code}</span>
                      <span className="text-muted">{a ? l.patient(a.patientId)?.name : `${money(b.dailyCharge)}/day`}</span>
                    </button>
                  )
                })}
                {!db.beds.some((b) => b.wardId === w.id) && <span className="text-xs text-muted">No beds</span>}
              </div>
            </div>
          ))}
          {!db.wards.length && <p className="text-sm text-muted">No wards yet. Add one under "Wards & beds".</p>}
        </div>
      </Card>

      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Patient, admission, bed or diagnosis" />
          <Select label="Status" value={status} onChange={setStatus} options={[['Admitted', 'Currently admitted'], ['Discharged', 'Discharged'], ['All', 'All']]} />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(a) => a.id}
          onRowClick={(a) => navigate(`/ipd/${a.id}`)}
          empty="No admissions for this selection."
          columns={[
            { header: 'Admission', cell: (a) => <span className="whitespace-nowrap font-medium">{a.id}</span> },
            { header: 'Patient', cell: (a) => <Person name={l.patient(a.patientId)?.name} sub={a.patientId} /> },
            { header: 'Bed', cell: (a) => <span className="whitespace-nowrap">{l.bed(a.bedId)?.code ?? '—'} · {l.ward(l.bed(a.bedId)?.wardId)?.name ?? '—'}</span> },
            { header: 'Admitted', cell: (a) => <span className="whitespace-nowrap">{fmtDateTime(a.admittedAt)}</span> },
            { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
          ]}
        />
      </Card>

      {admitting && <AdmitForm bedId={admitBed} onClose={() => setAdmitting(false)} />}
      {beds && <BedsDrawer onClose={() => setBeds(false)} />}
    </>
  )
}
