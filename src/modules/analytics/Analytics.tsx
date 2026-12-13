import { useState } from 'react'
import { BedDouble, CircleAlert, ClipboardList, IndianRupee, Package, ReceiptText } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Card, DataTable, DateFilter, Stat } from '../../components/ui'
import { useStore } from '../../store/store'
import { bedOccupancy, billTotals, lowStock, lookup } from '../../lib/domain'
import { inRange, makeRange, money, sum } from '../../lib/utils'
import { CollectionChart, PaymentSplit } from '../dashboard/widgets'
import type { BillItemKind } from '../../types'
import ReferralReport from '../referrals/ReferralReport'

const KINDS: BillItemKind[] = ['Consultation', 'Room', 'Pharmacy', 'Procedure', 'Other']

export default function Analytics() {
  const { db } = useStore()
  const l = lookup(db)
  const [range, setRange] = useState(() => makeRange('month'))

  const bills = db.bills.filter((b) => inRange(b.date, range)).map((b) => ({ bill: b, t: billTotals(db, b) }))
  const live = bills.filter((x) => !x.t.cancelled)
  const billed = sum(live, (x) => x.t.total)
  const received = sum(live, (x) => x.t.received)
  const outstanding = sum(live, (x) => Math.max(0, x.t.outstanding))
  const visits = db.opdVisits.filter((v) => inRange(v.date, range) && v.status !== 'Cancelled')
  const admissions = db.admissions.filter((a) => inRange(a.admittedAt.slice(0, 10), range)).length
  const occ = bedOccupancy(db)
  const low = lowStock(db)

  const bySource = (['OPD', 'IPD'] as const).map((s) => ({ source: s, count: live.filter((x) => x.bill.source === s).length, total: sum(live.filter((x) => x.bill.source === s), (x) => x.t.total) }))

  const kindTotals = KINDS.map((kind) => ({
    kind,
    total: kind === 'Room' ? sum(live, (x) => x.t.bed) : sum(live.flatMap((x) => x.bill.items.filter((i) => i.kind === kind)), (i) => i.qty * i.rate),
  })).filter((k) => k.total > 0)

  return (
    <>
      <PageHead description="Revenue, occupancy and stock insights">
        <DateFilter value={range} onChange={setRange} allowAll />
      </PageHead>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Stat icon={ReceiptText} label="Total billed" value={money(billed)} hint={`${live.length} bill(s)`} />
        <Stat icon={IndianRupee} accent="green" label="Received" value={money(received)} tone="success" />
        <Stat icon={CircleAlert} accent="red" label="Outstanding" value={money(outstanding)} tone={outstanding > 0 ? 'danger' : 'success'} />
        <Stat icon={ClipboardList} accent="navy" label="OPD visits" value={visits.length} />
        <Stat icon={BedDouble} label="Admissions" value={admissions} hint={`${occ.occupied}/${occ.total} beds occupied`} />
        <Stat icon={Package} accent="amber" label="Low stock" value={low.length} tone={low.length ? 'danger' : 'success'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <CollectionChart payments={db.payments} range={range} />
        </div>
        <PaymentSplit payments={db.payments.filter((p) => inRange(p.date, range))} label={range.key === 'all' ? 'all time' : 'in period'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Revenue by source" flush>
          <DataTable rows={bySource} rowKey={(r) => r.source} empty="No bills in this period." columns={[
            { header: 'Source', cell: (r) => r.source },
            { header: 'Bills', className: 'text-right', cell: (r) => r.count },
            { header: 'Amount', className: 'text-right', cell: (r) => money(r.total) },
          ]} />
        </Card>
        <Card title="Revenue by category" flush>
          <DataTable rows={kindTotals} rowKey={(r) => r.kind} empty="No charges in this period." columns={[
            { header: 'Category', cell: (r) => r.kind },
            { header: 'Amount', className: 'text-right', cell: (r) => money(r.total) },
          ]} />
        </Card>
        <Card title="Low stock items" flush>
          <DataTable rows={low} rowKey={(p) => p.id} empty="All products above reorder level." columns={[
            { header: 'Product', cell: (p) => p.name },
            { header: 'Stock', className: 'text-right', cell: (p) => <span className="font-semibold text-danger">{p.stockQty} {p.unit}</span> },
            { header: 'Reorder at', className: 'text-right', cell: (p) => p.reorderLevel },
          ]} />
        </Card>
      </div>

      <ReferralReport range={range} />

      <Card title="Recent bills" flush>
        <DataTable rows={bills.slice().sort((a, b) => b.bill.date.localeCompare(a.bill.date)).slice(0, 10)} rowKey={(x) => x.bill.id} empty="No bills in this period." columns={[
          { header: 'Bill', cell: (x) => x.bill.id },
          { header: 'Patient', cell: (x) => l.patient(x.bill.patientId)?.name ?? '—' },
          { header: 'Source', cell: (x) => x.bill.source },
          { header: 'Total', className: 'text-right', cell: (x) => money(x.t.total) },
          { header: 'Outstanding', className: 'text-right', cell: (x) => money(x.t.outstanding) },
        ]} />
      </Card>
    </>
  )
}
