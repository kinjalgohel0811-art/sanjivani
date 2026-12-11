import { useState } from 'react'
import { Button, Drawer, Field, FormError } from '../../components/ui'
import { useStore, isRemote } from '../../store/store'
import { ageFromDob, today } from '../../lib/utils'
import type { BloodGroup, Gender, Patient } from '../../types'

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

export default function PatientForm({ patient, initialName = '', onClose, onSaved }: { patient?: Patient; initialName?: string; onClose: () => void; onSaved?: (id: string) => void }) {
  const { db, act, toast } = useStore()
  const isPhone = /^\d+$/.test(initialName)
  const [f, setF] = useState({
    name: patient?.name ?? (isPhone ? '' : initialName),
    age: patient ? String(patient.age) : '',
    dob: patient?.dob ?? '',
    gender: patient?.gender ?? ('Male' as Gender),
    mobile: patient?.mobile ?? (isPhone ? initialName : ''),
    address: patient?.address ?? '',
    bloodGroup: patient?.bloodGroup ?? ('' as BloodGroup | ''),
    allergies: patient?.allergies ?? '',
    emergencyContact: patient?.emergencyContact ?? '',
    referringDoctorId: patient?.referringDoctorId ?? '',
    registeredOn: patient?.registeredOn ?? today(),
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const sameMobile = db.patients.find((p) => p.mobile === f.mobile && p.id !== patient?.id)

  const submit = async () => {
    const age = f.dob ? ageFromDob(f.dob) : Number(f.age)
    if (!f.name.trim()) return setError('Enter the patient name.')
    if (!f.dob && (f.age === '' || !Number.isInteger(age) || age < 0 || age > 120)) return setError('Enter a valid age or date of birth.')
    if (!/^\d{10}$/.test(f.mobile)) return setError('Mobile number must be 10 digits.')
    const id = await act((api) => api.savePatient({ ...f, id: patient?.id, name: f.name.trim(), age, dob: f.dob || undefined, bloodGroup: f.bloodGroup || undefined }))
    if (!id) return
    toast(patient ? 'Patient updated' : `Patient registered as ${id}`)
    onSaved?.(id)
    onClose()
  }

  return (
    <Drawer
      title={patient ? 'Edit patient' : 'Register patient'}
      subtitle={patient ? patient.id : isRemote ? 'A patient ID is assigned on save' : `Patient ID will be PT-${db.seq.patient + 1}`}
      onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{patient ? 'Save changes' : 'Register patient'}</Button></>}
    >
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Patient name" required className="col-span-2"><input className="input" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Mobile number" required className="col-span-2" hint={sameMobile ? `Note: ${sameMobile.name} (${sameMobile.id}) uses this number.` : undefined}>
          <input className="input" inputMode="numeric" maxLength={10} value={f.mobile} onChange={(e) => set({ mobile: e.target.value.replace(/\D/g, '') })} />
        </Field>
        <Field label="Age (years)" required><input className="input" type="number" min={0} max={120} value={f.dob ? ageFromDob(f.dob) : f.age} disabled={!!f.dob} onChange={(e) => set({ age: e.target.value })} /></Field>
        <Field label="Date of birth" hint="Optional; sets age"><input className="input" type="date" max={today()} value={f.dob} onChange={(e) => set({ dob: e.target.value })} /></Field>
        <Field label="Gender" required>
          <select className="input" value={f.gender} onChange={(e) => set({ gender: e.target.value as Gender })}>
            <option>Male</option><option>Female</option><option>Other</option>
          </select>
        </Field>
        <Field label="Blood group">
          <select className="input" value={f.bloodGroup} onChange={(e) => set({ bloodGroup: e.target.value as BloodGroup | '' })}>
            <option value="">Unknown</option>
            {BLOOD_GROUPS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </Field>
        <Field label="Registration date"><input className="input" type="date" max={today()} value={f.registeredOn} onChange={(e) => set({ registeredOn: e.target.value })} /></Field>
        <Field label="Referring doctor">
          <select className="input" value={f.referringDoctorId} onChange={(e) => set({ referringDoctorId: e.target.value })}>
            <option value="">Self / Walk-in</option>
            {db.doctors.filter((d) => d.active || d.id === f.referringDoctorId).map((d) => <option key={d.id} value={d.id}>{d.name} — {d.speciality}</option>)}
          </select>
        </Field>
        <Field label="Allergies" className="col-span-2" hint="Known drug or food allergies"><input className="input" value={f.allergies} onChange={(e) => set({ allergies: e.target.value })} placeholder="e.g. Penicillin" /></Field>
        <Field label="Emergency contact" hint="Name and mobile"><input className="input" value={f.emergencyContact} onChange={(e) => set({ emergencyContact: e.target.value })} placeholder="e.g. Ramesh Patel · 98250 11201" /></Field>
        <Field label="Address" className="col-span-2"><textarea className="input" rows={3} value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
        <div className="col-span-2"><FormError>{error}</FormError></div>
        <button type="submit" hidden />
      </form>
    </Drawer>
  )
}
