import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import { Button, Drawer, Field, FormError, SearchBox } from '../../components/ui'
import { useStore } from '../../store/store'
import { matches, nowStamp, today } from '../../lib/utils'
import type { Appointment } from '../../types'
import PatientForm from '../patients/PatientForm'

interface Props {
  appointment?: Appointment
  patientId?: string
  date?: string
  onClose: () => void
}

export default function AppointmentForm({ appointment, patientId, date, onClose }: Props) {
  const { db, act, toast } = useStore()
  const doctors = db.users.filter((u) => u.role === 'admin' && u.active)
  const initialPatient = appointment?.patientId ?? patientId ?? ''
  const refFor = (id: string) => db.patients.find((p) => p.id === id)?.referringDoctorId ?? ''

  const [pid, setPid] = useState(initialPatient)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({
    date: appointment?.date ?? date ?? today(),
    time: appointment?.time ?? nowStamp().slice(11),
    doctorId: appointment?.doctorId ?? doctors[0]?.id ?? '',
    referringDoctorId: appointment?.referringDoctorId ?? refFor(initialPatient),
    reason: appointment?.reason ?? '',
    notes: appointment?.notes ?? '',
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  const patient = db.patients.find((p) => p.id === pid)
  const found = query.trim() ? db.patients.filter((p) => matches(query, p.name, p.mobile, p.id)).slice(0, 5) : []
  const pick = (id: string) => { setPid(id); setQuery(''); set({ referringDoctorId: refFor(id) }) }

  const submit = async () => {
    if (!patient) return setError('Select a patient, or register a new one.')
    if (!f.date || !f.time) return setError('Choose the appointment date and time.')
    if (!f.doctorId) return setError('Assign a doctor.')
    if (!f.reason.trim()) return setError('Enter the reason for the visit.')
    const saved = await act((api) => api.saveAppointment({ ...f, id: appointment?.id, patientId: patient.id, status: appointment?.status ?? 'Booked' }))
    if (!saved) return
    toast(appointment ? `Appointment ${saved} updated` : `Appointment ${saved} booked`)
    onClose()
  }

  return (
    <>
      <Drawer
        wide
        title={appointment ? `Edit appointment ${appointment.id}` : 'New appointment'}
        subtitle="Booked appointments can be checked in from the list"
        onClose={onClose}
        footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{appointment ? 'Save changes' : 'Book appointment'}</Button></>}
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
                {!appointment && <Button size="sm" onClick={() => setPid('')}>Change</Button>}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <div className="min-w-56 flex-1">
                  <SearchBox value={query} onChange={setQuery} placeholder="Search name, mobile or ID" />
                  {query.trim() && (
                    <div className="mt-1 rounded-md border border-line">
                      {found.map((p) => (
                        <button key={p.id} type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-page" onClick={() => pick(p.id)}>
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
            <Field label="Appointment date" required><input type="date" className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
            <Field label="Appointment time" required><input type="time" className="input" value={f.time} onChange={(e) => set({ time: e.target.value })} /></Field>
            <Field label="Doctor" required>
              <select className="input" value={f.doctorId} onChange={(e) => set({ doctorId: e.target.value })}>
                {doctors.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </Field>
            <Field label="Referring doctor">
              <select className="input" value={f.referringDoctorId} onChange={(e) => set({ referringDoctorId: e.target.value })}>
                <option value="">Self / Walk-in</option>
                {db.doctors.filter((d) => d.active || d.id === f.referringDoctorId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Reason for visit" required className="sm:col-span-2"><input className="input" value={f.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="e.g. Fever and body ache" /></Field>
            <Field label="Notes" className="sm:col-span-2"><textarea rows={2} className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </div>

          <FormError>{error}</FormError>
        </div>
      </Drawer>
      {adding && <PatientForm initialName={query.trim()} onClose={() => setAdding(false)} onSaved={(id) => { setPid(id); setQuery('') }} />}
    </>
  )
}
