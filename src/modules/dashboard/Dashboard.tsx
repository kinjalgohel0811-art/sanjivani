import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BedDouble, CalendarDays, CircleAlert, ClipboardList, IndianRupee, Package, Plus, UserPlus, Wallet,
} from 'lucide-react'
import { Card, DateFilter, DataTable, Person, Stat, StatusBadge } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { bedOccupancy, billTotals, lowStock, lookup } from '../../lib/domain'
import { fmtDate, fmtDateTime, fmtTime, inRange, makeRange, money, sum, today } from '../../lib/utils'
import type { Appointment, OpdVisit } from '../../types'
import PatientForm from '../patients/PatientForm'
import AppointmentForm from '../appointments/AppointmentForm'
import OpdForm from '../opd/OpdForm'
import { CardTitle, CollectionChart, greeting, Hero, HeroButton, PaymentSplit, Rows, ViewAll } from './widgets'

const firstName = (name: string) => name.split(' ')[0]

export default function Dashboard() {
  const user = useUser()
  const { db, can } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const [range, setRange] = useState(() => makeRange('today'))
  const [modal, setModal] = useState<'patient' | 'appointment' | 'opd' | null>(null)

  const t = today()
  const todaysAppts = db.appointments.filter((a) => a.date === t).sort((a, b) => a.time.localeCompare(b.time))
  const liveAppts = todaysAppts.filter((a) => !a.cancelled)
  const todaysVisits = db.opdVisits.filter((v) => v.date === t).sort((a, b) => a.token - b.token)
  const waiting = todaysVisits.filter((v) => v.status === 'Waiting').length
  const beds = bedOccupancy(db)
  const revenue = sum(db.payments.filter((p) => p.date === t), (p) => p.amount)
  const outstanding = sum(db.bills, (b) => Math.max(0, billTotals(db, b).outstanding))
  const low = lowStock(db)
  const recentPatients = db.patients.slice().sort((a, b) => b.registeredOn.localeCompare(a.registeredOn) || b.id.localeCompare(a.id)).slice(0, 5)
  const recentPayments = db.payments.slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 5)
  const activity = db.audit.slice(0, 6)

  return (
    <>
      <Hero
        title={`${greeting()}, ${firstName(user.name)}`}
        subtitle={`Hospital overview · ${fmtDate(t)}`}
        facts={[
          [CalendarDays, `${liveAppts.length} appointments today`],
          [ClipboardList, `${todaysVisits.length} OPD visits · ${waiting} waiting`],
          [BedDouble, `${beds.occupied}/${beds.total} beds occupied`],
          [Package, `${low.length} low-stock item(s)`],
        ]}
      >
        {can('patients') && <HeroButton icon={UserPlus} onClick={() => setModal('patient')}>Add patient</HeroButton>}
        {can('appointments') && <HeroButton icon={Plus} onClick={() => setModal('appointment')}>New appointment</HeroButton>}
        {can('opd') && <HeroButton primary icon={ClipboardList} onClick={() => setModal('opd')}>Start OPD visit</HeroButton>}
      </Hero>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Stat icon={CalendarDays} label="Today's appointments" value={liveAppts.length} hint={`${todaysAppts.filter((a) => a.cancelled).length} cancelled`} />
        <Stat icon={ClipboardList} accent="navy" label="OPD visits today" value={todaysVisits.length} hint={`${waiting} waiting`} />
        <Stat icon={BedDouble} accent="green" label="Beds occupied / free" value={`${beds.occupied} / ${beds.free}`} hint={`${beds.total} active beds`} />
        <Stat icon={IndianRupee} accent="green" label="Revenue today" value={money(revenue)} hint={`${db.payments.filter((p) => p.date === t).length} payment(s)`} />
        <Stat icon={CircleAlert} accent="red" label="Outstanding" value={money(outstanding)} hint={`${db.bills.filter((b) => billTotals(db, b).outstanding > 0).length} open bills`} tone={outstanding > 0 ? 'danger' : 'success'} />
        <Stat icon={Package} accent="amber" label="Low stock" value={low.length} hint={low.length ? low.slice(0, 2).map((p) => p.name).join(', ') : 'All above reorder level'} tone={low.length ? 'danger' : 'success'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <CollectionChart payments={db.payments} range={range} />
        </div>
        <PaymentSplit payments={db.payments.filter((p) => inRange(p.date, range))} label={range.key === 'today' ? 'today' : 'in period'} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <h2 className="text-base font-semibold">Today</h2>
        <DateFilter value={range} onChange={setRange} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card title={<CardTitle icon={CalendarDays}>Today's appointments</CardTitle>} action={<ViewAll to="/appointments" />} flush className="lg:col-span-2">
          <DataTable rows={liveAppts} pageSize={6} rowKey={(a: Appointment) => a.id} empty="No appointments booked for today." columns={[
            { header: 'Time', cell: (a) => <span className="whitespace-nowrap font-medium">{fmtTime(a.time)}</span> },
            { header: 'Patient', cell: (a) => <Link to={`/patients/${a.patientId}`} className="block hover:text-primary"><Person name={l.patient(a.patientId)?.name} sub={a.patientId} /></Link> },
            { header: 'Reason', cell: (a) => <span className="line-clamp-2 min-w-32">{a.reason}</span> },
            { header: 'Doctor', cell: (a) => <span className="whitespace-nowrap">{l.userName(a.doctorId)}</span> },
            { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
          ]} />
        </Card>
        <Card title={<CardTitle icon={ClipboardList}>OPD queue</CardTitle>} action={<ViewAll to="/opd" />} flush>
          <Rows items={todaysVisits.slice(0, 6)} empty="No OPD visits today." render={(v: OpdVisit) => ({
            key: v.id, to: `/opd/${v.id}`, title: `Token ${v.token} · ${l.patient(v.patientId)?.name ?? ''}`,
            sub: `${fmtTime(v.time)} · ${l.userName(v.doctorId)}`, right: <StatusBadge status={v.status} />,
          })} />
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card title={<CardTitle icon={Wallet}>Recent payments</CardTitle>} action={<ViewAll to="/payments" />} flush>
          <Rows items={recentPayments} empty="No payments yet." render={(p) => ({ key: p.id, to: `/billing/${p.billId}`, title: l.patient(p.patientId)?.name ?? '', sub: `${p.billId} · ${p.method}`, right: <strong className="tabular-nums text-success">{money(p.amount)}</strong> })} />
        </Card>
        <Card title={<CardTitle icon={UserPlus}>Recent registrations</CardTitle>} action={<ViewAll to="/patients" />} flush>
          <Rows items={recentPatients} empty="No patients yet." render={(p) => ({ key: p.id, to: `/patients/${p.id}`, title: p.name, sub: `${p.id} · ${p.age} yrs · ${p.gender}`, right: <span className="text-xs text-muted">{fmtDate(p.registeredOn).slice(0, 6)}</span> })} />
        </Card>
        <Card title={<CardTitle icon={CircleAlert}>Recent activity</CardTitle>} flush>
          {activity.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted">No changes recorded yet.</p>
          ) : (
            <ul>
              {activity.map((a) => (
                <li key={a.id} className="border-b border-line px-5 py-3 last:border-0">
                  <p className="text-sm font-medium">{a.action}</p>
                  <p className="truncate text-xs text-muted">{a.detail}</p>
                  <p className="text-[11px] text-muted">{fmtDateTime(a.at)} · {l.userName(a.userId)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {modal === 'patient' && <PatientForm onClose={() => setModal(null)} onSaved={(id) => navigate(`/patients/${id}`)} />}
      {modal === 'appointment' && <AppointmentForm onClose={() => setModal(null)} />}
      {modal === 'opd' && <OpdForm onClose={() => setModal(null)} />}
    </>
  )
}
