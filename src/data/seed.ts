import type {
  Admission, Appointment, Bed, DB, Gender, OpdVisit, Patient, Payment, Product, ReferringDoctor,
  StockMovement, User, Vitals, Ward,
} from '../types'
import { DB_VERSION } from '../types'
import { addDays, today } from '../lib/utils'
import { DEFAULT_PERMISSIONS } from './permissions'

const emptyVitals = (): Vitals => ({ bp: '', pulse: null, temperature: null, weight: null, height: null, spo2: null })

/** [name, age, gender, mobile, address, referringDoctorId, bloodGroup, registered offset in days] */
const patientRows: [string, number, Gender, string, string, string, string, number][] = [
  ['Ramesh Patel', 54, 'Male', '9825011201', '12 Shanti Nagar, Adajan', 'D-1', 'B+', -40],
  ['Sunita Sharma', 38, 'Female', '9898022302', '44 Green Park, Vesu', 'D-2', 'O+', -35],
  ['Imran Shaikh', 29, 'Male', '9724033403', '7 Rander Road', 'D-3', 'A+', -28],
  ['Kavita Desai', 61, 'Female', '9909044504', '3 Ambika Society, Katargam', 'D-1', 'AB+', -21],
  ['Mahesh Joshi', 47, 'Male', '9879055605', '18 City Light Road', 'D-4', 'B-', -14],
  ['Priya Mehta', 25, 'Female', '9601066706', '9 Pal Gam', 'D-2', 'O-', -9],
  ['Arjun Solanki', 8, 'Male', '9537077807', '21 Udhna Main Road', '', 'A-', -6],
  ['Farida Vohra', 52, 'Female', '9427088908', '5 Nanpura', 'D-3', 'A+', -4],
  ['Dinesh Chauhan', 66, 'Male', '9327099009', '2 Amroli Cross Road', 'D-4', 'O+', -2],
  ['Neha Rana', 33, 'Female', '9265010110', '77 Piplod', 'D-1', 'B+', -1],
  ['Vikram Gohil', 41, 'Male', '9157011211', '16 Majura Gate', '', 'AB-', 0],
  ['Heena Parmar', 45, 'Female', '9016012312', '30 Varachha', 'D-5', 'O+', 0],
]

export const seed = (): DB => {
  const t = today()

  const users: User[] = [
    { id: 'U-1', name: 'Dr. Rajesh Shah', mobile: '9800000001', email: 'doctor@hospital.test', username: 'admin', password: 'demo123', role: 'admin', active: true, qualification: 'MBBS, MD (General Medicine)', regNo: 'G-45821' },
    { id: 'U-2', name: 'Pooja Trivedi', mobile: '9800000002', email: 'reception@hospital.test', username: 'reception', password: 'demo123', role: 'receptionist', active: true },
  ]

  const doctors: ReferringDoctor[] = [
    { id: 'D-1', name: 'Dr. Anil Kapadia', speciality: 'Neurologist', mobile: '9825100001', clinic: 'Kapadia Neuro Clinic', address: 'Adajan, Surat', active: true },
    { id: 'D-2', name: 'Dr. Meera Nair', speciality: 'General Physician', mobile: '9825100002', clinic: 'Nair Healthcare', address: 'Vesu, Surat', active: true },
    { id: 'D-3', name: 'Dr. Yusuf Memon', speciality: 'General Surgeon', mobile: '9825100003', clinic: 'City Surgical Hospital', address: 'Rander, Surat', active: true },
    { id: 'D-4', name: 'Dr. Hardik Vyas', speciality: 'Pulmonologist', mobile: '9825100004', clinic: 'Breathe Chest Centre', address: 'City Light, Surat', active: true },
    { id: 'D-5', name: 'Dr. Ritu Agarwal', speciality: 'Orthopaedic', mobile: '9825100005', clinic: 'Agarwal Bone & Joint', address: 'Udhna, Surat', active: true },
  ]

  const patients: Patient[] = patientRows.map(([name, age, gender, mobile, address, referringDoctorId, bloodGroup, off], i) => ({
    id: `PT-${1001 + i}`, name, age, gender, mobile, address: `${address}, Surat`, bloodGroup: bloodGroup as Patient['bloodGroup'],
    referringDoctorId, registeredOn: addDays(t, off),
  }))

  const wards: Ward[] = [
    { id: 'WRD-1', name: 'General Ward', type: 'General', floor: 'Ground', active: true },
    { id: 'WRD-2', name: 'Private Rooms', type: 'Private', floor: 'First', active: true },
    { id: 'WRD-3', name: 'Intensive Care', type: 'ICU', floor: 'First', active: true },
  ]

  const beds: Bed[] = [
    { id: 'BED-1', wardId: 'WRD-1', code: 'GEN-01', dailyCharge: 800, active: true },
    { id: 'BED-2', wardId: 'WRD-1', code: 'GEN-02', dailyCharge: 800, active: true },
    { id: 'BED-3', wardId: 'WRD-1', code: 'GEN-03', dailyCharge: 800, active: true },
    { id: 'BED-4', wardId: 'WRD-1', code: 'GEN-04', dailyCharge: 800, active: true },
    { id: 'BED-5', wardId: 'WRD-2', code: 'PVT-01', dailyCharge: 1800, active: true },
    { id: 'BED-6', wardId: 'WRD-2', code: 'PVT-02', dailyCharge: 1800, active: true },
    { id: 'BED-7', wardId: 'WRD-3', code: 'ICU-01', dailyCharge: 4000, active: true },
    { id: 'BED-8', wardId: 'WRD-3', code: 'ICU-02', dailyCharge: 4000, active: true },
  ]

  const charges = [
    { id: 'CHG-1', name: 'Nursing charge', rate: 500, active: true },
    { id: 'CHG-2', name: 'Oxygen', rate: 800, active: true },
    { id: 'CHG-3', name: 'Doctor visit', rate: 600, active: true },
    { id: 'CHG-4', name: 'Monitor charge', rate: 400, active: true },
  ]

  const products: Product[] = [
    { id: 'PRD-1', name: 'Paracetamol 500mg', category: 'Medicine', unit: 'Strip', price: 25, cost: 15, stockQty: 120, reorderLevel: 30, active: true },
    { id: 'PRD-2', name: 'Amoxicillin 500mg', category: 'Medicine', unit: 'Strip', price: 90, cost: 60, stockQty: 24, reorderLevel: 25, active: true },
    { id: 'PRD-3', name: 'Pantoprazole 40mg', category: 'Medicine', unit: 'Strip', price: 110, cost: 72, stockQty: 8, reorderLevel: 20, active: true },
    { id: 'PRD-4', name: 'Ceftriaxone 1g Injection', category: 'Medicine', unit: 'Vial', price: 145, cost: 100, stockQty: 40, reorderLevel: 15, active: true },
    { id: 'PRD-5', name: 'Normal Saline 500ml', category: 'Consumable', unit: 'Bottle', price: 60, cost: 40, stockQty: 90, reorderLevel: 30, active: true },
    { id: 'PRD-6', name: 'Surgical Gloves (pair)', category: 'Consumable', unit: 'Pair', price: 18, cost: 10, stockQty: 250, reorderLevel: 100, active: true },
    { id: 'PRD-7', name: 'Disposable Syringe 5ml', category: 'Consumable', unit: 'Piece', price: 12, cost: 6, stockQty: 18, reorderLevel: 50, active: true },
    { id: 'PRD-8', name: 'Sterile Gauze Roll', category: 'Surgical', unit: 'Roll', price: 45, cost: 28, stockQty: 60, reorderLevel: 25, active: true },
  ]

  const db: DB = {
    version: DB_VERSION,
    users,
    patients,
    doctors,
    appointments: [],
    wards,
    beds,
    admissions: [],
    opdVisits: [],
    bills: [],
    payments: [],
    products,
    charges,
    movements: [],
    prescriptions: [],
    certificates: [],
    audit: [],
    settings: {
      hospitalName: 'City Hospital',
      tagline: 'OPD · IPD · Pharmacy',
      logo: '',
      stamp: '',
      address: 'Ring Road, Near City Centre, Surat 395002',
      phone: '0261-400 1234',
      mobile: '98000 12345',
      emergencyLine: '24 કલાક ઈમરજન્સી સારવાર',
      departments: 'ICU, Medical Store, X-Ray, Laboratory, Poison Centre, Emergency',
      dischargeNotes: 'રજા કાર્ડ કાળજીપૂર્વક સાચવીને રાખવું.\nફરી બતાવવા આવો ત્યારે રજા કાર્ડ સાથે લાવવું.\n______ દિવસમાં {doctor} સાહેબને ફરી બતાવવા આવવું.',
      email: 'reception@hospital.test',
      regNo: 'HOSP/GJ/2019/0451',
      invoiceTerms: 'Charges once paid are non-refundable except for cancelled services.',
      invoiceFooter: 'Thank you for choosing City Hospital.',
      receiptFooter: 'This is a computer generated receipt.',
      prescriptionFooter: 'Please follow up as advised. Bring this prescription on your next visit.',
      showSignatureLine: true,
      registrationFee: 100,
      defaultConsultationFee: 300,
      permissions: structuredClone(DEFAULT_PERMISSIONS),
      receptionistCanEditBills: true,
      receptionistMaxDiscountPct: 10,
      passwordMinLength: 6,
      passwordRequireNumber: true,
    },
    seq: { patient: 1000 + patients.length, appointment: 2000, opd: 3000, admission: 4000, bill: 5000, payment: 6000, prescription: 7000, certificate: 10000, product: 8000, movement: 9000, misc: 100 },
  }

  const visit = (patientIdx: number, time: string, token: number, status: OpdVisit['status'], complaint: string, diagnosis: string, fee: number, off = 0): OpdVisit => {
    const id = `OP-${++db.seq.opd}`
    const billId = `BILL-${++db.seq.bill}`
    const date = addDays(t, off)
    db.opdVisits.push({
      id, patientId: patients[patientIdx].id, doctorId: 'U-1', date, time, token, status,
      chiefComplaint: complaint, vitals: emptyVitals(), diagnosis, notes: '', consultationFee: fee, billId,
    })
    db.bills.push({
      id: billId, source: 'OPD', sourceId: id, patientId: patients[patientIdx].id, date,
      items: [{ id: `IT-${++db.seq.misc}`, kind: 'Consultation', description: 'Consultation fee', qty: 1, rate: fee }],
      discount: 0, discountReason: '', createdBy: 'U-2', history: [{ at: `${date}T${time}`, by: 'U-2', note: 'Bill created' }],
    })
    return db.opdVisits[db.opdVisits.length - 1]
  }

  // Today's OPD queue.
  visit(0, '09:15', 1, 'Completed', 'Fever with cough for 3 days', 'Acute viral pharyngitis', 300)
  visit(1, '10:05', 2, 'In Consultation', 'Recurrent headache', '', 300)
  visit(3, '10:40', 3, 'Waiting', 'Joint pain in both knees', '', 400)
  // A past visit, fully paid.
  const past = visit(6, '11:20', 1, 'Completed', 'Loose motions', 'Acute gastroenteritis', 300, -5)

  const pay = (billId: string, patientId: string, amount: number, method: Payment['method'], date: string, ref = '') => {
    db.payments.push({ id: `PAY-${++db.seq.payment}`, billId, patientId, amount, method, reference: ref, date, receivedBy: 'U-2' })
  }
  const opdBill = db.bills.find((b) => b.sourceId === db.opdVisits[0].id)!
  pay(opdBill.id, opdBill.patientId, 300, 'Cash', t)
  pay(past.billId!, past.patientId, 300, 'UPI', addDays(t, -5), 'UPI2049182736')

  // Appointments.
  const appt = (patientIdx: number, off: number, time: string, status: Appointment['status'], reason: string) => {
    const a: Appointment = {
      id: `AP-${++db.seq.appointment}`, patientId: patients[patientIdx].id, date: addDays(t, off), time,
      doctorId: 'U-1', referringDoctorId: patients[patientIdx].referringDoctorId, reason, notes: '',
      status, cancelled: status === 'Cancelled',
    }
    if (status === 'Completed' && off === 0) a.opdVisitId = undefined
    db.appointments.push(a)
  }
  appt(0, 0, '09:15', 'Completed', 'Fever and cough')
  appt(1, 0, '10:05', 'In Consultation', 'Recurrent headache')
  appt(3, 0, '10:40', 'Arrived', 'Knee pain')
  appt(4, 0, '14:00', 'Booked', 'Breathlessness on exertion')
  appt(5, 0, '15:30', 'Booked', 'Routine check-up')
  appt(7, 1, '10:00', 'Booked', 'Follow-up review')
  appt(8, 2, '11:30', 'Booked', 'Diabetes follow-up')
  appt(9, -3, '12:00', 'Cancelled', 'Not available')

  // Admissions: one active, one discharged.
  const admit = (patientIdx: number, bedIdx: number, admittedOff: number, dischargedOff: number | null, diagnosis: string, mediclaim = false) => {
    const bed = beds[bedIdx]
    const id = `IPD-${++db.seq.admission}`
    const admittedAt = `${addDays(t, admittedOff)}T10:30`
    const admission: Admission = {
      id, patientId: patients[patientIdx].id, bedId: bed.id, doctorId: 'U-1', admittedAt,
      dischargedAt: dischargedOff === null ? undefined : `${addDays(t, dischargedOff)}T11:00`,
      diagnosis, notes: '', dailyCharge: bed.dailyCharge, status: dischargedOff === null ? 'Admitted' : 'Discharged', mediclaim, createdBy: 'U-2',
    }
    db.admissions.push(admission)
    const billId = `BILL-${++db.seq.bill}`
    db.bills.push({
      id: billId, source: 'IPD', sourceId: id, patientId: admission.patientId, date: addDays(t, dischargedOff ?? admittedOff),
      items: [], discount: 0, discountReason: '', createdBy: 'U-2', history: [{ at: admittedAt, by: 'U-2', note: 'Bill created' }],
    })
  }
  admit(0, 0, -3, null, 'Community acquired pneumonia')
  admit(8, 4, -6, -4, 'Uncontrolled diabetes with cellulitis', true)

  // A stock movement so the movement history is not empty.
  const movement: StockMovement = {
    id: `MV-${++db.seq.movement}`, productId: 'PRD-1', type: 'In', qty: 100, reason: 'Opening stock', at: `${addDays(t, -10)}T09:00`, by: 'U-1',
  }
  db.movements.push(movement)

  return db
}
