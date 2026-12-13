import type { Admission, Bill, ClinicalDocKind, DB, Gender, OpdVisit, Payment, Prescription } from '../types'
import { sum, toISODate, today } from './utils'

/** Normalises old rows that predate the kind discriminator. */
export const docKind = (d: Pick<Prescription, 'kind'>): ClinicalDocKind => d.kind ?? 'prescription'

/** Formal honorific used on printed clinical documents. */
export const salutation = (gender?: Gender) => (gender === 'Male' ? 'Mr.' : gender === 'Female' ? 'Mrs.' : '')

/** Inclusive calendar days from admission to discharge (or today). Frozen once discharged. */
export const admissionDays = (a: Admission) => {
  const start = new Date(a.admittedAt.slice(0, 10) + 'T00:00')
  const end = new Date((a.dischargedAt ?? today()).slice(0, 10) + 'T00:00')
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1)
}

/** Room charge lines: days at each daily rate, so a bed change does not reprice earlier days. */
export const bedCharges = (a: Admission): { rate: number; days: number }[] => {
  const past = [...(a.pastCharges ?? [])].sort((x, y) => x.until.localeCompare(y.until))
  const lines: { rate: number; days: number }[] = []
  const day = new Date(a.admittedAt.slice(0, 10) + 'T00:00')
  for (let i = admissionDays(a); i > 0; i--, day.setDate(day.getDate() + 1)) {
    const iso = toISODate(day)
    const rate = past.find((p) => p.until > iso)?.rate ?? a.dailyCharge
    const last = lines[lines.length - 1]
    if (last?.rate === rate) last.days++
    else lines.push({ rate, days: 1 })
  }
  return lines
}

/** Room charges keep accruing until the patient is discharged. */
export const accruedBedCharge = (a: Admission) => sum(bedCharges(a), (l) => l.rate * l.days)

export type BillState = 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled' | 'Refund due'

export interface BillTotals {
  items: number
  bed: number
  subtotal: number
  discount: number
  total: number
  received: number
  outstanding: number
  state: BillState
  cancelled: boolean
}

/** Total = line items + accrued room charge − Discount. Outstanding = Total − Received. */
export const billTotals = (db: DB, bill: Bill): BillTotals => {
  const items = sum(bill.items, (i) => i.qty * i.rate)
  const admission = bill.source === 'IPD' ? db.admissions.find((a) => a.id === bill.sourceId) : undefined
  const bed = admission ? accruedBedCharge(admission) : 0
  const subtotal = items + bed
  const cancelled = isCancelledBill(db, bill)
  // Nothing is owed on a cancelled visit; anything already paid has to go back.
  const discount = cancelled ? 0 : Math.min(bill.discount, subtotal)
  const total = cancelled ? 0 : subtotal - discount
  const received = sum(db.payments.filter((p) => p.billId === bill.id), (p) => p.amount)
  const outstanding = total - received
  const state: BillState =
    outstanding < 0 ? 'Refund due' : cancelled ? 'Cancelled' : outstanding === 0 ? 'Paid' : received > 0 ? 'Partial' : 'Unpaid'
  return { items, bed, subtotal, discount, total, received, outstanding, state, cancelled }
}

export const isCancelledBill = (db: DB, bill: Bill) =>
  bill.source === 'OPD' && db.opdVisits.find((v) => v.id === bill.sourceId)?.status === 'Cancelled'

const paymentSeq = (id: string) => Number(id.replace(/\D/g, ''))

/** Bill total and amount paid as they stood right after this payment (for reprinted receipts). */
export const balanceAt = (db: DB, payment: Payment) => {
  const bill = db.bills.find((b) => b.id === payment.billId)
  if (!bill) return null
  const paid = sum(db.payments.filter((p) => p.billId === bill.id && paymentSeq(p.id) <= paymentSeq(payment.id)), (p) => p.amount)
  const total = payment.billTotal ?? billTotals(db, bill).total
  return { total, paid, outstanding: total - paid }
}

export const bedOccupancy = (db: DB) => {
  const total = db.beds.filter((b) => b.active).length
  const taken = new Set(db.admissions.filter((a) => a.status === 'Admitted').map((a) => a.bedId))
  const occupied = db.beds.filter((b) => b.active && taken.has(b.id)).length
  return { total, occupied, free: total - occupied }
}

export const lowStock = (db: DB) => db.products.filter((p) => p.active && p.stockQty <= p.reorderLevel)

export const lookup = (db: DB) => ({
  patient: (id?: string) => db.patients.find((p) => p.id === id),
  appointment: (id?: string) => db.appointments.find((a) => a.id === id),
  opd: (id?: string) => db.opdVisits.find((v) => v.id === id),
  admission: (id?: string) => db.admissions.find((a) => a.id === id),
  ward: (id?: string) => db.wards.find((w) => w.id === id),
  bed: (id?: string) => db.beds.find((b) => b.id === id),
  product: (id?: string) => db.products.find((p) => p.id === id),
  doctor: (id?: string) => db.doctors.find((d) => d.id === id),
  doctorName: (id?: string) => db.doctors.find((d) => d.id === id)?.name ?? 'Self / Walk-in',
  userName: (id?: string) => db.users.find((u) => u.id === id)?.name ?? '—',
  billForOpd: (visitId?: string) => db.bills.find((b) => b.source === 'OPD' && b.sourceId === visitId),
  billForAdmission: (admissionId?: string) => db.bills.find((b) => b.source === 'IPD' && b.sourceId === admissionId),
})

export const passwordProblem = (db: DB, pw: string) => {
  const s = db.settings
  if (pw.length < s.passwordMinLength) return `Password must be at least ${s.passwordMinLength} characters.`
  if (s.passwordRequireNumber && !/\d/.test(pw)) return 'Password must include a number.'
  return ''
}

/** True when no earlier OPD visit exists for this patient (prints as "OPD NEW CASE"). */
export function isFirstVisit(db: Pick<DB, 'opdVisits'>, visit: Pick<OpdVisit, 'id' | 'patientId' | 'date' | 'time'>): boolean {
  const key = `${visit.date} ${visit.time ?? ''}`
  return !db.opdVisits.some((v) => v.id !== visit.id && v.patientId === visit.patientId && `${v.date} ${v.time ?? ''}` < key)
}
