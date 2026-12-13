import { DB_VERSION, type ClinicalDocKind, type DB, type Settings } from '../types'
import { DEFAULT_PERMISSIONS } from '../data/permissions'
import { supabase } from '../lib/supabase'
import type { Api } from './api'

/* Rows come from the database in snake_case; the screens use the shapes in types.ts. */
type Row = Record<string, any>
type Result<T> = PromiseLike<{ data: T; error: { message: string; code?: string } | null }>

const client = () => supabase!

/** The Render server (see /server). Without it, logins are managed in the Supabase dashboard. */
const SERVER = import.meta.env.VITE_API_URL?.replace(/\/$/, '')
export const hasServer = !!SERVER

async function callServer(path: string, body: unknown): Promise<true> {
  const { data } = await client().auth.getSession()
  const response = await fetch(SERVER + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error('Could not reach the server. It may be starting up; try again in a minute.')
  })
  if (response.ok) return true
  const problem = (await response.json().catch(() => null)) as { error?: string } | null
  throw new Error(problem?.error ?? `The server returned an error (${response.status}).`)
}

const explain = (e: { message: string; code?: string }) => {
  if (e.code === 'PGRST205' || e.code === '42P01') return 'The database is not set up yet. Run the SQL files in the supabase folder.'
  if (e.code === '42501') return "You don't have permission to make this change."
  if (e.code === '23505') return 'That value is already in use.'
  return e.message
}

async function ok<T>(query: Result<T>): Promise<T> {
  const { data, error } = await query
  if (error) throw new Error(explain(error))
  return data
}

/** Row level security hides rows instead of failing, so an update that touched nothing is an error. */
async function changed(query: { select: (columns: string) => Result<unknown> }, column = 'id'): Promise<true> {
  const rows = (await ok(query.select(column))) as unknown[] | null
  if (!rows?.length) throw new Error("You don't have permission to make this change.")
  return true
}

const PAGE = 1000

async function all(table: string, order: string, ascending = true): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const page = (await ok(client().from(table).select('*').order(order, { ascending }).range(from, from + PAGE - 1))) as Row[]
    out.push(...page)
    if (page.length < PAGE) return out
  }
}

const group = (rows: Row[], key: string) => {
  const map = new Map<string, Row[]>()
  rows.forEach((r) => map.set(r[key], [...(map.get(r[key]) ?? []), r]))
  return map
}

/** Database timestamp -> local "YYYY-MM-DDTHH:mm". */
const local = (value: string) => {
  const d = new Date(value)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

const emptyVitals = { bp: '', pulse: null, temperature: null, weight: null, height: null, spo2: null }

const SETTINGS_COLUMNS: Record<keyof Settings, string> = {
  hospitalName: 'hospital_name', tagline: 'tagline', logo: 'logo', stamp: 'stamp', letterhead: 'letterhead', mobile: 'mobile', headerDoctor: 'header_doctor',
  emergencyLine: 'emergency_line', departments: 'departments', dischargeNotes: 'discharge_notes', address: 'address', phone: 'phone', email: 'email',
  regNo: 'reg_no', invoiceTerms: 'invoice_terms', invoiceFooter: 'invoice_footer', receiptFooter: 'receipt_footer',
  prescriptionFooter: 'prescription_footer', showSignatureLine: 'show_signature_line', registrationFee: 'registration_fee',
  defaultConsultationFee: 'default_consultation_fee', permissions: 'permissions',
  receptionistCanEditBills: 'receptionist_can_edit_bills', receptionistMaxDiscountPct: 'receptionist_max_discount_pct',
  passwordMinLength: 'password_min_length', passwordRequireNumber: 'password_require_number',
}

const defaultSettings: Settings = {
  hospitalName: 'City Hospital', tagline: 'OPD · IPD · Pharmacy', logo: '', stamp: '', address: '', phone: '', email: '', regNo: '',
  invoiceTerms: '', invoiceFooter: '', receiptFooter: '', prescriptionFooter: '', showSignatureLine: true,
  registrationFee: 0, defaultConsultationFee: 0,
  permissions: DEFAULT_PERMISSIONS, receptionistCanEditBills: true, receptionistMaxDiscountPct: 10,
  passwordMinLength: 8, passwordRequireNumber: true,
}

export const emptyDB = (): DB => ({
  version: DB_VERSION,
  users: [], patients: [], doctors: [], appointments: [], wards: [], beds: [],
  admissions: [], opdVisits: [], bills: [], payments: [], payouts: [], products: [], movements: [],
  prescriptions: [], certificates: [], audit: [], settings: defaultSettings,
  seq: { patient: 0, appointment: 0, opd: 0, admission: 0, bill: 0, payment: 0, prescription: 0, certificate: 0, product: 0, movement: 0, misc: 0 },
})

const toSettings = (row: Row | undefined): Settings => {
  if (!row) return defaultSettings
  const s = Object.fromEntries(Object.entries(SETTINGS_COLUMNS).map(([key, column]) => [key, row[column]])) as unknown as Settings
  return {
    ...s,
    registrationFee: Number(s.registrationFee),
    defaultConsultationFee: Number(s.defaultConsultationFee),
    receptionistMaxDiscountPct: Number(s.receptionistMaxDiscountPct),
    passwordMinLength: s.passwordMinLength ?? defaultSettings.passwordMinLength,
    passwordRequireNumber: s.passwordRequireNumber ?? defaultSettings.passwordRequireNumber,
    permissions: { ...DEFAULT_PERMISSIONS, ...s.permissions },
  }
}

export async function loadRemote(): Promise<DB> {
  const [profiles, settings, doctors, cuts, patients, appointments, wards, beds, admissions, opd, bills, items, events, payments, products, movements, prescriptions, certificates, audit] =
    await Promise.all([
      all('profiles', 'name'), all('settings', 'id'), all('referring_doctors', 'name'), all('referral_cuts', 'doctor_id'),
      all('patients', 'id'), all('appointments', 'id'), all('wards', 'id'), all('beds', 'id'), all('admissions', 'id'),
      all('opd_visits', 'id'), all('bills', 'id'), all('bill_items', 'id'), all('bill_events', 'id'), all('payments', 'id'),
      all('products', 'id'), all('stock_movements', 'id'), all('prescriptions', 'id'), all('certificates', 'created_at', false),
      all('audit_log', 'id', false),
    ])
  // Added in migration 0010: an older database keeps working without it.
  const payouts = await all('referral_payouts', 'date', false).catch(() => [] as Row[])

  const itemsOf = group(items, 'bill_id')
  const eventsOf = group(events, 'bill_id')
  const visitByAppt = new Map(opd.filter((v) => v.appointment_id).map((v) => [v.appointment_id, v.id]))
  const cutOf = new Map(cuts.map((c) => [c.doctor_id, c]))

  return {
    ...emptyDB(),
    settings: toSettings(settings[0]),
    users: profiles.map((u) => ({
      id: u.id, name: u.name, mobile: u.mobile, email: u.email, username: u.username, password: '',
      role: u.role, active: u.active, qualification: u.qualification ?? undefined, regNo: u.reg_no ?? undefined,
    })),
    doctors: doctors.map((d) => {
      const c = cutOf.get(d.id)
      return {
        id: d.id, name: d.name, speciality: d.speciality, mobile: d.mobile, clinic: d.clinic, address: d.address, active: d.active,
        cut: c && {
          percent: Number(c.percent ?? (c.type === 'percent' ? c.value : 0)), flat: Number(c.flat ?? (c.type === 'flat' ? c.value : 0)),
          past: c.past ?? [], approvedBy: c.approved_by, approvedAt: local(c.approved_at),
        },
      }
    }),
    patients: patients.map((p) => ({
      id: p.id, name: p.name, age: p.age, dob: p.dob ?? undefined, gender: p.gender, mobile: p.mobile, address: p.address,
      bloodGroup: p.blood_group ?? undefined, allergies: p.allergies || undefined, emergencyContact: p.emergency_contact || undefined,
      referringDoctorId: p.referring_doctor_id ?? '', registeredOn: p.registered_on,
    })),
    appointments: appointments.map((a) => ({
      id: a.id, patientId: a.patient_id, date: a.date, time: a.time.slice(0, 5), doctorId: a.doctor_id,
      referringDoctorId: a.referring_doctor_id ?? '', reason: a.reason, notes: a.notes, status: a.status,
      opdVisitId: visitByAppt.get(a.id), cancelled: a.cancelled,
    })),
    wards: wards.map((w) => ({ id: w.id, name: w.name, type: w.type, floor: w.floor, active: w.active })),
    beds: beds.map((b) => ({ id: b.id, wardId: b.ward_id, code: b.code, dailyCharge: Number(b.daily_charge), active: b.active })),
    admissions: admissions.map((a) => ({
      id: a.id, patientId: a.patient_id, bedId: a.bed_id, doctorId: a.doctor_id, admittedAt: local(a.admitted_at),
      dischargedAt: a.discharged_at ? local(a.discharged_at) : undefined, diagnosis: a.diagnosis, notes: a.notes,
      dailyCharge: Number(a.daily_charge), status: a.status, mediclaim: a.mediclaim ?? false, pastCharges: a.past_charges ?? [], createdBy: a.created_by ?? '',
    })),
    opdVisits: opd.map((v) => ({
      id: v.id, patientId: v.patient_id, doctorId: v.doctor_id, appointmentId: v.appointment_id ?? undefined,
      date: v.date, time: v.time.slice(0, 5), token: v.token, status: v.status, chiefComplaint: v.chief_complaint,
      vitals: { ...emptyVitals, ...(v.vitals ?? {}) }, diagnosis: v.diagnosis, notes: v.notes,
      consultationFee: Number(v.consultation_fee), billId: v.bill_id ?? undefined,
    })),
    bills: bills.map((b) => ({
      id: b.id, source: b.source, sourceId: b.source_id, patientId: b.patient_id, date: b.date,
      items: (itemsOf.get(b.id) ?? []).map((i) => ({
        id: i.id, kind: i.kind, description: i.description, qty: Number(i.qty), rate: Number(i.rate), productId: i.product_id ?? undefined, stockTaken: i.stock_taken ?? false,
      })),
      discount: Number(b.discount), discountReason: b.discount_reason, createdBy: b.created_by ?? '',
      history: (eventsOf.get(b.id) ?? []).map((e) => ({ at: local(e.at), by: e.by ?? '', note: e.note })),
    })),
    payments: payments.map((p) => ({
      id: p.id, billId: p.bill_id, patientId: p.patient_id, amount: Number(p.amount), method: p.method,
      reference: p.reference, date: p.date, receivedBy: p.received_by, note: p.note || undefined,
      reverses: p.reverses ?? undefined, billTotal: p.bill_total == null ? undefined : Number(p.bill_total),
    })),
    payouts: payouts.map((p) => ({
      id: p.id, doctorId: p.doctor_id, amount: Number(p.amount), method: p.method, note: p.note, date: p.date, recordedBy: p.recorded_by,
    })),
    products: products.map((p) => ({
      id: p.id, name: p.name, category: p.category, unit: p.unit, price: Number(p.price), cost: Number(p.cost),
      stockQty: Number(p.stock_qty), reorderLevel: Number(p.reorder_level), active: p.active,
    })),
    movements: movements.map((m) => ({
      id: m.id, productId: m.product_id, type: m.type, qty: Number(m.qty), reason: m.reason,
      refId: m.ref_id ?? undefined, at: local(m.at), by: m.by ?? '',
    })),
    prescriptions: prescriptions.map((p) => ({
      id: p.id, source: p.source, sourceId: p.source_id, patientId: p.patient_id, doctorId: p.doctor_id, date: p.date,
      kind: (p.kind ?? 'prescription') as ClinicalDocKind,
      strokes: p.strokes ?? [], image: p.image ?? '', notes: p.notes,
      createdAt: local(p.created_at), updatedAt: local(p.updated_at),
    })),
    certificates: certificates.map((c) => ({
      id: c.id, type: c.type, patientId: c.patient_id, doctorId: c.doctor_id, date: c.date,
      serialNo: c.serial_no || c.id, diagnosis: c.diagnosis ?? '', sinceDays: c.since_days ?? '',
      treatmentFrom: c.treatment_from ?? '', treatmentTo: c.treatment_to ?? '', restFor: c.rest_for ?? '',
      fitFrom: c.fit_from ?? '', admittedOn: c.admitted_on ?? '', dischargedOn: c.discharged_on ?? '', remarks: c.remarks ?? '',
      createdAt: local(c.created_at),
    })),
    audit: audit.map((a) => ({ id: String(a.id), at: local(a.at), userId: a.user_id ?? '', action: a.action, detail: a.detail })),
  }
}

export const remoteApi = (userId: () => string): Api => {
  const from = (table: string) => client().from(table)
  return {
    savePatient: async (p) => {
      const row = {
        name: p.name, age: p.age, dob: p.dob || null, gender: p.gender, mobile: p.mobile, address: p.address,
        blood_group: p.bloodGroup || null, allergies: p.allergies ?? '', emergency_contact: p.emergencyContact ?? '',
        referring_doctor_id: p.referringDoctorId || null, registered_on: p.registeredOn,
      }
      if (p.id) {
        await changed(from('patients').update(row).eq('id', p.id))
        return p.id
      }
      const saved = (await ok(from('patients').insert(row).select('id').single())) as Row
      return saved.id
    },
    saveAppointment: async (a) => {
      const row = {
        patient_id: a.patientId, date: a.date, time: a.time, doctor_id: a.doctorId,
        referring_doctor_id: a.referringDoctorId || null, reason: a.reason, notes: a.notes,
        status: a.status, cancelled: a.status === 'Cancelled',
      }
      if (a.id) {
        await changed(from('appointments').update(row).eq('id', a.id))
        return a.id
      }
      const saved = (await ok(from('appointments').insert(row).select('id').single())) as Row
      return saved.id
    },
    setAppointmentStatus: (id, status) => changed(from('appointments').update({ status, cancelled: status === 'Cancelled' }).eq('id', id)),
    cancelAppointment: (id) => changed(from('appointments').update({ status: 'Cancelled', cancelled: true }).eq('id', id)),
    saveReferringDoctor: async (d, id) => {
      const row = { name: d.name, speciality: d.speciality, mobile: d.mobile, clinic: d.clinic, address: d.address, active: d.active }
      if (id) return changed(from('referring_doctors').update(row).eq('id', id))
      await ok(from('referring_doctors').insert(row))
      return true
    },
    setReferralCut: (doctorId, percent, flat) =>
      changed(from('referral_cuts').upsert({ doctor_id: doctorId, percent, flat, approved_by: userId(), approved_at: new Date().toISOString() }), 'doctor_id'),
    addReferralPayout: async (p) => {
      await ok(from('referral_payouts').insert({
        doctor_id: p.doctorId, amount: p.amount, method: p.method, note: p.note, date: p.date, recorded_by: userId(),
      }))
      return true
    },
    startOpdVisit: async (input) => {
      const sameDay = (await ok(from('opd_visits').select('id').eq('date', input.date))) as Row[]
      const row = {
        patient_id: input.patientId, doctor_id: input.doctorId, appointment_id: input.appointmentId || null,
        date: input.date, time: input.time, token: sameDay.length + 1, status: 'Waiting', chief_complaint: input.chiefComplaint,
        vitals: input.vitals, diagnosis: input.diagnosis, notes: input.notes, consultation_fee: input.consultationFee,
      }
      const saved = (await ok(from('opd_visits').insert(row).select('id').single())) as Row
      if (input.appointmentId) await ok(from('appointments').update({ status: 'In Consultation' }).eq('id', input.appointmentId))
      return saved.id
    },
    saveOpdVisit: async (visitId, input) => {
      const row = {
        date: input.date, time: input.time, chief_complaint: input.chiefComplaint, vitals: input.vitals,
        diagnosis: input.diagnosis, notes: input.notes, consultation_fee: input.consultationFee, doctor_id: input.doctorId,
      }
      await changed(from('opd_visits').update(row).eq('id', visitId))
      return visitId
    },
    setOpdStatus: (visitId, status) => changed(from('opd_visits').update({ status }).eq('id', visitId)),
    saveAdmission: async (input) => {
      const row = {
        patient_id: input.patientId, bed_id: input.bedId, doctor_id: input.doctorId,
        admitted_at: new Date(input.admittedAt).toISOString(), diagnosis: input.diagnosis, notes: input.notes,
        daily_charge: input.dailyCharge, mediclaim: input.mediclaim ?? false,
      }
      if (input.id) {
        await changed(from('admissions').update(row).eq('id', input.id))
        return input.id
      }
      const saved = (await ok(from('admissions').insert({ ...row, status: 'Admitted', created_by: userId() }).select('id').single())) as Row
      return saved.id
    },
    dischargeAdmission: (id) => changed(from('admissions').update({ discharged_at: new Date().toISOString(), status: 'Discharged' }).eq('id', id)),
    saveWard: async (w, id) => {
      const row = { name: w.name, type: w.type, floor: w.floor, active: w.active }
      if (id) return changed(from('wards').update(row).eq('id', id))
      await ok(from('wards').insert(row))
      return true
    },
    saveBed: async (b, id) => {
      const row = { ward_id: b.wardId, code: b.code, daily_charge: b.dailyCharge, active: b.active }
      if (id) return changed(from('beds').update(row).eq('id', id))
      await ok(from('beds').insert(row))
      return true
    },
    setBillDiscount: (billId, discount, reason) => changed(from('bills').update({ discount, discount_reason: reason }).eq('id', billId)),
    addBillItem: async (billId, item) => {
      await ok(from('bill_items').insert({
        bill_id: billId, kind: item.kind, description: item.description, qty: item.qty, rate: item.rate, product_id: item.productId ?? null,
      }))
      return true
    },
    removeBillItem: async (billId, itemId) => {
      await ok(from('bill_items').delete().eq('id', itemId).eq('bill_id', billId))
      return true
    },
    addPayment: async (p) => {
      const bill = (await ok(from('bills').select('patient_id').eq('id', p.billId).single())) as Row
      const saved = (await ok(from('payments').insert({
        bill_id: p.billId, patient_id: bill.patient_id, amount: p.amount, method: p.method, reference: p.reference,
        date: p.date, received_by: p.receivedBy,
      }).select('id').single())) as Row
      return saved.id
    },
    // The database checks the amount, the admin role and that a payment is cancelled only once.
    addRefund: async (r) => {
      const bill = (await ok(from('bills').select('patient_id').eq('id', r.billId).single())) as Row
      const saved = (await ok(from('payments').insert({
        bill_id: r.billId, patient_id: bill.patient_id, amount: -r.amount, method: r.method, reference: r.reference,
        note: r.note, received_by: userId(),
      }).select('id').single())) as Row
      return saved.id
    },
    reversePayment: async (paymentId, note) => {
      const p = (await ok(from('payments').select('*').eq('id', paymentId).single())) as Row
      const saved = (await ok(from('payments').insert({
        bill_id: p.bill_id, patient_id: p.patient_id, amount: -Number(p.amount), method: p.method, reference: p.reference,
        note, reverses: paymentId, received_by: userId(),
      }).select('id').single())) as Row
      return saved.id
    },
    saveProduct: async (p, id) => {
      const row = {
        name: p.name, category: p.category, unit: p.unit, price: p.price, cost: p.cost,
        stock_qty: p.stockQty, reorder_level: p.reorderLevel, active: p.active,
      }
      if (id) return changed(from('products').update(row).eq('id', id))
      await ok(from('products').insert(row))
      return true
    },
    setProductActive: (id, active) => changed(from('products').update({ active }).eq('id', id)),
    adjustStock: async (input) => {
      const { error } = await client().rpc('adjust_stock', {
        p_product_id: input.productId, p_type: input.type, p_qty: input.qty, p_reason: input.reason, p_ref: input.refId ?? null,
      })
      if (error) throw new Error(explain(error))
      return true
    },
    savePrescription: async (input, id) => {
      const row = {
        source: input.source, source_id: input.sourceId, patient_id: input.patientId, doctor_id: input.doctorId,
        date: input.date, kind: input.kind ?? 'prescription', strokes: input.strokes, image: input.image, notes: input.notes,
        updated_at: new Date().toISOString(),
      }
      if (id) {
        await changed(from('prescriptions').update(row).eq('id', id))
        return id
      }
      const saved = (await ok(from('prescriptions').insert(row).select('id').single())) as Row
      return saved.id
    },
    saveCertificate: async (input) => {
      const row = {
        type: input.type, patient_id: input.patientId, doctor_id: input.doctorId, date: input.date,
        diagnosis: input.diagnosis, since_days: input.sinceDays,
        treatment_from: input.treatmentFrom || null, treatment_to: input.treatmentTo || null, rest_for: input.restFor,
        fit_from: input.fitFrom || null, admitted_on: input.admittedOn || null, discharged_on: input.dischargedOn || null,
        remarks: input.remarks ?? '',
      }
      if (input.id) {
        await changed(from('certificates').update(row).eq('id', input.id))
        return input.id
      }
      const saved = (await ok(from('certificates').insert(row).select('id').single())) as Row
      return saved.id
    },
    saveSettings: (patch) => {
      const row = Object.fromEntries(Object.entries(patch).map(([key, value]) => [SETTINGS_COLUMNS[key as keyof Settings], value]))
      return changed(from('settings').update(row).eq('id', 1))
    },
    saveStaff: async (s, id) => {
      const row = { name: s.name, mobile: s.mobile, username: s.username, role: s.role, qualification: s.qualification || null, reg_no: s.regNo || null }
      if (id) return changed(from('profiles').update({ ...row, active: s.active }).eq('id', id))
      if (hasServer && s.password) return callServer('/staff', s)
      await ok(client().rpc('add_staff', {
        p_email: s.email, p_name: s.name, p_mobile: s.mobile, p_username: s.username, p_role: s.role,
        p_qualification: row.qualification, p_reg_no: row.reg_no,
      }))
      return true
    },
    setStaffActive: (id, active) => changed(from('profiles').update({ active }).eq('id', id)),
    resetPassword: (id, password) =>
      hasServer
        ? callServer(`/staff/${id}/password`, { password })
        : Promise.reject(new Error('Reset passwords in Supabase under Authentication > Users.')),
    changeOwnPassword: async (current, next) => {
      const { data } = await client().auth.getUser()
      const check = await client().auth.signInWithPassword({ email: data.user?.email ?? '', password: current })
      if (check.error) throw new Error('Current password is incorrect.')
      const { error } = await client().auth.updateUser({ password: next })
      if (error) throw new Error(error.message)
      return true
    },
  }
}