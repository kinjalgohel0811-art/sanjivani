export type Role = 'admin' | 'receptionist'

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Doctor / Owner',
  receptionist: 'Receptionist',
}

export type ModuleKey =
  | 'dashboard' | 'patients' | 'appointments' | 'opd' | 'ipd' | 'certificates' | 'referrals'
  | 'billing' | 'payments' | 'products' | 'analytics' | 'staff' | 'settings'

export interface User {
  id: string
  name: string
  mobile: string
  email: string
  username: string
  password: string
  role: Role
  active: boolean
  qualification?: string
  regNo?: string
}

export type Gender = 'Male' | 'Female' | 'Other'
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'

export interface Patient {
  id: string
  name: string
  age: number
  dob?: string
  gender: Gender
  mobile: string
  address: string
  bloodGroup?: BloodGroup
  allergies?: string
  emergencyContact?: string
  referringDoctorId: string
  registeredOn: string
}

/** External referral doctor — same model as the CT-scan app. Never applied to a bill unless the cut feature is on. */
export interface ReferringDoctor {
  id: string
  name: string
  speciality: string
  mobile: string
  clinic: string
  address: string
  active: boolean
  cut?: ReferralCut
}

/** The doctor's share: a percentage of what the patient pays, a fixed ₹ per referred bill, or both. */
export interface ReferralRate {
  percent: number
  flat: number
}

export interface ReferralCut extends ReferralRate {
  approvedBy: string
  approvedAt: string
  /** Earlier rates: each covered bills dated before `until`. */
  past?: (ReferralRate & { until: string })[]
}

/** Money actually handed to a referring doctor. */
export interface ReferralPayout {
  id: string
  doctorId: string
  amount: number
  method: PayMethod
  note: string
  date: string
  recordedBy: string
}

export type AppointmentStatus = 'Booked' | 'Arrived' | 'In Consultation' | 'Completed' | 'Cancelled'

export interface Appointment {
  id: string
  patientId: string
  date: string
  time: string
  doctorId: string
  referringDoctorId: string
  reason: string
  notes: string
  status: AppointmentStatus
  opdVisitId?: string
  cancelled: boolean
}

export type WardType = 'General' | 'Private' | 'Semi-Private' | 'ICU'

export interface Ward { id: string; name: string; type: WardType; floor: string; active: boolean }
export interface Bed { id: string; wardId: string; code: string; dailyCharge: number; active: boolean }

export type AdmissionStatus = 'Admitted' | 'Discharged'

export interface Admission {
  id: string
  patientId: string
  bedId: string
  doctorId: string
  admittedAt: string
  dischargedAt?: string
  diagnosis: string
  notes: string
  dailyCharge: number
  status: AdmissionStatus
  /** Printed as YES/NO on the discharge summary; absent on older rows and demo data. */
  mediclaim?: boolean
  /** Next visit date; the patient is reminded the day before. */
  followUpDate?: string
  /** Daily rates that applied before a bed change: `rate` covered each day before `until`. */
  pastCharges?: { until: string; rate: number }[]
  createdBy: string
}

export type OpdStatus = 'Waiting' | 'In Consultation' | 'Completed' | 'Cancelled'

export interface Vitals {
  bp: string
  pulse: number | null
  temperature: number | null
  weight: number | null
  height: number | null
  spo2: number | null
}

export interface OpdVisit {
  id: string
  patientId: string
  doctorId: string
  appointmentId?: string
  date: string
  time: string
  token: number
  status: OpdStatus
  chiefComplaint: string
  vitals: Vitals
  diagnosis: string
  notes: string
  consultationFee: number
  billId?: string
  /** Next visit date; the patient is reminded the day before. */
  followUpDate?: string
}

export type BillSource = 'OPD' | 'IPD'
export type BillItemKind = 'Consultation' | 'Room' | 'Pharmacy' | 'Procedure' | 'Other'

export interface BillItem { id: string; kind: BillItemKind; description: string; qty: number; rate: number; productId?: string; /** Stock was deducted when this line was billed. */ stockTaken?: boolean }
/** An extra charge from the price list, billed per day. */
export interface Charge { id: string; name: string; rate: number; active: boolean }
export interface BillEvent { at: string; by: string; note: string }

export interface Bill {
  id: string
  source: BillSource
  sourceId: string
  patientId: string
  date: string
  items: BillItem[]
  discount: number
  discountReason: string
  createdBy: string
  history: BillEvent[]
}

export type PayMethod = 'Cash' | 'UPI' | 'Card'

export interface Payment {
  id: string
  billId: string
  patientId: string
  amount: number
  method: PayMethod
  reference: string
  date: string
  receivedBy: string
  /** Why money was returned. A refund or cancellation is stored as a negative amount. */
  note?: string
  /** The payment this entry cancels. */
  reverses?: string
  /** Bill total when the money was taken, so a reprinted receipt shows the balance of that day. */
  billTotal?: number
}

export type ProductCategory = 'Medicine' | 'Consumable' | 'Surgical' | 'Other'

export interface Product {
  id: string
  name: string
  category: ProductCategory
  unit: string
  price: number
  cost: number
  stockQty: number
  reorderLevel: number
  active: boolean
}

export type MovementType = 'In' | 'Out'

export interface StockMovement {
  id: string
  productId: string
  type: MovementType
  qty: number
  reason: string
  refId?: string
  at: string
  by: string
}

/** Handwritten prescription — a single template used for both OPD and IPD. */
export interface PrescriptionPoint { x: number; y: number; p: number }
/** `page` is 0-based; absent means page 1. It is used only by discharge summaries. */
export interface PrescriptionStroke { color: string; width: number; points: PrescriptionPoint[]; page?: number }

/** A clinical document is a prescription, a case sheet or a discharge summary, sharing the same pipeline. */
export type ClinicalDocKind = 'prescription' | 'case_sheet' | 'discharge_summary'

export interface Prescription {
  id: string
  source: BillSource
  sourceId: string
  patientId: string
  doctorId: string
  date: string
  /** Optional: older rows and demo data predate the kind discriminator. */
  kind?: ClinicalDocKind
  strokes: PrescriptionStroke[]
  image: string
  notes: string
  createdAt: string
  updatedAt: string
}

export type CertificateType = 'treatment' | 'fitness'

/** A doctor-issued medical certificate. All clinical fields are free text so a blank form still round-trips. */
export interface Certificate {
  id: string
  type: CertificateType
  patientId: string
  doctorId: string
  date: string
  serialNo: string
  diagnosis: string
  sinceDays: string
  treatmentFrom: string
  treatmentTo: string
  restFor: string
  fitFrom: string
  admittedOn: string
  dischargedOn: string
  /** Free-text note printed under the certificate body, e.g. "Rest from 31/07 to 03/08". */
  remarks?: string
  createdAt: string
}

export const CERTIFICATE_LABEL: Record<CertificateType, string> = {
  treatment: 'Treatment Certificate',
  fitness: 'Fitness Certificate',
}

export interface AuditEntry { id: string; at: string; userId: string; action: string; detail: string }

export interface Settings {
  hospitalName: string
  tagline: string
  logo: string
  stamp: string
  /** A scanned letterhead image; when set it replaces the generated header on discharge summaries, certificates, invoices and receipts. */
  letterhead?: string
  /** Second number printed beside the phone in the header. */
  mobile?: string
  /** Doctor block printed on the right of the header, one line per row (Gujarati allowed). */
  headerDoctor?: string
  /** Footer line such as "24 hours emergency service". */
  emergencyLine?: string
  /** Comma-separated departments printed as a strip at the foot of the discharge summary. */
  departments?: string
  /** Instructions printed at the foot of the discharge summary, one per line; {doctor} becomes the consultant's name. */
  dischargeNotes?: string
  address: string
  phone: string
  email: string
  regNo: string
  invoiceTerms: string
  invoiceFooter: string
  receiptFooter: string
  prescriptionFooter: string
  showSignatureLine: boolean
  registrationFee: number
  defaultConsultationFee: number
  permissions: Record<Role, ModuleKey[]>
  receptionistCanEditBills: boolean
  receptionistMaxDiscountPct: number
  passwordMinLength: number
  passwordRequireNumber: boolean
}

export interface DB {
  version: number
  users: User[]
  patients: Patient[]
  doctors: ReferringDoctor[]
  /** Absent in demo data saved before referral payouts existed. */
  payouts?: ReferralPayout[]
  appointments: Appointment[]
  wards: Ward[]
  beds: Bed[]
  admissions: Admission[]
  opdVisits: OpdVisit[]
  bills: Bill[]
  payments: Payment[]
  products: Product[]
  charges: Charge[]
  movements: StockMovement[]
  prescriptions: Prescription[]
  certificates: Certificate[]
  audit: AuditEntry[]
  settings: Settings
  seq: Record<
    'patient' | 'appointment' | 'opd' | 'admission' | 'bill' | 'payment' | 'prescription' | 'certificate' | 'product' | 'movement' | 'misc',
    number
  >
}

export const DB_VERSION = 3
