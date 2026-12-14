import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BedDouble, FileSignature, FileText, LogOut, Save, Wallet } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, Confirm, Field, Info, Modal, Segmented, StatusBadge } from '../../components/ui'
import FollowUpCard from '../../components/FollowUpCard'
import { useStore } from '../../store/store'
import { admissionDays, bedCharges, billTotals, lookup } from '../../lib/domain'
import { fmtDateTime, money } from '../../lib/utils'

export default function AdmissionDetail() {
  const { id } = useParams()
  const { db, act, toast, canClinical } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const admission = db.admissions.find((a) => a.id === id)

  const [f, setF] = useState(() => ({ diagnosis: admission?.diagnosis ?? '', notes: admission?.notes ?? '', mediclaim: admission?.mediclaim ?? false }))
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const [discharging, setDischarging] = useState(false)
  const [newBed, setNewBed] = useState<string | null>(null)

  if (!admission) return <Card>Admission not found. <Link className="text-primary" to="/ipd">Back to IPD</Link></Card>

  const patient = l.patient(admission.patientId)
  const bed = l.bed(admission.bedId)
  const ward = l.ward(bed?.wardId)
  const bill = l.billForAdmission(admission.id)
  const t = bill ? billTotals(db, bill) : null
  const days = admissionDays(admission)
  const roomLines = bedCharges(admission)
  const taken = new Set(db.admissions.filter((a) => a.status === 'Admitted').map((a) => a.bedId))
  const freeBeds = db.beds.filter((b) => b.active && !taken.has(b.id))

  const save = async () => {
    const payload = {
      id: admission.id, patientId: admission.patientId, bedId: admission.bedId, doctorId: admission.doctorId,
      admittedAt: admission.admittedAt, diagnosis: f.diagnosis.trim(), notes: f.notes, dailyCharge: admission.dailyCharge,
      mediclaim: f.mediclaim,
    }
    if (await act((api) => api.saveAdmission(payload))) toast('Admission saved')
  }

  const changeBed = async () => {
    const next = l.bed(newBed ?? '')
    if (!next) return
    const payload = {
      id: admission.id, patientId: admission.patientId, bedId: next.id, doctorId: admission.doctorId,
      admittedAt: admission.admittedAt, diagnosis: admission.diagnosis, notes: admission.notes, dailyCharge: next.dailyCharge,
      mediclaim: admission.mediclaim,
    }
    if (!(await act((api) => api.saveAdmission(payload)))) return
    setNewBed(null)
    toast(`Moved to ${next.code}`)
  }

  const discharge = async () => {
    if (await act((api) => api.dischargeAdmission(admission.id))) toast(`Discharged after ${days} day(s)`)
  }

  return (
    <>
      <PageHead title={admission.id} description={`${patient?.name ?? '—'} · ${bed?.code ?? '—'}${ward ? ` · ${ward.name}` : ''}`}>
        <Button icon={ArrowLeft} onClick={() => navigate('/ipd')}>IPD</Button>
        {canClinical && <Button icon={FileSignature} onClick={() => navigate(`/ipd/${admission.id}/prescription`)}>Prescription</Button>}
        {canClinical && <Button icon={FileText} onClick={() => navigate(`/ipd/${admission.id}/discharge-summary`)}>Discharge Summary</Button>}
        {admission.status === 'Admitted' && <Button icon={BedDouble} disabled={!freeBeds.length} onClick={() => setNewBed(freeBeds[0].id)}>Change bed</Button>}
        {admission.status === 'Admitted' && <Button icon={LogOut} onClick={() => setDischarging(true)}>Discharge</Button>}
        <Button variant="primary" icon={Save} onClick={save}>Save</Button>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Admission" action={<StatusBadge status={admission.status} />}>
            <Info cols={3} items={[
              ['Patient', patient ? <Link className="text-primary" to={`/patients/${patient.id}`}>{patient.name}</Link> : '—'],
              ['Patient ID', admission.patientId],
              ['Age / Gender', patient ? `${patient.age} yrs · ${patient.gender}` : '—'],
              ['Attending doctor', l.userName(admission.doctorId)],
              ['Bed', bed ? `${bed.code} · ${ward?.name ?? ''}` : '—'],
              ['Daily charge', money(admission.dailyCharge)],
              ['Admitted', fmtDateTime(admission.admittedAt)],
              ['Discharged', admission.dischargedAt ? fmtDateTime(admission.dischargedAt) : 'Staying'],
              ['Days', days],
              ['Mediclaim', f.mediclaim ? 'YES' : 'NO'],
            ]} />
            <div className="mt-4 max-w-40">
              <Field label="Mediclaim">
                <Segmented options={[['yes', 'YES'], ['no', 'NO']]} value={f.mediclaim ? 'yes' : 'no'} onChange={(k) => set({ mediclaim: k === 'yes' })} />
              </Field>
            </div>
          </Card>
          <Card title="Clinical notes">
            <div className="space-y-3">
              <Field label="Diagnosis"><textarea rows={2} className="input" value={f.diagnosis} onChange={(e) => set({ diagnosis: e.target.value })} /></Field>
              <Field label="Notes"><textarea rows={3} className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <FollowUpCard source="IPD" id={admission.id} date={admission.followUpDate} />
          <Card title="Room charges">
            <dl className="space-y-2 text-sm">
              {roomLines.map((r, i) => (
                <div key={i} className="flex justify-between"><dt className="text-muted">{money(r.rate)} × {r.days} day(s)</dt><dd>{money(r.rate * r.days)}</dd></div>
              ))}
              <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Accrued so far</dt><dd>{money(roomLines.reduce((n, r) => n + r.rate * r.days, 0))}</dd></div>
              <p className="text-xs text-muted">{admission.status === 'Admitted' ? 'Room charges keep accruing until discharge.' : 'Frozen at discharge.'}</p>
            </dl>
          </Card>
          {bill && t && (
            <Card title="IPD bill" action={<StatusBadge status={t.state} />}>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Charges</dt><dd>{money(t.items)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Room</dt><dd>{money(t.bed)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Total</dt><dd>{money(t.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Received</dt><dd className="text-success">{money(t.received)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>Outstanding</dt><dd className={t.outstanding > 0 ? 'text-danger' : ''}>{money(t.outstanding)}</dd></div>
              </dl>
              <Button size="sm" icon={Wallet} className="mt-3" onClick={() => navigate(`/billing/${bill.id}`)}>Open bill</Button>
            </Card>
          )}
        </div>
      </div>

      {newBed !== null && (
        <Modal title="Change bed" subtitle="The new daily rate applies from today. Earlier days keep the old rate." onClose={() => setNewBed(null)}
          footer={<><Button onClick={() => setNewBed(null)}>Cancel</Button><Button variant="primary" onClick={changeBed}>Move patient</Button></>}>
          <Field label="New bed">
            <select className="input" value={newBed} onChange={(e) => setNewBed(e.target.value)}>
              {freeBeds.map((b) => <option key={b.id} value={b.id}>{b.code} · {l.ward(b.wardId)?.name} · {money(b.dailyCharge)}/day</option>)}
            </select>
          </Field>
        </Modal>
      )}
      {discharging && (
        <Confirm
          danger
          title={`Discharge ${admission.id}?`}
          message={`Room charges will stop and the stay will be logged as ${days} day(s).`}
          confirmLabel="Discharge patient"
          onConfirm={discharge}
          onClose={() => setDischarging(false)}
        />
      )}
    </>
  )
}
