import type {
  Admission, Appointment, AppointmentStatus, Bed, BillItem, Certificate, Charge, MovementType, OpdStatus, Patient, PayMethod, Payment,
  Prescription, Product, ReferringDoctor, Settings, Ward,
} from '../types'
import type { OpdInput, StaffInput } from './actions'

export type PatientInput = Omit<Patient, 'id'> & { id?: string }
export interface AppointmentInput extends Omit<Appointment, 'id' | 'cancelled' | 'opdVisitId'> {
  id?: string
}
export type DoctorInput = Omit<ReferringDoctor, 'id' | 'cut'>
export type AdmissionInput = Omit<Admission, 'id' | 'status' | 'dischargedAt' | 'createdBy' | 'pastCharges'> & { id?: string }
export type WardInput = Omit<Ward, 'id'> & { id?: string }
export type BedInput = Omit<Bed, 'id'> & { id?: string }
export type ProductInput = Omit<Product, 'id'> & { id?: string }
export interface StockInput { productId: string; type: MovementType; qty: number; reason: string; refId?: string }
export type PrescriptionInput = Omit<Prescription, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
export type CertificateInput = Omit<Certificate, 'id' | 'serialNo' | 'createdAt'> & { id?: string }
export interface PaymentInput { billId: string; amount: number; method: PayMethod; reference: string; date: string; receivedBy: Payment['receivedBy'] }
export interface RefundInput { billId: string; amount: number; method: PayMethod; reference: string; note: string }
export interface PayoutInput { doctorId: string; amount: number; method: PayMethod; note: string; date: string }

/**
 * Every change the screens can make. There are two versions: the browser demo (demoApi)
 * and Supabase (remote). Methods throw an Error with a readable message on failure.
 */
export interface Api {
  savePatient: (input: PatientInput) => Promise<string>
  saveAppointment: (input: AppointmentInput) => Promise<string>
  setAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => Promise<true>
  cancelAppointment: (appointmentId: string) => Promise<true>
  saveReferringDoctor: (input: DoctorInput, id?: string) => Promise<true>
  setReferralCut: (doctorId: string, percent: number, flat: number) => Promise<true>
  addReferralPayout: (input: PayoutInput) => Promise<true>
  startOpdVisit: (input: OpdInput) => Promise<string>
  saveOpdVisit: (visitId: string, input: OpdInput) => Promise<string>
  setOpdStatus: (visitId: string, status: OpdStatus) => Promise<true>
  saveAdmission: (input: AdmissionInput) => Promise<string>
  dischargeAdmission: (admissionId: string) => Promise<true>
  /** The next visit date, or null to remove it. */
  setFollowUp: (source: 'OPD' | 'IPD', id: string, date: string | null) => Promise<true>
  saveWard: (input: WardInput, id?: string) => Promise<true>
  saveBed: (input: BedInput, id?: string) => Promise<true>
  setBillDiscount: (billId: string, discount: number, reason: string) => Promise<true>
  addBillItem: (billId: string, item: Omit<BillItem, 'id'>) => Promise<true>
  removeBillItem: (billId: string, itemId: string) => Promise<true>
  addPayment: (input: PaymentInput) => Promise<string>
  addRefund: (input: RefundInput) => Promise<string>
  reversePayment: (paymentId: string, note: string) => Promise<string>
  saveProduct: (input: ProductInput, id?: string) => Promise<true>
  saveCharge: (input: Omit<Charge, 'id'>, id?: string) => Promise<true>
  setChargeActive: (id: string, active: boolean) => Promise<true>
  setProductActive: (id: string, active: boolean) => Promise<true>
  adjustStock: (input: StockInput) => Promise<true>
  savePrescription: (input: PrescriptionInput, id?: string) => Promise<string>
  saveCertificate: (input: CertificateInput) => Promise<string>
  saveSettings: (patch: Partial<Settings>, note: string) => Promise<true>
  saveStaff: (input: StaffInput, id?: string) => Promise<true>
  setStaffActive: (id: string, active: boolean) => Promise<true>
  resetPassword: (id: string, password: string) => Promise<true>
  changeOwnPassword: (current: string, next: string) => Promise<true>
}
