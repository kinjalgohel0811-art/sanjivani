import {
  ROLE_LABEL,
  type Admission, type Appointment, type AppointmentStatus, type Bed, type BillItem, type Certificate, type DB,
  type MovementType, type OpdStatus, type OpdVisit, type Patient, type Payment, type Prescription, type Product,
  type ReferringDoctor, type Role, type Settings, type Ward,
} from '../types'
import { nowStamp, today } from '../lib/utils'
import { admissionDays, billTotals } from '../lib/domain'

export const audit = (db: DB, userId: string, action: string, detail: string) => {
  db.audit.unshift({ id: `AU-${++db.seq.misc}`, at: nowStamp(), userId, action, detail })
}

export const savePatient = (db: DB, input: Omit<Patient, 'id'> & { id?: string }): string => {
  if (input.id) {
    const i = db.patients.findIndex((p) => p.id === input.id)
    db.patients[i] = { ...input, id: input.id }
    return input.id
  }
  const id = `PT-${++db.seq.patient}`
  db.patients.push({ ...input, id })
  return id
}

/** Creates or updates an appointment. Status changes go through setAppointmentStatus. */
export const saveAppointment = (db: DB, userId: string, input: Omit<Appointment, 'id' | 'cancelled' | 'opdVisitId'> & { id?: string }): string => {
  const { id: existingId, ...rest } = input
  const prev = db.appointments.find((a) => a.id === existingId)
  if (prev) {
    Object.assign(prev, rest)
    audit(db, userId, 'Appointment updated', `${prev.id} · ${rest.date} ${rest.time}`)
    return prev.id
  }
  const id = `AP-${++db.seq.appointment}`
  db.appointments.push({ ...rest, id, cancelled: rest.status === 'Cancelled' })
  audit(db, userId, 'Appointment booked', `${id} · ${rest.date} ${rest.time}`)
  return id
}

export const setAppointmentStatus = (db: DB, userId: string, appointmentId: string, status: AppointmentStatus) => {
  const a = db.appointments.find((x) => x.id === appointmentId)
  if (!a) return
  a.status = status
  a.cancelled = status === 'Cancelled'
  audit(db, userId, 'Appointment status', `${appointmentId}: ${status}`)
}

export const cancelAppointment = (db: DB, userId: string, appointmentId: string) => {
  const a = db.appointments.find((x) => x.id === appointmentId)
  if (!a) return
  a.status = 'Cancelled'
  a.cancelled = true
  audit(db, userId, 'Appointment cancelled', appointmentId)
}

export const saveReferringDoctor = (db: DB, userId: string, input: Omit<ReferringDoctor, 'id' | 'cut'>, id?: string) => {
  const prev = id ? db.doctors.find((d) => d.id === id) : undefined
  if (prev) {
    Object.assign(prev, input)
    return audit(db, userId, 'Referring doctor updated', `${id} · ${input.name}`)
  }
  const newId = `D-${++db.seq.misc}`
  db.doctors.push({ ...input, id: newId })
  audit(db, userId, 'Referring doctor added', `${newId} · ${input.name}`)
}

export const setReferralCut = (db: DB, userId: string, doctorId: string, type: 'percent' | 'flat', value: number) => {
  const doctor = db.doctors.find((x) => x.id === doctorId)
  if (!doctor) return
  doctor.cut = { type, value, approvedBy: userId, approvedAt: nowStamp() }
  audit(db, userId, 'Referral cut', `${doctorId}: ${doctor.name} set to ${type === 'percent' ? `${value}%` : `₹${value} per referral`}`)
}

export interface OpdInput extends Omit<OpdVisit, 'id' | 'token' | 'status' | 'billId'> {
  id?: string
}

/** Creates an OPD visit with the day's token and opens the consultation bill for it. */
export const startOpdVisit = (db: DB, userId: string, input: OpdInput): string => {
  const { id: _ignored, ...rest } = input
  const token = db.opdVisits.filter((v) => v.date === rest.date).length + 1
  const id = `OP-${++db.seq.opd}`
  const billId = `BILL-${++db.seq.bill}`
  db.opdVisits.push({ ...rest, id, token, status: 'Waiting', billId })
  db.bills.push({
    id: billId, source: 'OPD', sourceId: id, patientId: rest.patientId, date: rest.date,
    items: [{ id: `IT-${++db.seq.misc}`, kind: 'Consultation', description: 'Consultation fee', qty: 1, rate: rest.consultationFee }],
    discount: 0, discountReason: '', createdBy: userId, history: [{ at: nowStamp(), by: userId, note: 'Bill created' }],
  })
  if (rest.appointmentId) {
    const appt = db.appointments.find((a) => a.id === rest.appointmentId)
    if (appt) appt.opdVisitId = id
  }
  audit(db, userId, 'OPD visit started', `${id} · token ${token}`)
  return id
}

/** Updates a visit and keeps its consultation charge in step with the bill. */
export const saveOpdVisit = (db: DB, userId: string, visitId: string, input: OpdInput): string => {
  const visit = db.opdVisits.find((x) => x.id === visitId)
  if (!visit) return ''
  const { id: _ignored, ...rest } = input
  Object.assign(visit, rest)
  const bill = db.bills.find((b) => b.id === visit.billId)
  const item = bill?.items.find((i) => i.kind === 'Consultation')
  if (bill && item && item.rate !== visit.consultationFee) {
    item.rate = visit.consultationFee
    bill.history.push({ at: nowStamp(), by: userId, note: `Consultation fee set to ₹${visit.consultationFee}` })
  }
  audit(db, userId, 'OPD visit saved', visitId)
  return visitId
}

/** Cancelling a visit also cancels the appointment it came from. */
export const setOpdStatus = (db: DB, userId: string, visitId: string, status: OpdStatus) => {
  const visit = db.opdVisits.find((x) => x.id === visitId)
  if (!visit) return
  visit.status = status
  if (status === 'Cancelled') {
    const appt = db.appointments.find((a) => a.id === visit.appointmentId)
    if (appt) {
      appt.status = 'Cancelled'
      appt.cancelled = true
    }
  }
  audit(db, userId, 'OPD status', `${visitId}: ${status}`)
}

/**
 * Admits a patient. A patient can only have one active admission, and a bed can only
 * be taken by one. Every admission opens an IPD bill; room charges accrue on it.
 */
export const saveAdmission = (db: DB, userId: string, input: Omit<Admission, 'id' | 'status' | 'dischargedAt' | 'createdBy'> & { id?: string }): string => {
  const { id: existingId, ...rest } = input
  const clash = db.admissions.find((a) => a.status === 'Admitted' && a.id !== existingId && (a.patientId === rest.patientId || a.bedId === rest.bedId))
  if (clash) {
    if (clash.patientId === rest.patientId) throw new Error(`This patient already has an active admission (${clash.id}).`)
    throw new Error('That bed is already occupied by another patient.')
  }
  const prev = existingId ? db.admissions.find((a) => a.id === existingId) : undefined
  if (prev) {
    Object.assign(prev, rest)
    audit(db, userId, 'Admission updated', `${prev.id} · bed ${rest.bedId}`)
    return prev.id
  }
  const id = `IPD-${++db.seq.admission}`
  db.admissions.push({ ...rest, id, status: 'Admitted', createdBy: userId })
  db.bills.push({
    id: `BILL-${++db.seq.bill}`, source: 'IPD', sourceId: id, patientId: rest.patientId, date: today(),
    items: [], discount: 0, discountReason: '', createdBy: userId, history: [{ at: nowStamp(), by: userId, note: 'Bill created' }],
  })
  audit(db, userId, 'Patient admitted', `${id} · bed ${rest.bedId}`)
  return id
}

export const dischargeAdmission = (db: DB, userId: string, admissionId: string) => {
  const a = db.admissions.find((x) => x.id === admissionId)
  if (!a || a.status === 'Discharged') return
  a.dischargedAt = nowStamp()
  a.status = 'Discharged'
  audit(db, userId, 'Patient discharged', `${admissionId} after ${admissionDays(a)} day(s)`)
}

export const saveWard = (db: DB, userId: string, input: Omit<Ward, 'id'> & { id?: string }, id?: string) => {
  const { id: _ignored, ...rest } = input
  const prev = id ? db.wards.find((w) => w.id === id) : undefined
  if (prev) {
    Object.assign(prev, rest)
    return audit(db, userId, 'Ward updated', rest.name)
  }
  db.wards.push({ ...rest, id: `WRD-${++db.seq.misc}` })
  audit(db, userId, 'Ward added', rest.name)
}

export const saveBed = (db: DB, userId: string, input: Omit<Bed, 'id'> & { id?: string }, id?: string) => {
  const { id: _ignored, ...rest } = input
  const prev = id ? db.beds.find((b) => b.id === id) : undefined
  if (prev) {
    Object.assign(prev, rest)
    return audit(db, userId, 'Bed updated', `${rest.code} · ₹${rest.dailyCharge}`)
  }
  db.beds.push({ ...rest, id: `BED-${++db.seq.misc}` })
  audit(db, userId, 'Bed added', `${rest.code} · ₹${rest.dailyCharge}`)
}

export const setBillDiscount = (db: DB, userId: string, billId: string, discount: number, reason: string) => {
  const b = db.bills.find((x) => x.id === billId)
  if (!b) return
  const before = b.discount
  b.discount = discount
  b.discountReason = reason
  b.history.push({ at: nowStamp(), by: userId, note: `Discount changed from ₹${before} to ₹${discount}${reason ? ` — ${reason}` : ''}` })
  audit(db, userId, 'Bill discount', `${billId}: ₹${before} → ₹${discount}`)
}

/** Adds a line item (procedure, pharmacy product or other charge) to a bill. */
export const addBillItem = (db: DB, userId: string, billId: string, input: Omit<BillItem, 'id'>) => {
  const b = db.bills.find((x) => x.id === billId)
  if (!b) throw new Error('That bill no longer exists.')
  if (!input.description.trim()) throw new Error('Enter a description for the charge.')
  if (!(input.qty > 0) || !(input.rate >= 0)) throw new Error('Quantity and rate must be positive.')
  b.items.push({ ...input, id: `IT-${++db.seq.misc}` })
  b.history.push({ at: nowStamp(), by: userId, note: `Added ${input.qty} × ${input.description} @ ₹${input.rate}` })
  audit(db, userId, 'Bill charge added', `${billId}: ${input.description} ₹${input.qty * input.rate}`)
}

/** Removes a chargeable line item from a bill. The consultation and room lines stay put. */
export const removeBillItem = (db: DB, userId: string, billId: string, itemId: string) => {
  const b = db.bills.find((x) => x.id === billId)
  if (!b) return
  const item = b.items.find((i) => i.id === itemId)
  if (!item) return
  b.items = b.items.filter((i) => i.id !== itemId)
  b.history.push({ at: nowStamp(), by: userId, note: `Removed ${item.description}` })
  audit(db, userId, 'Bill charge removed', `${billId}: ${item.description}`)
}

export const addPayment = (db: DB, input: Omit<Payment, 'id' | 'patientId'>): string => {
  const bill = db.bills.find((b) => b.id === input.billId)
  if (!bill) throw new Error('That bill no longer exists.')
  const due = billTotals(db, bill).outstanding
  if (input.amount <= 0 || input.amount > due) throw new Error('Payment amount must be between 1 and the outstanding balance.')
  const id = `PAY-${++db.seq.payment}`
  db.payments.push({ ...input, id, patientId: bill.patientId })
  bill.history.push({ at: nowStamp(), by: input.receivedBy, note: `${input.method} payment ₹${input.amount} (${id})` })
  return id
}

export const saveProduct = (db: DB, userId: string, input: Omit<Product, 'id'> & { id?: string }, id?: string) => {
  const { id: _ignored, ...rest } = input
  const prev = id ? db.products.find((p) => p.id === id) : undefined
  if (prev) {
    if (prev.price !== rest.price) audit(db, userId, 'Price changed', `${rest.name}: ₹${prev.price} → ₹${rest.price}`)
    Object.assign(prev, rest)
    return
  }
  const newId = `PRD-${++db.seq.product}`
  db.products.push({ ...rest, id: newId })
  audit(db, userId, 'Product added', `${rest.name} (${newId})`)
}

export const setProductActive = (db: DB, userId: string, id: string, active: boolean) => {
  const p = db.products.find((x) => x.id === id)
  if (!p) return
  p.active = active
  audit(db, userId, active ? 'Product activated' : 'Product deactivated', p.name)
}

/** Stock in/out with a movement record. An Out can never take the stock below zero. */
export const adjustStock = (db: DB, userId: string, input: { productId: string; type: MovementType; qty: number; reason: string; refId?: string }) => {
  const p = db.products.find((x) => x.id === input.productId)
  if (!p) throw new Error('Product not found.')
  if (!Number.isFinite(input.qty) || input.qty <= 0) throw new Error('Quantity must be greater than zero.')
  if (input.type === 'Out' && input.qty > p.stockQty) throw new Error(`Only ${p.stockQty} ${p.unit} in stock.`)
  p.stockQty += input.type === 'In' ? input.qty : -input.qty
  db.movements.push({
    id: `MV-${++db.seq.movement}`, productId: p.id, type: input.type, qty: input.qty,
    reason: input.reason, refId: input.refId, at: nowStamp(), by: userId,
  })
  audit(db, userId, `Stock ${input.type.toLowerCase()}`, `${p.name}: ${input.qty} ${p.unit} — ${input.reason}`)
}

export const savePrescription = (db: DB, userId: string, input: Omit<Prescription, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }, id?: string): string => {
  const { id: _ignored, ...rest } = input
  const kind = rest.kind ?? 'prescription'
  const prev = id ? db.prescriptions.find((x) => x.id === id) : undefined
  if (prev) {
    Object.assign(prev, rest, { kind, updatedAt: nowStamp() })
    return prev.id
  }
  const newId = `RX-${++db.seq.prescription}`
  db.prescriptions.push({ ...rest, kind, id: newId, createdAt: nowStamp(), updatedAt: nowStamp() })
  const label = kind === 'case_sheet' ? 'Case sheet saved' : kind === 'discharge_summary' ? 'Discharge summary saved' : 'Prescription saved'
  audit(db, userId, label, `${newId} for ${rest.patientId}`)
  return newId
}

export const saveCertificate = (db: DB, userId: string, input: Omit<Certificate, 'id' | 'serialNo' | 'createdAt'> & { id?: string }): string => {
  const { id: existingId, ...rest } = input
  const prev = existingId ? db.certificates.find((c) => c.id === existingId) : undefined
  if (prev) {
    Object.assign(prev, rest)
    audit(db, userId, 'Certificate updated', `${prev.id} · ${rest.type} · ${rest.patientId}`)
    return prev.id
  }
  const id = `CERT-${++db.seq.certificate}`
  db.certificates.push({ ...rest, id, serialNo: id, createdAt: nowStamp() })
  audit(db, userId, 'Certificate issued', `${id} · ${rest.type} · ${rest.patientId}`)
  return id
}

export const saveSettings = (db: DB, userId: string, patch: Partial<Settings>, note: string) => {
  Object.assign(db.settings, patch)
  audit(db, userId, 'Settings changed', note)
}

export interface StaffInput {
  name: string; mobile: string; email: string; username: string; password: string
  role: Role; active: boolean; qualification: string; regNo: string
}

export const saveStaff = (db: DB, userId: string, input: StaffInput, id?: string) => {
  if (!id) {
    db.users.push({ ...input, id: `U-${++db.seq.misc}` })
    return audit(db, userId, 'Staff added', `${input.username} (${ROLE_LABEL[input.role]})`)
  }
  const u = db.users.find((x) => x.id === id)
  if (!u) return
  if (u.role !== input.role) audit(db, userId, 'Role changed', `${u.username}: ${ROLE_LABEL[u.role]} → ${ROLE_LABEL[input.role]}`)
  const { password: _unused, ...rest } = input
  Object.assign(u, rest)
}

export const setStaffActive = (db: DB, userId: string, id: string, active: boolean) => {
  const u = db.users.find((x) => x.id === id)
  if (!u) return
  u.active = active
  audit(db, userId, active ? 'Staff activated' : 'Staff deactivated', u.username)
}

export const resetPassword = (db: DB, userId: string, id: string, password: string) => {
  const u = db.users.find((x) => x.id === id)
  if (!u) return
  u.password = password
  audit(db, userId, 'Password reset', u.username)
}

export const changeOwnPassword = (db: DB, userId: string, current: string, next: string) => {
  const u = db.users.find((x) => x.id === userId)
  if (!u) throw new Error('No signed-in user.')
  if (u.password !== current) throw new Error('Current password is incorrect.')
  u.password = next
}
