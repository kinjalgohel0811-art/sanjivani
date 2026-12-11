import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClipboardList, Play, Check, Plus, Ban } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, Confirm, DataTable, DateFilter, IconButton, SearchBox, Select, StatusBadge, Toolbar, Person } from '../../components/ui'
import { useStore } from '../../store/store'
import { lookup } from '../../lib/domain'
import { fmtDate, fmtTime, inRange, makeRange, matches, money, today } from '../../lib/utils'
import type { OpdVisit } from '../../types'
import OpdForm from './OpdForm'

export default function OpdList() {
  const { db, act, toast } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [range, setRange] = useState(() => makeRange('today'))
  const [creating, setCreating] = useState(false)
  const [cancelling, setCancelling] = useState<OpdVisit | null>(null)

  const rows = db.opdVisits
    .filter((v) => inRange(v.date, range) && (status === 'All' || v.status === status))
    .filter((v) => matches(q, v.id, v.patientId, l.patient(v.patientId)?.name, l.patient(v.patientId)?.mobile, v.chiefComplaint))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || b.token - a.token)

  const setStatusFor = async (v: OpdVisit, next: OpdVisit['status']) => {
    if (await act((api) => api.setOpdStatus(v.id, next))) toast(`${v.id} → ${next}`)
  }

  const todayCount = db.opdVisits.filter((v) => v.date === today()).length

  return (
    <>
      <PageHead description={`${todayCount} visit(s) today`}>
        <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New OPD visit</Button>
      </PageHead>
      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Patient, ID or complaint" />
          <Select label="Status" value={status} onChange={setStatus} options={[['All', 'All statuses'], 'Waiting', 'In Consultation', 'Completed', 'Cancelled']} />
          <DateFilter value={range} onChange={setRange} allowAll />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(v) => v.id}
          onRowClick={(v) => navigate(`/opd/${v.id}`)}
          empty="No OPD visits for this selection."
          columns={[
            { header: 'Token', cell: (v) => <span className="whitespace-nowrap font-semibold">#{v.token}</span> },
            { header: 'Patient', cell: (v) => <Person name={l.patient(v.patientId)?.name} sub={v.patientId} /> },
            { header: 'Date & time', cell: (v) => <div className="whitespace-nowrap">{fmtDate(v.date)}<p className="text-xs text-muted">{fmtTime(v.time)}</p></div> },
            { header: 'Complaint', cell: (v) => <span className="line-clamp-2 min-w-40">{v.chiefComplaint || '—'}</span> },
            { header: 'Doctor', cell: (v) => <span className="whitespace-nowrap">{l.userName(v.doctorId)}</span> },
            { header: 'Fee', cell: (v) => money(v.consultationFee) },
            { header: 'Status', cell: (v) => <StatusBadge status={v.status} /> },
            {
              header: 'Actions', className: 'text-right', cell: (v) => (
                <Actions>
                  {v.status === 'Waiting' && <IconButton icon={Play} label="Start consultation" onClick={() => setStatusFor(v, 'In Consultation')} />}
                  {v.status === 'In Consultation' && <IconButton icon={Check} label="Complete visit" onClick={() => setStatusFor(v, 'Completed')} />}
                  <IconButton icon={ClipboardList} label="Open visit" onClick={() => navigate(`/opd/${v.id}`)} />
                  <IconButton icon={Ban} label="Cancel visit" disabled={v.status === 'Cancelled'} onClick={() => setCancelling(v)} />
                </Actions>
              ),
            },
          ]}
        />
      </Card>
      {creating && <OpdForm onClose={() => setCreating(false)} onSaved={(id) => navigate(`/opd/${id}`)} />}
      {cancelling && (
        <Confirm
          danger
          title={`Cancel visit ${cancelling.id}?`}
          message="The linked consultation bill will be marked cancelled."
          confirmLabel="Cancel visit"
          onConfirm={async () => { if (await act((api) => api.setOpdStatus(cancelling.id, 'Cancelled'))) toast('Visit cancelled') }}
          onClose={() => setCancelling(null)}
        />
      )}
    </>
  )
}
