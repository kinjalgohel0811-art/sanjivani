import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, FileSignature, FileText, Play, Save, Wallet } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, Field, Info, StatusBadge } from '../../components/ui'
import FollowUpCard from '../../components/FollowUpCard'
import { useStore } from '../../store/store'
import { billTotals, lookup } from '../../lib/domain'
import { fmtDate, fmtTime, money } from '../../lib/utils'
import type { Vitals } from '../../types'

const toNum = (s: string) => (s.trim() === '' ? null : Number(s))
const fromNum = (n: number | null) => (n === null ? '' : String(n))

export default function OpdVisitDetail() {
  const { id } = useParams()
  const { db, act, toast, canClinical } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const visit = db.opdVisits.find((v) => v.id === id)

  const [f, setF] = useState(() => ({
    chiefComplaint: visit?.chiefComplaint ?? '',
    diagnosis: visit?.diagnosis ?? '',
    notes: visit?.notes ?? '',
    consultationFee: visit?.consultationFee ?? 0,
    bp: visit?.vitals.bp ?? '',
    pulse: fromNum(visit?.vitals.pulse ?? null),
    temperature: fromNum(visit?.vitals.temperature ?? null),
    weight: fromNum(visit?.vitals.weight ?? null),
    height: fromNum(visit?.vitals.height ?? null),
    spo2: fromNum(visit?.vitals.spo2 ?? null),
  }))
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))

  if (!visit) return <Card>Visit not found. <Link className="text-primary" to="/opd">Back to OPD</Link></Card>

  const patient = l.patient(visit.patientId)
  const bill = l.billForOpd(visit.id)
  const t = bill ? billTotals(db, bill) : null

  const save = async () => {
    const vitals: Vitals = canClinical
      ? { bp: f.bp, pulse: toNum(f.pulse), temperature: toNum(f.temperature), weight: toNum(f.weight), height: toNum(f.height), spo2: toNum(f.spo2) }
      : visit.vitals
    const payload = {
      patientId: visit.patientId, doctorId: visit.doctorId, appointmentId: visit.appointmentId,
      date: visit.date, time: visit.time,
      chiefComplaint: canClinical ? f.chiefComplaint.trim() : visit.chiefComplaint,
      vitals,
      diagnosis: canClinical ? f.diagnosis.trim() : visit.diagnosis,
      notes: canClinical ? f.notes : visit.notes,
      consultationFee: Number(f.consultationFee) || 0,
    }
    if (await act((api) => api.saveOpdVisit(visit.id, payload))) toast('Visit saved')
  }

  const advance = async () => {
    const next = visit.status === 'Waiting' ? 'In Consultation' : visit.status === 'In Consultation' ? 'Completed' : null
    if (!next) return
    if (await act((api) => api.setOpdStatus(visit.id, next))) toast(`${visit.id} → ${next}`)
  }

  return (
    <>
      <PageHead title={`OPD · Token #${visit.token}`} description={`${patient?.name ?? '—'} · ${fmtDate(visit.date)}, ${fmtTime(visit.time)}`}>
        <Button icon={ArrowLeft} onClick={() => navigate('/opd')}>OPD</Button>
        {canClinical && <Button icon={FileText} onClick={() => navigate(`/opd/${visit.id}/case-sheet`)}>Case Sheet</Button>}
        {canClinical && <Button icon={FileSignature} onClick={() => navigate(`/opd/${visit.id}/prescription`)}>Prescription</Button>}
        {visit.status !== 'Completed' && visit.status !== 'Cancelled' && <Button icon={visit.status === 'Waiting' ? Play : Check} onClick={advance}>{visit.status === 'Waiting' ? 'Start consultation' : 'Complete visit'}</Button>}
        <Button variant="primary" icon={Save} onClick={save}>Save</Button>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Consultation" action={<StatusBadge status={visit.status} />}>
            <div className="space-y-3">
              {!canClinical && (
                <p className="rounded-lg bg-primary-soft px-3 py-2 text-xs text-primary">
                  Only the doctor can edit clinical details. These fields are shown read-only; the consultation fee stays editable.
                </p>
              )}
              <Field label="Chief complaint" required><textarea rows={2} className="input" value={f.chiefComplaint} onChange={(e) => set({ chiefComplaint: e.target.value })} disabled={!canClinical} /></Field>
              <Field label="Diagnosis"><textarea rows={2} className="input" value={f.diagnosis} onChange={(e) => set({ diagnosis: e.target.value })} disabled={!canClinical} /></Field>
              <Field label="Notes / advice"><textarea rows={3} className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} disabled={!canClinical} /></Field>
            </div>
          </Card>
          <Card title="Vitals">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Blood pressure"><input className="input" value={f.bp} onChange={(e) => set({ bp: e.target.value })} placeholder="120/80" disabled={!canClinical} /></Field>
              <Field label="Pulse (bpm)"><input type="number" className="input" value={f.pulse} onChange={(e) => set({ pulse: e.target.value })} disabled={!canClinical} /></Field>
              <Field label="Temperature (°F)"><input type="number" className="input" value={f.temperature} onChange={(e) => set({ temperature: e.target.value })} disabled={!canClinical} /></Field>
              <Field label="Weight (kg)"><input type="number" className="input" value={f.weight} onChange={(e) => set({ weight: e.target.value })} disabled={!canClinical} /></Field>
              <Field label="Height (cm)"><input type="number" className="input" value={f.height} onChange={(e) => set({ height: e.target.value })} disabled={!canClinical} /></Field>
              <Field label="SpO₂ (%)"><input type="number" className="input" value={f.spo2} onChange={(e) => set({ spo2: e.target.value })} disabled={!canClinical} /></Field>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Patient">
            <Info cols={2} items={[
              ['Name', patient ? <Link className="text-primary" to={`/patients/${patient.id}`}>{patient.name}</Link> : '—'],
              ['Patient ID', visit.patientId],
              ['Age / Gender', patient ? `${patient.age} yrs · ${patient.gender}` : '—'],
              ['Mobile', patient?.mobile ?? '—'],
              ['Referred by', l.doctorName(patient?.referringDoctorId)],
              ['Consultation fee', <input type="number" min={0} className="input h-8 w-28" value={f.consultationFee} onChange={(e) => set({ consultationFee: Math.max(0, Number(e.target.value)) })} />],
            ]} />
          </Card>
          <FollowUpCard source="OPD" id={visit.id} date={visit.followUpDate} />
          {bill && t && (
            <Card title="Consultation bill" action={<StatusBadge status={t.state} />}>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Total</dt><dd>{money(t.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Received</dt><dd className="text-success">{money(t.received)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>Outstanding</dt><dd className={t.outstanding > 0 ? 'text-danger' : ''}>{money(t.outstanding)}</dd></div>
              </dl>
              <div className="mt-3 flex gap-2">
                <Button size="sm" icon={Wallet} onClick={() => navigate(`/billing/${bill.id}`)}>Open bill</Button>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
