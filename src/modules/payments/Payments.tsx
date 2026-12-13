import { useState } from 'react'
import { Banknote, Download, IndianRupee, Plus, Smartphone } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, DataTable, DateFilter, IconButton, SearchBox, Select, Stat, Toolbar, Person } from '../../components/ui'
import { useStore } from '../../store/store'
import { lookup } from '../../lib/domain'
import { receiptPdf } from '../../lib/pdf'
import { fmtDate, inRange, makeRange, matches, money, sum } from '../../lib/utils'
import PaymentForm from './PaymentForm'

export default function Payments() {
  const { db } = useStore()
  const l = lookup(db)
  const [range, setRange] = useState(() => makeRange('month'))
  const [method, setMethod] = useState('All')
  const [q, setQ] = useState('')
  const [paying, setPaying] = useState(false)

  const rows = db.payments
    .filter((p) => inRange(p.date, range) && (method === 'All' || p.method === method) && matches(q, p.id, p.billId, p.patientId, p.reference, l.patient(p.patientId)?.name))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))

  return (
    <>
      <PageHead description="Cash, UPI and card collections">
        <Button variant="primary" icon={Plus} onClick={() => setPaying(true)}>Receive payment</Button>
      </PageHead>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={IndianRupee} label="Collected" value={money(sum(rows, (p) => p.amount))} tone="success" />
        <Stat icon={Banknote} accent="navy" label="Cash" value={money(sum(rows.filter((p) => p.method === 'Cash'), (p) => p.amount))} />
        <Stat icon={Smartphone} label="UPI" value={money(sum(rows.filter((p) => p.method === 'UPI'), (p) => p.amount))} />
      </div>
      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Patient, bill, payment or reference" />
          <Select label="Method" value={method} onChange={setMethod} options={[['All', 'All methods'], 'Cash', 'UPI', 'Card']} />
          <DateFilter value={range} onChange={setRange} allowAll />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(p) => p.id}
          empty="No payments for this selection."
          columns={[
            { header: 'Payment ID', cell: (p) => <span className="text-muted">{p.id}</span> },
            { header: 'Patient', cell: (p) => <Person name={l.patient(p.patientId)?.name} sub={p.patientId} /> },
            { header: 'Bill No.', cell: (p) => p.billId },
            { header: 'Amount', cell: (p) => <div><strong className={p.amount < 0 ? 'text-danger' : ''}>{money(p.amount)}</strong>{p.amount < 0 && <p className="text-xs text-muted">{p.reverses ? `Cancels ${p.reverses}` : 'Refund'}</p>}</div> },
            { header: 'Method', cell: (p) => <div>{p.method}{p.reference && <p className="text-xs text-muted">{p.reference}</p>}</div> },
            { header: 'Date', cell: (p) => <span className="whitespace-nowrap">{fmtDate(p.date)}</span> },
            { header: 'Received by', cell: (p) => <span className="whitespace-nowrap">{l.userName(p.receivedBy)}</span> },
            {
              header: 'Receipt', className: 'text-right', cell: (p) => (
                <Actions>
                  <IconButton icon={Download} label="Download receipt PDF" onClick={() => receiptPdf(db, p)} />
                </Actions>
              ),
            },
          ]}
        />
      </Card>
      {paying && <PaymentForm onClose={() => setPaying(false)} />}
    </>
  )
}
