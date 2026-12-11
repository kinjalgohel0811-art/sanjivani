import { useState } from 'react'
import { Ban, ChevronLeft, ChevronRight, ClipboardPlus, Pencil, Plus, UserCheck } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, Confirm, DataTable, DateFilter, IconButton, SearchBox, Segmented, Select, StatusBadge, Toolbar, Person } from '../../components/ui'
import { useStore } from '../../store/store'
import { lookup } from '../../lib/domain'
import { cx, fmtDate, fmtTime, inRange, makeRange, matches, today, toISODate } from '../../lib/utils'
import type { Appointment, AppointmentStatus } from '../../types'
import AppointmentForm from './AppointmentForm'
import OpdForm from '../opd/OpdForm'

/** The next step in the Booked → Arrived → In Consultation → Completed flow. */
const NEXT: Partial<Record<AppointmentStatus, AppointmentStatus>> = {
  Booked: 'Arrived',
  Arrived: 'In Consultation',
  'In Consultation': 'Completed',
}

function AppointmentTable({ rows, onEdit, pageSize }: { rows: Appointment[]; onEdit: (a: Appointment) => void; pageSize?: number }) {
  const { db, act, toast, can } = useStore()
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const [starting, setStarting] = useState<Appointment | null>(null)
  const l = lookup(db)

  const advance = async (a: Appointment) => {
    const next = NEXT[a.status]
    if (!next) return
    if (await act((api) => api.setAppointmentStatus(a.id, next))) toast(`${a.id} → ${next}`)
  }

  return (
    <>
      <DataTable
        rows={rows}
        pageSize={pageSize}
        rowKey={(a) => a.id}
        empty="No appointments for this selection."
        columns={[
          { header: 'Appt. ID', cell: (a) => <span className="whitespace-nowrap text-muted">{a.id}</span> },
          { header: 'Patient', cell: (a) => <Person name={l.patient(a.patientId)?.name} sub={a.patientId} /> },
          { header: 'Date & time', cell: (a) => <div className="whitespace-nowrap">{fmtDate(a.date)}<p className="text-xs text-muted">{fmtTime(a.time)}</p></div> },
          { header: 'Reason', cell: (a) => <span className="line-clamp-2 min-w-32">{a.reason}</span> },
          { header: 'Doctor', cell: (a) => <span className="whitespace-nowrap">{l.userName(a.doctorId)}</span> },
          { header: 'Referring', cell: (a) => <span className="whitespace-nowrap">{l.doctorName(a.referringDoctorId)}</span> },
          { header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
          {
            header: 'Actions', className: 'text-right', cell: (a) => (
              <Actions>
                {NEXT[a.status] && <IconButton icon={a.status === 'Booked' ? UserCheck : ClipboardPlus} label={`Move to ${NEXT[a.status]}`} onClick={() => advance(a)} />}
                {can('opd') && !a.opdVisitId && (a.status === 'Booked' || a.status === 'Arrived') && <IconButton icon={ClipboardPlus} label="Start OPD visit" onClick={() => setStarting(a)} />}
                <IconButton icon={Pencil} label="Edit appointment" disabled={a.cancelled} onClick={() => onEdit(a)} />
                <IconButton icon={Ban} label="Cancel appointment" disabled={a.cancelled} onClick={() => setCancelling(a)} />
              </Actions>
            ),
          },
        ]}
      />
      {cancelling && (
        <Confirm
          danger
          title={`Cancel ${cancelling.id}?`}
          message={`${l.patient(cancelling.patientId)?.name}'s booking on ${fmtDate(cancelling.date)} will be cancelled.`}
          confirmLabel="Cancel appointment"
          onConfirm={async () => { if (await act((api) => api.cancelAppointment(cancelling.id))) toast('Appointment cancelled') }}
          onClose={() => setCancelling(null)}
        />
      )}
      {starting && <OpdForm appointmentId={starting.id} patientId={starting.patientId} onClose={() => setStarting(null)} />}
    </>
  )
}

function Calendar({ rows, selected, onSelect }: { rows: Appointment[]; selected: string; onSelect: (d: string) => void }) {
  const { db } = useStore()
  const l = lookup(db)
  const [month, setMonth] = useState(() => new Date(selected + 'T00:00'))
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells = Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, i) => {
    const day = i - offset + 1
    return day >= 1 && day <= count ? toISODate(new Date(month.getFullYear(), month.getMonth(), day)) : null
  })
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))

  return (
    <Card
      title={month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
      action={
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label="Previous month" onClick={() => shift(-1)} />
          <Button size="sm" onClick={() => { setMonth(new Date()); onSelect(today()) }}>Today</Button>
          <IconButton icon={ChevronRight} label="Next month" onClick={() => shift(1)} />
        </div>
      }
      flush
    >
      <div className="grid grid-cols-7 border-b border-line bg-page/60 text-center text-xs text-muted">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="py-1.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((date, i) => {
          if (!date) return <div key={i} className="border-b border-r border-line bg-page/40" />
          const list = rows.filter((a) => a.date === date).sort((a, b) => a.time.localeCompare(b.time))
          return (
            <button
              key={date}
              onClick={() => onSelect(date)}
              aria-label={`${fmtDate(date)}, ${list.length} appointments`}
              className={cx('flex min-h-16 min-w-0 flex-col items-stretch gap-0.5 border-b border-r border-line p-1 text-left hover:bg-page sm:min-h-24', selected === date && 'bg-primary-soft hover:bg-primary-soft')}
            >
              <span className={cx('grid size-5 place-items-center rounded-full text-xs', date === today() && 'bg-primary font-semibold text-white')}>{Number(date.slice(8))}</span>
              {list.slice(0, 3).map((a) => (
                <span key={a.id} className={cx('hidden truncate rounded border-l-2 bg-page px-1 text-[11px] sm:block', a.cancelled ? 'border-muted line-through' : 'border-primary')}>
                  {a.time} {l.patient(a.patientId)?.name}
                </span>
              ))}
              {list.length > 3 && <span className="hidden text-[11px] text-muted sm:block">+{list.length - 3} more</span>}
              {list.length > 0 && <span className="text-[11px] font-semibold text-primary sm:hidden">{list.length}</span>}
            </button>
          )
        })}
      </div>
    </Card>
  )
}

export default function Appointments() {
  const { db } = useStore()
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [range, setRange] = useState(() => makeRange('today'))
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [selected, setSelected] = useState(today)
  const [editing, setEditing] = useState<Appointment | 'new' | null>(null)
  const l = lookup(db)

  const filtered = db.appointments
    .filter((a) => {
      const p = l.patient(a.patientId)
      return (
        matches(q, a.id, a.patientId, p?.name, p?.mobile, a.reason, l.userName(a.doctorId)) &&
        (status === 'All' || a.status === status)
      )
    })
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

  const filters = (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Patient, ID or reason" />
      <Select label="Status" value={status} onChange={setStatus} options={[['All', 'All statuses'], 'Booked', 'Arrived', 'In Consultation', 'Completed', 'Cancelled']} />
    </>
  )

  return (
    <>
      <PageHead description="Outpatient appointments">
        <Segmented options={[['list', 'List'], ['calendar', 'Calendar']]} value={view} onChange={setView} />
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>New appointment</Button>
      </PageHead>

      {view === 'list' ? (
        <Card flush>
          <Toolbar>
            {filters}
            <DateFilter value={range} onChange={setRange} allowAll />
          </Toolbar>
          <AppointmentTable rows={filtered.filter((a) => inRange(a.date, range))} onEdit={setEditing} />
        </Card>
      ) : (
        <>
          <Card flush><Toolbar>{filters}</Toolbar></Card>
          <Calendar rows={filtered} selected={selected} onSelect={setSelected} />
          <Card title={`Appointments on ${fmtDate(selected)}`} flush>
            <AppointmentTable rows={filtered.filter((a) => a.date === selected)} onEdit={setEditing} />
          </Card>
        </>
      )}

      {editing && <AppointmentForm appointment={editing === 'new' ? undefined : editing} date={view === 'calendar' && selected >= today() ? selected : undefined} onClose={() => setEditing(null)} />}
    </>
  )
}
