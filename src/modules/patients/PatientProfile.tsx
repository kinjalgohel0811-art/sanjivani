import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Award, CalendarPlus, Pencil, Wallet } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Badge, Button, Card, DataTable, Info, Stat, StatusBadge, Tabs } from '../../components/ui'
import { useStore } from '../../store/store'
import { accruedBedCharge, admissionDays, billTotals, docKind, lookup } from '../../lib/domain'
import { fmtDate, fmtTime, money, sum } from '../../lib/utils'
import PatientForm from './PatientForm'
import AppointmentForm from '../appointments/AppointmentForm'
import PaymentForm from '../payments/PaymentForm'
import PrescriptionEditor from '../prescriptions/PrescriptionEditor'

type Tab = 'overview' | 'visits' | 'admissions' | 'bills' | 'prescriptions'

export default function PatientProfile() {
  const { id } = useParams()
  const { db, can, canClinical } = useStore()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('overview')
  const [editing, setEditing] = useState(false)
  const [booking, setBooking] = useState(false)
  const [paying, setPaying] = useState(false)

  const l = lookup(db)
  const p = l.patient(id)
  if (!p) return <Card>Patient not found. <Link className="text-primary" to="/patients">Back to patients</Link></Card>

  const appts = db.appointments.filter((a) => a.patientId === p.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  const visits = db.opdVisits.filter((v) => v.patientId === p.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  const admissions = db.admissions.filter((a) => a.patientId === p.id).sort((a, b) => b.admittedAt.localeCompare(a.admittedAt))
  const bills = db.bills.filter((b) => b.patientId === p.id).map((b) => ({ ...b, t: billTotals(db, b) })).reverse()
  const prescriptions = db.prescriptions.filter((x) => x.patientId === p.id && docKind(x) === 'prescription').slice().reverse()
  const due = sum(bills, (b) => Math.max(0, b.t.outstanding))

  const tabs: [Tab, string][] = [
    ['overview', 'Overview'],
    ['visits', `OPD Visits (${visits.length})`],
    ['admissions', `Admissions (${admissions.length})`],
    ['bills', `Bills (${bills.length})`],
  ]
  if (canClinical) tabs.push(['prescriptions', `Prescriptions (${prescriptions.length})`])

  return (
    <>
      <PageHead avatar={p.name} title={p.name} description={`${p.id} · ${p.age} yrs · ${p.gender} · ${p.bloodGroup ?? '—'} · ${p.mobile}`}>
        <Button icon={ArrowLeft} onClick={() => navigate('/patients')}>Patients</Button>
        <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
        {can('certificates') && <Button icon={Award} onClick={() => navigate('/certificates/new?patient=' + p.id)}>Certificate</Button>}
        {can('payments') && due > 0 && <Button icon={Wallet} onClick={() => setPaying(true)}>Receive payment</Button>}
        {can('appointments') && <Button variant="primary" icon={CalendarPlus} onClick={() => setBooking(true)}>New appointment</Button>}
      </PageHead>

      <Card flush>
        <div className="px-2 pt-1"><Tabs tabs={tabs} active={tab} onChange={setTab} /></div>

        {tab === 'overview' && (
          <div className="space-y-5 p-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="OPD visits" value={visits.length} />
              <Stat label="Admissions" value={admissions.length} />
              {can('billing') && <Stat label="Total billed" value={money(sum(bills, (b) => b.t.total))} />}
              {can('billing') && <Stat label="Outstanding" value={money(due)} tone={due > 0 ? 'danger' : 'success'} />}
            </div>
            <Info items={[
              ['Patient ID', p.id], ['Date of birth', p.dob ? fmtDate(p.dob) : '—'], ['Age', `${p.age} years`],
              ['Gender', p.gender], ['Blood group', p.bloodGroup ?? '—'], ['Mobile', p.mobile],
              ['Allergies', p.allergies || 'None recorded'], ['Emergency contact', p.emergencyContact || '—'],
              ['Registered on', fmtDate(p.registeredOn)], ['Referring doctor', l.doctorName(p.referringDoctorId)], ['Address', p.address],
            ]} />
            <Card title="Recent appointments" flush>
              <DataTable rows={appts.slice(0, 5)} rowKey={(a) => a.id} empty="No appointments yet." columns={[
                { header: 'Date & time', cell: (a) => <span className="whitespace-nowrap">{fmtDate(a.date)}, {fmtTime(a.time)}</span> },
                { header: 'Reason', cell: (a) => a.reason },
                { header: 'Doctor', cell: (a) => l.userName(a.doctorId) },
                { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
              ]} />
            </Card>
          </div>
        )}

        {tab === 'visits' && (
          <DataTable rows={visits} rowKey={(v) => v.id} onRowClick={(v) => navigate(`/opd/${v.id}`)} empty="No OPD visits yet." columns={[
            { header: 'Token', cell: (v) => <span className="font-medium">#{v.token}</span> },
            { header: 'Date & time', cell: (v) => <span className="whitespace-nowrap">{fmtDate(v.date)}, {fmtTime(v.time)}</span> },
            { header: 'Doctor', cell: (v) => l.userName(v.doctorId) },
            { header: 'Diagnosis', cell: (v) => <span className="line-clamp-2 min-w-40">{v.diagnosis || '—'}</span> },
            { header: 'Fee', cell: (v) => money(v.consultationFee) },
            { header: 'Status', cell: (v) => <StatusBadge status={v.status} /> },
          ]} />
        )}

        {tab === 'admissions' && (
          <DataTable rows={admissions} rowKey={(a) => a.id} onRowClick={(a) => navigate(`/ipd/${a.id}`)} empty="No admissions yet." columns={[
            { header: 'Admission', cell: (a) => <span className="font-medium">{a.id}</span> },
            { header: 'Bed', cell: (a) => <span className="whitespace-nowrap">{l.bed(a.bedId)?.code ?? '—'} · {l.ward(l.bed(a.bedId)?.wardId)?.name ?? '—'}</span> },
            { header: 'Admitted', cell: (a) => <span className="whitespace-nowrap">{fmtDate(a.admittedAt)}</span> },
            { header: 'Discharged', cell: (a) => <span className="whitespace-nowrap">{fmtDate(a.dischargedAt)}</span> },
            { header: 'Days', cell: (a) => admissionDays(a) },
            { header: 'Room charge', cell: (a) => money(accruedBedCharge(a)) },
            { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
          ]} />
        )}

        {tab === 'bills' && (
          <DataTable rows={bills} rowKey={(b) => b.id} onRowClick={(b) => navigate(`/billing/${b.id}`)} empty="No bills yet." columns={[
            { header: 'Bill No.', cell: (b) => <span className="font-medium text-primary">{b.id}</span> },
            { header: 'Source', cell: (b) => <Badge tone={b.source === 'OPD' ? 'blue' : 'neutral'}>{b.source}</Badge> },
            { header: 'Date', cell: (b) => fmtDate(b.date) },
            { header: 'Total', cell: (b) => money(b.t.total) },
            { header: 'Received', cell: (b) => money(b.t.received) },
            { header: 'Outstanding', cell: (b) => money(b.t.outstanding) },
            { header: 'Status', cell: (b) => <StatusBadge status={b.t.state} /> },
          ]} />
        )}

        {tab === 'prescriptions' && <div className="p-4"><PrescriptionEditor embedded patientId={p.id} /></div>}
      </Card>

      {editing && <PatientForm patient={p} onClose={() => setEditing(false)} />}
      {booking && <AppointmentForm patientId={p.id} onClose={() => setBooking(false)} />}
      {paying && <PaymentForm patientId={p.id} onClose={() => setPaying(false)} />}
    </>
  )
}
