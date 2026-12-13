import { useNavigate } from 'react-router-dom'
import { Download } from 'lucide-react'
import { Button, Card, DataTable } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { currentRate, describeRate, referralSummary } from '../../lib/referral'
import { downloadCsv, money, sum, type DateRange } from '../../lib/utils'

/** Admin only: every referring doctor's patients, payments and share for the report period. */
export default function ReferralReport({ range }: { range: DateRange }) {
  const { db } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  if (user.role !== 'admin') return null

  const rows = db.doctors
    .map((doctor) => ({ doctor, ...referralSummary(db, doctor, range) }))
    .filter((r) => r.paid || r.share || r.given || r.pending)
    .sort((a, b) => b.paid - a.paid)

  const exportCsv = () => downloadCsv('referring-doctor-report.csv', [
    ['Doctor', 'Share rule', 'Patients', 'Patient paid', 'Doctor share', 'Given', 'Pending (all time)'],
    ...rows.map((r) => [r.doctor.name, describeRate(currentRate(r.doctor.cut)), r.patients, r.paid, r.share, r.given, r.pending]),
    ['Total', '', sum(rows, (r) => r.patients), sum(rows, (r) => r.paid), sum(rows, (r) => r.share), sum(rows, (r) => r.given), sum(rows, (r) => r.pending)],
  ])

  return (
    <Card title="Referring doctors" flush action={<Button icon={Download} disabled={!rows.length} onClick={exportCsv}>Excel (CSV)</Button>}>
      <DataTable rows={rows} rowKey={(r) => r.doctor.id} onRowClick={(r) => navigate(`/referrals/${r.doctor.id}`)} empty="No referred patient payments in this period." columns={[
        { header: 'Doctor', cell: (r) => <div>{r.doctor.name}<p className="text-xs text-muted">{describeRate(currentRate(r.doctor.cut))}</p></div> },
        { header: 'Patients', className: 'text-right', cell: (r) => r.patients },
        { header: 'Patient paid', className: 'text-right', cell: (r) => money(r.paid) },
        { header: 'Doctor share', className: 'text-right', cell: (r) => money(r.share) },
        { header: 'Given', className: 'text-right', cell: (r) => money(r.given) },
        { header: 'Pending', className: 'text-right', cell: (r) => <strong>{money(r.pending)}</strong> },
      ]} />
    </Card>
  )
}
