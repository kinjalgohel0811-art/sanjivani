import type { Bill, DB, ReferralCut, ReferralRate, ReferringDoctor } from '../types'
import { isCancelledBill } from './domain'
import { inRange, makeRange, sum, type DateRange } from './utils'

/** The doctor who referred this bill: the appointment's choice, else the patient's. */
export const referrerOf = (db: DB, bill: Bill): string => {
  const visit = bill.source === 'OPD' ? db.opdVisits.find((v) => v.id === bill.sourceId) : undefined
  const appointment = visit?.appointmentId ? db.appointments.find((a) => a.id === visit.appointmentId) : undefined
  return appointment?.referringDoctorId || db.patients.find((p) => p.id === bill.patientId)?.referringDoctorId || ''
}

/** Demo data saved earlier holds `{ type, value }` instead of `{ percent, flat }`. */
const asRate = (r: ReferralRate | { type?: string; value?: number }): ReferralRate =>
  'percent' in r ? r : { percent: r.type === 'percent' ? (r.value ?? 0) : 0, flat: r.type === 'flat' ? (r.value ?? 0) : 0 }

export const currentRate = (cut?: ReferralCut): ReferralRate => (cut ? asRate(cut) : { percent: 0, flat: 0 })

/** The rate in force on a bill's date, so changing a doctor's share does not rewrite old bills. */
export const rateOn = (cut: ReferralCut | undefined, date: string): ReferralRate => {
  const past = [...(cut?.past ?? [])].sort((a, b) => a.until.localeCompare(b.until)).find((p) => p.until > date)
  return past ?? currentRate(cut)
}

export const describeRate = (r: ReferralRate) =>
  [r.percent > 0 && `${r.percent}% of patient payments`, r.flat > 0 && `₹${r.flat} per referred bill`].filter(Boolean).join(' + ') || 'Not set'

export interface ReferralRow {
  bill: Bill
  date: string
  patientId: string
  paid: number
  share: number
}

const round = (n: number) => Math.round(n * 100) / 100

/**
 * One row per referred bill with money in the period. The percentage follows payment dates
 * (refunds reduce it); the fixed amount is counted once, on the bill's first payment.
 */
export function referralRows(db: DB, doctor: ReferringDoctor, range: DateRange): ReferralRow[] {
  return db.bills
    .filter((b) => referrerOf(db, b) === doctor.id && !isCancelledBill(db, b))
    .flatMap((bill) => {
      const payments = db.payments.filter((p) => p.billId === bill.id).sort((a, b) => a.date.localeCompare(b.date))
      const inPeriod = payments.filter((p) => inRange(p.date, range))
      const paid = sum(inPeriod, (p) => p.amount)
      const rate = rateOn(doctor.cut, bill.date)
      const first = payments.find((p) => p.amount > 0)
      const flat = first && inRange(first.date, range) && sum(payments, (p) => p.amount) > 0 ? rate.flat : 0
      const share = round((paid * rate.percent) / 100 + flat)
      return paid || share ? [{ bill, date: bill.date, patientId: bill.patientId, paid, share }] : []
    })
    .sort((a, b) => b.bill.id.localeCompare(a.bill.id))
}

/** Totals for the period, plus what is still owed to the doctor overall. */
export function referralSummary(db: DB, doctor: ReferringDoctor, range: DateRange) {
  const rows = referralRows(db, doctor, range)
  const payouts = (db.payouts ?? []).filter((p) => p.doctorId === doctor.id)
  const earnedEver = sum(referralRows(db, doctor, makeRange('all')), (r) => r.share)
  return {
    rows,
    patients: new Set(rows.map((r) => r.patientId)).size,
    paid: sum(rows, (r) => r.paid),
    share: round(sum(rows, (r) => r.share)),
    given: sum(payouts.filter((p) => inRange(p.date, range)), (p) => p.amount),
    pending: round(earnedEver - sum(payouts, (p) => p.amount)),
  }
}
