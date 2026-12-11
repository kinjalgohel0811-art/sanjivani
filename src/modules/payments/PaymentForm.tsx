import { useState } from 'react'
import { Button, Field, FormError, Modal, Segmented } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { billTotals } from '../../lib/domain'
import { money, today } from '../../lib/utils'
import type { PayMethod } from '../../types'

interface Props { patientId?: string; billId?: string; onClose: () => void; onSaved?: (paymentId: string) => void }

export default function PaymentForm({ patientId, billId, onClose, onSaved }: Props) {
  const { db, act, toast } = useStore()
  const user = useUser()
  const due = db.bills.map((b) => ({ bill: b, t: billTotals(db, b) })).filter((x) => x.t.outstanding > 0)
  const initialBill = due.find((x) => x.bill.id === billId) ?? due.find((x) => x.bill.patientId === patientId)

  const [pid, setPid] = useState(initialBill?.bill.patientId ?? patientId ?? '')
  const [bid, setBid] = useState(initialBill?.bill.id ?? '')
  const [amount, setAmount] = useState(initialBill ? String(initialBill.t.outstanding) : '')
  const [method, setMethod] = useState<PayMethod>('Cash')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(today)
  const [receivedBy, setReceivedBy] = useState(user.id)
  const [error, setError] = useState('')

  const selected = due.find((x) => x.bill.id === bid)
  const patientsWithDue = db.patients.filter((p) => due.some((x) => x.bill.patientId === p.id))
  const chooseBill = (id: string) => {
    setBid(id)
    setAmount(String(due.find((x) => x.bill.id === id)?.t.outstanding ?? ''))
  }
  const choosePatient = (id: string) => {
    setPid(id)
    chooseBill(due.find((x) => x.bill.patientId === id)?.bill.id ?? '')
  }

  const submit = async () => {
    const value = Number(amount)
    if (!selected) return setError('Select a patient and bill.')
    if (!(value > 0)) return setError('Enter the payment amount.')
    if (value > selected.t.outstanding) return setError(`Amount cannot exceed the outstanding ${money(selected.t.outstanding)}.`)
    if (method === 'UPI' && !reference.trim()) return setError('Enter the UPI transaction reference.')
    const id = await act((api) => api.addPayment({ billId: bid, amount: value, method, reference: method === 'UPI' ? reference.trim() : '', date, receivedBy }))
    if (!id) return
    toast(`${money(value)} received · ${id}`)
    onClose()
    onSaved?.(id)
  }

  return (
    <Modal wide title="Receive payment" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!due.length} onClick={submit}>Save payment</Button></>}>
      {!due.length ? <p>All bills are fully paid. There is nothing to collect.</p> : (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <Field label="Patient" required>
            <select className="input" value={pid} onChange={(e) => choosePatient(e.target.value)}>
              <option value="">Select patient…</option>
              {patientsWithDue.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
            </select>
          </Field>
          <Field label="Bill number" required>
            <select className="input" value={bid} onChange={(e) => chooseBill(e.target.value)} disabled={!pid}>
              <option value="">Select bill…</option>
              {due.filter((x) => x.bill.patientId === pid).map((x) => <option key={x.bill.id} value={x.bill.id}>{x.bill.id} — due {money(x.t.outstanding)}</option>)}
            </select>
          </Field>
          {selected && (
            <div className="grid grid-cols-3 gap-2 rounded-md bg-page p-3 text-center sm:col-span-2">
              <div><p className="text-xs text-muted">Total</p><p className="font-semibold">{money(selected.t.total)}</p></div>
              <div><p className="text-xs text-muted">Received</p><p className="font-semibold">{money(selected.t.received)}</p></div>
              <div><p className="text-xs text-muted">Outstanding</p><p className="font-semibold text-danger">{money(selected.t.outstanding)}</p></div>
            </div>
          )}
          <Field label="Payment amount (₹)" required hint={selected && Number(amount) > 0 && Number(amount) < selected.t.outstanding ? `Partial payment · ${money(selected.t.outstanding - Number(amount))} will remain` : 'Full or partial'}>
            <div className="flex gap-2">
              <input type="number" min={1} className="input" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <Button disabled={!selected} onClick={() => setAmount(String(selected!.t.outstanding))}>Full</Button>
            </div>
          </Field>
          <div>
            <p className="mb-1 text-xs font-medium">Payment method</p>
            <Segmented options={[['Cash', 'Cash'], ['UPI', 'UPI'], ['Card', 'Card']]} value={method} onChange={setMethod} />
          </div>
          {method === 'UPI' && (
            <Field label="Transaction reference" required className="sm:col-span-2"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UPI reference number" /></Field>
          )}
          <Field label="Payment date"><input type="date" className="input" max={today()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
          <Field label="Received by">
            <select className="input" value={receivedBy} disabled={user.role !== 'admin'} onChange={(e) => setReceivedBy(e.target.value)}>
              {db.users.filter((u) => u.active && (u.role === 'admin' || u.role === 'receptionist' || u.id === user.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2"><FormError>{error}</FormError></div>
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  )
}
