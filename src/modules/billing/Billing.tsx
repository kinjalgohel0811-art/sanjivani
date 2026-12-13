import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CircleAlert, CircleCheck, Download, Eye, Pencil, Plus, ReceiptText, Trash2, Undo2, Wallet } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, DataTable, DateFilter, Field, FormError, IconButton, Info, Modal, SearchBox, Select, Stat, StatusBadge, Toolbar, Person, Badge } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { billTotals, lookup } from '../../lib/domain'
import { invoicePdf, receiptPdf } from '../../lib/pdf'
import { fmtDate, fmtDateTime, inRange, makeRange, matches, money, sum } from '../../lib/utils'
import type { Bill, BillItemKind, PayMethod, Payment } from '../../types'
import PaymentForm from '../payments/PaymentForm'

export default function Billing() {
  const { db } = useStore()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const l = lookup(db)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState(params.get('filter') ?? 'All')
  const [range, setRange] = useState(() => makeRange(params.get('filter') ? 'all' : 'month'))
  const [paying, setPaying] = useState<string | null>(null)

  const rows = db.bills
    .map((b) => ({ ...b, t: billTotals(db, b) }))
    .filter((b) => inRange(b.date, range))
    .filter((b) => matches(q, b.id, b.patientId, b.sourceId, l.patient(b.patientId)?.name, l.patient(b.patientId)?.mobile))
    .filter((b) => filter === 'All' || (filter === 'Outstanding' ? b.t.outstanding > 0 : b.t.state === filter))
    .sort((a, b) => b.id.localeCompare(a.id))

  return (
    <>
      <PageHead description="OPD and IPD bills" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={ReceiptText} label="Billed" value={money(sum(rows, (b) => b.t.total))} />
        <Stat icon={CircleCheck} label="Received" value={money(sum(rows, (b) => b.t.received))} tone="success" />
        <Stat icon={CircleAlert} label="Outstanding" value={money(sum(rows, (b) => Math.max(0, b.t.outstanding)))} tone="danger" />
      </div>
      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Bill, patient or source ID" />
          <Select label="Payment status" value={filter} onChange={setFilter} options={[['All', 'All bills'], ['Outstanding', 'Outstanding only'], 'Paid', 'Partial', 'Unpaid', 'Cancelled', 'Refund due']} />
          <DateFilter value={range} onChange={setRange} allowAll />
        </Toolbar>
        <DataTable
          rows={rows}
          rowKey={(b) => b.id}
          onRowClick={(b) => navigate(`/billing/${b.id}`)}
          empty="No bills for this selection."
          columns={[
            { header: 'Bill No.', cell: (b) => <span className="whitespace-nowrap font-medium text-primary">{b.id}</span> },
            { header: 'Patient', cell: (b) => <Person name={l.patient(b.patientId)?.name} sub={`${b.patientId} · ${b.sourceId}`} /> },
            { header: 'Source', cell: (b) => <Badge tone={b.source === 'OPD' ? 'blue' : 'neutral'}>{b.source}</Badge> },
            { header: 'Date', cell: (b) => <span className="whitespace-nowrap">{fmtDate(b.date)}</span> },
            { header: 'Total', cell: (b) => money(b.t.total) },
            { header: 'Received', cell: (b) => money(b.t.received) },
            { header: 'Outstanding', cell: (b) => <span className={b.t.outstanding > 0 ? 'font-semibold text-danger' : ''}>{money(b.t.outstanding)}</span> },
            { header: 'Status', cell: (b) => <StatusBadge status={b.t.state} /> },
            {
              header: 'Actions', className: 'text-right', cell: (b) => (
                <Actions>
                  <IconButton icon={Wallet} label="Receive payment" disabled={b.t.outstanding <= 0} onClick={() => setPaying(b.id)} />
                  <IconButton icon={Download} label="Download bill PDF" onClick={() => invoicePdf(db, b)} />
                  <IconButton icon={Eye} label="Open bill" onClick={() => navigate(`/billing/${b.id}`)} />
                </Actions>
              ),
            },
          ]}
        />
      </Card>
      {paying && <PaymentForm billId={paying} onClose={() => setPaying(null)} />}
    </>
  )
}

function DiscountModal({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { db, act, toast } = useStore()
  const user = useUser()
  const t = billTotals(db, bill)
  const [discount, setDiscount] = useState(String(bill.discount))
  const [reason, setReason] = useState(bill.discountReason)
  const [error, setError] = useState('')
  const limit = user.role === 'admin' ? t.subtotal : Math.floor((t.subtotal * db.settings.receptionistMaxDiscountPct) / 100)

  const submit = async () => {
    const value = Number(discount)
    if (!(value >= 0)) return setError('Enter a valid discount.')
    if (value > limit) return setError(user.role === 'admin' ? 'Discount cannot exceed the bill amount.' : `You can give up to ${money(limit)} (${db.settings.receptionistMaxDiscountPct}%).`)
    if (value > t.subtotal - t.received) return setError(`${money(t.received)} is already received, so the discount cannot exceed ${money(t.subtotal - t.received)}.`)
    if (value > 0 && !reason.trim()) return setError('Give a reason for the discount.')
    if (!(await act((api) => api.setBillDiscount(bill.id, value, value > 0 ? reason.trim() : '')))) return
    toast('Bill updated')
    onClose()
  }

  return (
    <Modal title={`Discount · ${bill.id}`} subtitle="Charges come from the visit; adjust the discount here." onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Apply discount</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Discount (₹)" hint={`Subtotal ${money(t.subtotal)} · your limit ${money(limit)}`}><input type="number" min={0} className="input" autoFocus value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
        <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <p className="flex justify-between rounded-md bg-page p-3"><span>New total</span><strong>{money(t.subtotal - (Number(discount) || 0))}</strong></p>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

function ChargeModal({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { db, act, toast } = useStore()
  const [kind, setKind] = useState<BillItemKind>('Pharmacy')
  const [productId, setProductId] = useState('')
  const [description, setDescription] = useState('')
  const [qty, setQty] = useState('1')
  const [rate, setRate] = useState('')
  const [error, setError] = useState('')

  const pickProduct = (id: string) => {
    setProductId(id)
    const p = db.products.find((x) => x.id === id)
    if (p) { setDescription(p.name); setRate(String(p.price)); setKind('Pharmacy') }
  }

  const submit = async () => {
    const q = Number(qty), r = Number(rate)
    if (!description.trim()) return setError('Enter a description.')
    if (!(q > 0)) return setError('Quantity must be greater than zero.')
    if (!(r >= 0)) return setError('Enter a valid rate.')
    if (!(await act((api) => api.addBillItem(bill.id, { kind, description: description.trim(), qty: q, rate: r, productId: productId || undefined })))) return
    toast('Charge added')
    onClose()
  }

  return (
    <Modal title={`Add charge · ${bill.id}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>Add charge</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="From product list (optional)">
          <select className="input" value={productId} onChange={(e) => pickProduct(e.target.value)}>
            <option value="">Custom charge</option>
            {db.products.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} — {money(p.price)}</option>)}
          </select>
        </Field>
        <Field label="Type">
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as BillItemKind)}>
            {(['Pharmacy', 'Procedure', 'Other'] as BillItemKind[]).map((k) => <option key={k}>{k}</option>)}
          </select>
        </Field>
        <Field label="Description" required><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantity" required hint={productId ? `${db.products.find((p) => p.id === productId)?.stockQty ?? 0} in stock` : undefined}><input type="number" min={1} className="input" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="Rate (₹)" required><input type="number" min={0} className="input" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
        </div>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

/** Admin only: give back an overpayment, or cancel a payment entered by mistake. */
function ReturnModal({ bill, payment, onClose }: { bill: Bill; payment?: Payment; onClose: () => void }) {
  const { db, act, toast } = useStore()
  const overpaid = Math.max(0, -billTotals(db, bill).outstanding)
  const [amount, setAmount] = useState(String(overpaid))
  const [method, setMethod] = useState<PayMethod>('Cash')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const submit = async () => {
    const value = Number(amount)
    if (!note.trim()) return setError('Give a reason.')
    if (!payment && !(value > 0 && value <= overpaid)) return setError(`Refund between ₹1 and ${money(overpaid)}.`)
    if (!payment && method === 'UPI' && !reference.trim()) return setError('Enter the UPI transaction reference.')
    const id = await act((api) => payment
      ? api.reversePayment(payment.id, note.trim())
      : api.addRefund({ billId: bill.id, amount: value, method, reference: method === 'UPI' ? reference.trim() : '', note: note.trim() }))
    if (!id) return
    toast(payment ? `${payment.id} cancelled` : `${money(value)} refunded · ${id}`)
    onClose()
  }

  return (
    <Modal title={payment ? `Cancel payment · ${payment.id}` : `Refund · ${bill.id}`}
      subtitle={payment ? `${money(payment.amount)} by ${payment.method}. The entry stays on record with a cancelling entry.` : `${money(overpaid)} has been overpaid on this bill.`}
      onClose={onClose} footer={<><Button onClick={onClose}>Close</Button><Button variant="primary" onClick={submit}>{payment ? 'Cancel payment' : 'Save refund'}</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        {!payment && (
          <>
            <Field label="Amount (₹)" required><input type="number" min={1} max={overpaid} className="input" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Field label="Method">
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                {(['Cash', 'UPI', 'Card'] as PayMethod[]).map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
            {method === 'UPI' && <Field label="Transaction reference" required><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
          </>
        )}
        <Field label="Reason" required><input className="input" autoFocus value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export function BillDetail() {
  const { id } = useParams()
  const { db, can, act } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  const l = lookup(db)
  const [editing, setEditing] = useState(false)
  const [charging, setCharging] = useState(false)
  const [paying, setPaying] = useState(false)
  const [returning, setReturning] = useState<Payment | 'refund' | null>(null)

  const bill = db.bills.find((b) => b.id === id)
  if (!bill) return <Card>Bill not found. <Link className="text-primary" to="/billing">Back to billing</Link></Card>
  const t = billTotals(db, bill)
  const p = l.patient(bill.patientId)
  const payments = db.payments.filter((x) => x.billId === bill.id)
  const mayEdit = user.role === 'admin' || db.settings.receptionistCanEditBills
  const sourceLink = bill.source === 'OPD' ? `/opd/${bill.sourceId}` : `/ipd/${bill.sourceId}`

  return (
    <>
      <PageHead title={bill.id} description={`${p?.name ?? '—'} · ${bill.source} · ${fmtDate(bill.date)}`}>
        <Button icon={ArrowLeft} onClick={() => navigate('/billing')}>Billing</Button>
        <Button icon={Plus} disabled={!mayEdit || t.cancelled} onClick={() => setCharging(true)}>Add charge</Button>
        <Button icon={Pencil} disabled={!mayEdit || t.cancelled} onClick={() => setEditing(true)}>Discount</Button>
        <Button icon={Download} onClick={() => invoicePdf(db, bill)}>PDF</Button>
        {user.role === 'admin' && t.outstanding < 0 && <Button icon={Undo2} onClick={() => setReturning('refund')}>Refund</Button>}
        {can('payments') && <Button variant="primary" icon={Wallet} disabled={t.outstanding <= 0} onClick={() => setPaying(true)}>Receive payment</Button>}
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Bill details" action={<StatusBadge status={t.state} />}>
            <Info items={[
              ['Patient', p ? <Link className="text-primary" to={`/patients/${p.id}`}>{p.name}</Link> : '—'],
              ['Patient ID', bill.patientId],
              ['Source', bill.source],
              ['Reference', <Link className="text-primary" to={sourceLink}>{bill.sourceId}</Link>],
              ['Date', fmtDate(bill.date)],
              ['Created by', l.userName(bill.createdBy)],
            ]} />
          </Card>
          <Card title="Charges" flush>
            <DataTable
              pageSize={50}
              rows={bill.items}
              rowKey={(r) => r.id}
              empty="No charges on this bill yet."
              columns={[
                { header: 'Description', cell: (r) => <div>{r.description}<p className="text-xs text-muted">{r.kind}</p></div> },
                { header: 'Qty', cell: (r) => r.qty },
                { header: 'Rate', cell: (r) => money(r.rate) },
                { header: 'Amount', className: 'text-right', cell: (r) => money(r.qty * r.rate) },
                { header: '', className: 'text-right', cell: (r) => <Actions>{mayEdit && r.kind !== 'Consultation' && <IconButton icon={Trash2} label="Remove charge" onClick={() => act((api) => api.removeBillItem(bill.id, r.id))} />}</Actions> },
              ]}
            />
          </Card>
          <Card title="Payments" flush>
            <DataTable rows={payments} rowKey={(x) => x.id} empty="No payment received yet." columns={[
              { header: 'Payment ID', cell: (x) => x.id },
              { header: 'Date', cell: (x) => fmtDate(x.date) },
              { header: 'Method', cell: (x) => <div>{x.method}{x.reference ? ` · ${x.reference}` : ''}{x.note && <p className="text-xs text-muted">{x.reverses ? `Cancels ${x.reverses}` : 'Refund'}: {x.note}</p>}</div> },
              { header: 'Amount', className: 'text-right', cell: (x) => <strong className={x.amount < 0 ? 'text-danger' : ''}>{money(x.amount)}</strong> },
              {
                header: '', className: 'text-right', cell: (x) => (
                  <Actions>
                    <IconButton icon={Download} label="Download receipt PDF" onClick={() => receiptPdf(db, x)} />
                    {user.role === 'admin' && x.amount > 0 && !payments.some((y) => y.reverses === x.id) && <IconButton icon={Undo2} label="Cancel this payment" onClick={() => setReturning(x)} />}
                  </Actions>
                ),
              },
            ]} />
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Summary">
            <dl className="space-y-2">
              {([['Line items', t.items], ['Room charges', t.bed], ['Discount', -t.discount]] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd>{money(v)}</dd></div>
              ))}
              <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total amount</dt><dd>{money(t.total)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Received</dt><dd className="text-success">{money(t.received)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Outstanding</dt><dd className={t.outstanding > 0 ? 'text-danger' : ''}>{money(t.outstanding)}</dd></div>
            </dl>
            {bill.discountReason && <p className="mt-3 text-xs text-muted">Discount reason: {bill.discountReason}</p>}
          </Card>
          <Card title="Bill history">
            <ol className="space-y-2 text-xs">
              {bill.history.slice().reverse().map((h, i) => (
                <li key={i} className="border-l-2 border-line pl-2">
                  <p className="font-medium">{h.note}</p>
                  <p className="text-muted">{fmtDateTime(h.at)} · {l.userName(h.by)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      {editing && <DiscountModal bill={bill} onClose={() => setEditing(false)} />}
      {charging && <ChargeModal bill={bill} onClose={() => setCharging(false)} />}
      {paying && <PaymentForm billId={bill.id} onClose={() => setPaying(false)} />}
      {returning && <ReturnModal bill={bill} payment={returning === 'refund' ? undefined : returning} onClose={() => setReturning(null)} />}
    </>
  )
}
