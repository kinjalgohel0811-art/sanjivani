import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import { Button, Drawer, Field, FormError, SearchBox } from '../../components/ui'
import { useStore } from '../../store/store'
import { matches, nowStamp, today } from '../../lib/utils'
import type { OpdVisit, Vitals } from '../../types'
import PatientForm from '../patients/PatientForm'

export const emptyVitals = (): Vitals => ({ bp: '', pulse: null, temperature: null, weight: null, height: null, spo2: null })

interface Props {
  appointmentId?: string
  patientId?: string
  visit?: OpdVisit
  onClose: () => void
  onSaved?: (id: string) => void
}

/** Starts or edits an OPD visit. The visit's consultation bill is opened automatically. */
export default function OpdForm({ appointmentId, patientId, visit, onClose, onSaved }: Props) {
  const { db, act, toast } = useStore()
  const doctors = db.users.filter((u) => u.role === 'admin' && u.active)
  const initialPatient = visit?.patientId ?? patientId ?? ''
  const [pid, setPid] = useState(initialPatient)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({
    date: visit?.date ?? today(),
    time: visit?.time ?? nowStamp().slice(11),
    doctorId: visit?.doctorId ?? doctors[0]?.id ?? '',
    consultationFee: visit?.consultationFee ?? db.settings.defaultConsultationFee,
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  const patient = db.patients.find((p) => p.id === pid)
  const found = query.trim() ? db.patients.filter((p) => matches(query, p.name, p.mobile, p.id)).slice(0, 5) : []

  const submit = async () => {
    if (!patient) return setError('Select a patient, or register a new one.')
    if (!f.doctorId) return setError('Assign a doctor.')
    const payload = {
      patientId: patient.id,
      doctorId: f.doctorId,
      appointmentId: visit?.appointmentId ?? appointmentId,
      date: f.date,
      time: f.time,
      chiefComplaint: visit?.chiefComplaint ?? '',
      vitals: visit?.vitals ?? emptyVitals(),
      diagnosis: visit?.diagnosis ?? '',
      notes: visit?.notes ?? '',
      consultationFee: Number(f.consultationFee) || 0,
    }
    const id = visit ? await act((api) => api.saveOpdVisit(visit.id, payload)) : await act((api) => api.startOpdVisit(payload))
    if (!id) return
    toast(visit ? 'OPD visit saved' : `OPD visit started · token ${db.opdVisits.filter((v) => v.date === f.date).length + 1}`)
    onSaved?.(id)
    onClose()
  }

  return (
    <>
      <Drawer
        wide
        title={visit ? `Edit visit ${visit.id}` : 'New OPD visit'}
        subtitle={visit ? undefined : 'A consultation bill is opened automatically'}
        onClose={onClose}
        footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{visit ? 'Save changes' : 'Start visit'}</Button></>}
      >
        <div className="space-y-4">
          <div>
            <p className="mb-1 text-xs font-medium">Patient <span className="text-danger">*</span></p>
            {patient ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-page px-3 py-2">
                <div>
                  <p className="font-medium">{patient.name}</p>
                  <p className="text-xs text-muted">{patient.id} · {patient.age} yrs · {patient.gender} · {patient.mobile}</p>
                </div>
                {!visit && <Button size="sm" onClick={() => setPid('')}>Change</Button>}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <div className="min-w-56 flex-1">
                  <SearchBox value={query} onChange={setQuery} placeholder="Search name, mobile or ID" />
                  {query.trim() && (
                    <div className="mt-1 rounded-md border border-line">
                      {found.map((p) => (
                        <button key={p.id} type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-page" onClick={() => { setPid(p.id); setQuery('') }}>
                          <span className="font-medium">{p.name}</span><span className="text-xs text-muted">{p.id} · {p.mobile}</span>
                        </button>
                      ))}
                      {!found.length && <p className="px-3 py-2 text-xs text-muted">No match. Register as a new patient.</p>}
                    </div>
                  )}
                </div>
                <Button icon={UserPlus} onClick={() => setAdding(true)}>New patient</Button>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Visit date" required><input type="date" className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
            <Field label="Time" required><input type="time" className="input" value={f.time} onChange={(e) => set({ time: e.target.value })} /></Field>
            <Field label="Doctor" required>
              <select className="input" value={f.doctorId} onChange={(e) => set({ doctorId: e.target.value })}>
                {doctors.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
            <Field label="Consultation fee (₹)"><input type="number" min={0} className="input" value={f.consultationFee} onChange={(e) => set({ consultationFee: Math.max(0, Number(e.target.value)) })} /></Field>
            <p className="rounded-lg bg-primary-soft px-3 py-2 text-xs text-primary sm:col-span-2">
              Clinical details (complaints, diagnosis and advice) are handwritten by the doctor on the visit's Case Sheet.
            </p>
          </div>

          <FormError>{error}</FormError>
        </div>
      </Drawer>
      {adding && <PatientForm initialName={query.trim()} onClose={() => setAdding(false)} onSaved={(id) => { setPid(id); setQuery('') }} />}
    </>
  )
}
