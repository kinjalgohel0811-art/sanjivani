import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, HandCoins } from 'lucide-react'
import { Button, Card, DataTable, DateFilter, Field, FormError, Modal, Stat } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { lookup } from '../../lib/domain'
import { currentRate, describeRate, referralSummary } from '../../lib/referral'
import { downloadCsv, fmtDate, makeRange, money, today } from '../../lib/utils'
import type { PayMethod, ReferringDoctor } from '../../types'

function RateEditor({ doctor }: { doctor: ReferringDoctor }) {
  const { db, act, toast } = useStore()
  const rate = currentRate(doctor.cut)
  const [percent, setPercent] = useState(rate.percent ? String(rate.percent) : '')
  const [flat, setFlat] = useState(rate.flat ? String(rate.flat) : '')
  const [error, setError] = useState('')
  const history = db.audit.filter((a) => a.action === 'Referral cut' && a.detail.startsWith(`${doctor.id}:`))

  const approve = async () => {
    const p = Number(percent), f = Number(flat)
    if (!(p >= 0 && p <= 100 && f >= 0)) return setError('Enter a percentage from 0 to 100 and a fixed amount of 0 or more.')
    setError('')
    if (await act((api) => api.setReferralCut(doctor.id, p, f))) toast('Referral share saved')
  }

  return (
    <Card title="Doctor's share">
      <p className="mb-3 text-xs text-muted">Now: {describeRate(rate)}. Set a percentage, a fixed amount, or both. A change applies to bills from today; it is never taken off the patient's bill.</p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="% of patient payments"><input type="number" min={0} max={100} className="input w-36" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="0" /></Field>
        <Field label="Fixed ₹ per referred bill"><input type="number" min={0} className="input w-36" value={flat} onChange={(e) => setFlat(e.target.value)} placeholder="0" /></Field>
        <Button variant="primary" onClick={approve}>Save share</Button>
      </div>
      <FormError>{error}</FormError>
      {history.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-xs">
          {history.map((h) => <li key={h.id}><span className="text-muted">{fmtDate(h.at)} · {lookup(db).userName(h.userId)}:</span> {h.detail.slice(doctor.id.length + 2)}</li>)}
        </ul>
      )}
    </Card>
  )
}

function PayoutModal({ doctor, pending, onClose }: { doctor: ReferringDoctor; pending: number; onClose: () => void }) {
  const { act, toast } = useStore()
  const [amount, setAmount] = useState(String(pending))
  const [method, setMethod] = useState<PayMethod>('Cash')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const submit = async () => {
    const value = Number(amount)
    if (!(value > 0 && value <= pending)) return setError(`Enter an amount up to ${money(pending)}.`)
    if (!(await act((api) => api.addReferralPayout({ doctorId: doctor.id, amount: value, method, date, note: note.trim() })))) return
    toast(`${money(value)} recorded for ${doctor.name}`)
    onClose()
  }

  return (
    <Modal title={`Amount given · ${doctor.name}`} subtitle={`Pending ${money(pending)}`} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Save</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Amount (₹)" required><input type="number" min={1} max={pending} className="input" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Method">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {(['Cash', 'UPI', 'Card'] as PayMethod[]).map((m) => <option key={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Date"><input type="date" className="input" max={today()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
        <Field label="Note"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/** Admin only: the doctor's share, what referred patients paid, and what has been given. */
export default function ReferralShare({ doctor }: { doctor: ReferringDoctor }) {
  const { db } = useStore()
  const user = useUser()
  const l = lookup(db)
  const [range, setRange] = useState(() => makeRange('all'))
  const [paying, setPaying] = useState(false)
  if (user.role !== 'admin') return null

  const s = referralSummary(db, doctor, range)
  const payouts = (db.payouts ?? []).filter((p) => p.doctorId === doctor.id).sort((a, b) => b.date.localeCompare(a.date))

  const exportCsv = () => downloadCsv(`${doctor.name} referrals.csv`, [
    ['Date', 'Bill', 'Patient', 'Patient paid', 'Doctor share'],
    ...s.rows.map((r) => [r.date, r.bill.id, l.patient(r.patientId)?.name ?? '', r.paid, r.share]),
    ['', '', 'Total', s.paid, s.share],
  ])

  return (
    <>
      <RateEditor doctor={doctor} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DateFilter value={range} onChange={setRange} allowAll />
        <div className="flex gap-2">
          <Button icon={Download} disabled={!s.rows.length} onClick={exportCsv}>Excel (CSV)</Button>
          <Button variant="primary" icon={HandCoins} disabled={s.pending <= 0} onClick={() => setPaying(true)}>Record amount given</Button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Patients paid" value={money(s.paid)} />
        <Stat label="Doctor's share" value={money(s.share)} />
        <Stat label="Given" value={money(s.given)} tone="success" />
        <Stat label="Pending (all time)" value={money(s.pending)} tone={s.pending > 0 ? 'danger' : 'success'} />
      </div>
      <Card title="Referred patient payments" flush>
        <DataTable rows={s.rows} rowKey={(r) => r.bill.id} empty="No payments from referred patients in this period." columns={[
          { header: 'Bill date', cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.date)}</span> },
          { header: 'Bill', cell: (r) => <Link className="text-primary" to={`/billing/${r.bill.id}`}>{r.bill.id}</Link> },
          { header: 'Patient', cell: (r) => l.patient(r.patientId)?.name },
          { header: 'Patient paid', className: 'text-right', cell: (r) => money(r.paid) },
          { header: 'Doctor share', className: 'text-right', cell: (r) => <strong>{money(r.share)}</strong> },
        ]} />
      </Card>
      <Card title="Amounts given" flush>
        <DataTable rows={payouts} rowKey={(p) => p.id} empty="Nothing given yet." columns={[
          { header: 'Date', cell: (p) => fmtDate(p.date) },
          { header: 'Method', cell: (p) => p.method },
          { header: 'Note', cell: (p) => p.note || '—' },
          { header: 'Recorded by', cell: (p) => l.userName(p.recordedBy) },
          { header: 'Amount', className: 'text-right', cell: (p) => <strong>{money(p.amount)}</strong> },
        ]} />
      </Card>
      {paying && <PayoutModal doctor={doctor} pending={s.pending} onClose={() => setPaying(false)} />}
    </>
  )
}
