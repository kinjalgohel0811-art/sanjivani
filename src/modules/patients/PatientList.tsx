import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarPlus, Eye, Pencil, Plus } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, DataTable, IconButton, SearchBox, Select, Toolbar, Person } from '../../components/ui'
import { useStore } from '../../store/store'
import { fmtDate, matches, today } from '../../lib/utils'
import type { Patient } from '../../types'
import PatientForm from './PatientForm'
import AppointmentForm from '../appointments/AppointmentForm'

export default function PatientList() {
  const { db, can } = useStore()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [gender, setGender] = useState('All')
  const [doctor, setDoctor] = useState('All')
  const [editing, setEditing] = useState<Patient | 'new' | null>(null)
  const [booking, setBooking] = useState<string | null>(null)

  const lastVisit = (id: string) =>
    [
      ...db.appointments.filter((a) => a.patientId === id && !a.cancelled && a.date <= today()).map((a) => a.date),
      ...db.opdVisits.filter((v) => v.patientId === id && v.status !== 'Cancelled' && v.date <= today()).map((v) => v.date),
    ].sort().pop()

  const rows = db.patients
    .filter((p) => matches(q, p.name, p.mobile, p.id) && (gender === 'All' || p.gender === gender) && (doctor === 'All' || p.referringDoctorId === doctor))
    .sort((a, b) => b.registeredOn.localeCompare(a.registeredOn) || b.id.localeCompare(a.id))

  return (
    <>
      <PageHead description={`${db.patients.length} registered patients`}>
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add patient</Button>
      </PageHead>
      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Name, mobile or patient ID" />
          <Select label="Gender" value={gender} onChange={setGender} options={[['All', 'All genders'], 'Male', 'Female', 'Other']} />
          <Select label="Referring doctor" value={doctor} onChange={setDoctor} options={[['All', 'All referrers'], ['', 'Self / Walk-in'], ...db.doctors.map((d) => [d.id, d.name] as [string, string])]} />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(p) => p.id}
          onRowClick={(p) => navigate(`/patients/${p.id}`)}
          empty="No patients match your search."
          columns={[
            { header: 'Patient ID', cell: (p) => <span className="text-muted">{p.id}</span> },
            { header: 'Patient name', cell: (p) => <Person name={p.name} /> },
            { header: 'Mobile', cell: (p) => p.mobile },
            { header: 'Age', cell: (p) => p.age },
            { header: 'Gender', cell: (p) => p.gender },
            { header: 'Blood group', cell: (p) => <span className="whitespace-nowrap text-muted">{p.bloodGroup ?? '—'}</span> },
            { header: 'Registered', cell: (p) => <span className="whitespace-nowrap">{fmtDate(p.registeredOn)}</span> },
            { header: 'Last visit', cell: (p) => <span className="whitespace-nowrap">{fmtDate(lastVisit(p.id))}</span> },
            {
              header: 'Actions', className: 'text-right', cell: (p) => (
                <Actions>
                  <IconButton icon={Eye} label="View profile" onClick={() => navigate(`/patients/${p.id}`)} />
                  <IconButton icon={Pencil} label="Edit patient" onClick={() => setEditing(p)} />
                  {can('appointments') && <IconButton icon={CalendarPlus} label="Book appointment" onClick={() => setBooking(p.id)} />}
                </Actions>
              ),
            },
          ]}
        />
      </Card>
      {editing && <PatientForm patient={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} onSaved={editing === 'new' ? (id) => navigate(`/patients/${id}`) : undefined} />}
      {booking && <AppointmentForm patientId={booking} onClose={() => setBooking(null)} />}
    </>
  )
}
