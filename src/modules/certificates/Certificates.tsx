import { Link, useNavigate } from 'react-router-dom'
import { Download, Plus } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Badge, Button, Card, DataTable, IconButton, Person } from '../../components/ui'
import { useStore } from '../../store/store'
import { lookup } from '../../lib/domain'
import { fmtDate, fmtDateTime } from '../../lib/utils'
import { certificatePdf } from '../../lib/pdf'
import { CERTIFICATE_LABEL } from '../../types'

/** All issued certificates, newest first. */
export default function Certificates() {
  const { db } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const rows = db.certificates.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <>
      <PageHead title="Certificates" description="Treatment and fitness certificates">
        <Button variant="primary" icon={Plus} onClick={() => navigate('/certificates/new')}>New certificate</Button>
      </PageHead>

      <Card flush>
        <DataTable
          rows={rows}
          rowKey={(c) => c.id}
          onRowClick={(c) => navigate(`/certificates/${c.id}`)}
          empty="No certificates issued yet."
          columns={[
            { header: 'Serial', cell: (c) => <span className="font-medium">{c.serialNo || c.id}</span> },
            { header: 'Type', cell: (c) => <Badge tone={c.type === 'treatment' ? 'blue' : 'green'}>{CERTIFICATE_LABEL[c.type]}</Badge> },
            { header: 'Patient', cell: (c) => { const p = l.patient(c.patientId); return <Person name={p?.name} sub={p?.id} /> } },
            { header: 'Date', cell: (c) => <span className="whitespace-nowrap">{fmtDate(c.date)}</span> },
            { header: 'Doctor', cell: (c) => l.userName(c.doctorId) },
            { header: 'Created', cell: (c) => <span className="whitespace-nowrap">{fmtDateTime(c.createdAt)}</span> },
            {
              header: 'Actions', className: 'text-right', cell: (c) => (
                <Actions>
                  <Link className="text-sm font-medium text-primary" to={`/certificates/${c.id}`}>Open</Link>
                  <IconButton icon={Download} label="Download PDF" onClick={() => certificatePdf(db, c)} />
                </Actions>
              ),
            },
          ]}
        />
      </Card>
    </>
  )
}