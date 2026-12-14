import type { DB, OpdVisit, Patient, Prescription, Settings, User } from '../../types'
import { isFirstVisit, salutation } from '../../lib/domain'
import { fmtDate } from '../../lib/utils'
import { INK, MUTED, NAVY, SUBTLE, fitSize, measure, type Prim } from '../../lib/printLayout'
import { headerPrims } from './dischargeLayout'

const L = 12
const R = 198
/** The vertical rule between the vitals column and the writing area. */
const COL = 66

export interface CaseSheetInput {
  hospital: Settings
  patient?: Patient
  visit?: OpdVisit
  /** Printed when the visit row is unavailable (e.g. a PDF of an old record). */
  visitNo?: string
  doctor?: User
  doctorName: string
  refDoctor: string
  /** First visit for this patient: "OPD NEW CASE"; otherwise a follow-up sheet. */
  isNew: boolean
  /** Prescription sheet: adds the Rx mark where the medicines are written. */
  rx?: boolean
  /** Overrides the sheet title (e.g. an IPD prescription). */
  title?: string
  /** Fallback date when there is no visit row (IPD). */
  date?: string
}

/** "LABEL : value" in the patient block; a dashed writing line when the value is empty. */
function info(out: Prim[], x: number, colonX: number, endX: number, y: number, label: string, value: string, bold = false) {
  out.push({ t: 'text', x, y, s: label, size: 8.5, bold: true, color: SUBTLE })
  out.push({ t: 'text', x: colonX, y, s: ':', size: 8.5, bold: true, color: SUBTLE })
  const vx = colonX + 2.5
  if (value) out.push({ t: 'text', x: vx, y, s: value, size: fitSize(value, 9.5, endX - vx, bold), bold, color: INK })
  else out.push({ t: 'line', x1: vx, y1: y + 0.8, x2: endX, y2: y + 0.8, w: 0.2, color: MUTED, dash: true })
}

/** A bold, underlined column heading like the paper form's. */
function heading(out: Prim[], x: number, y: number, s: string) {
  out.push({ t: 'text', x, y, s, size: 9.5, bold: true, color: INK })
  out.push({ t: 'line', x1: x, y1: y + 1.1, x2: x + measure(s, { size: 9.5, bold: true }), y2: y + 1.1, w: 0.3, color: INK })
}

const num = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))

/** The OPD case sheet as drawing primitives in mm, shared by the screen paper and the PDF. */
export function caseSheetPrims(input: CaseSheetInput): Prim[] {
  const { hospital: h, patient, visit, doctor, doctorName, refDoctor, isNew } = input
  const out: Prim[] = [...headerPrims(h, doctor, doctorName)]
  const v = visit?.vitals

  const title = input.title ?? (isNew ? 'OPD NEW CASE' : 'OPD FOLLOW-UP')
  out.push({ t: 'text', x: 105, y: 50, s: title, size: 13, bold: true, align: 'center', color: INK })

  // Patient block: two columns of LABEL : value.
  const name = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : ''
  const opdNo = visit?.id ?? input.visitNo ?? ''
  const when = visit ? `${fmtDate(visit.date)}${visit.time ? `  ${visit.time}` : ''}` : input.date ? fmtDate(input.date) : ''
  const rows: [string, string, boolean, string, string, boolean][] = [
    [visit || !input.title ? 'OPD NO' : 'IPD NO', opdNo ? `${opdNo}${patient ? `   (UHID: ${patient.id})` : ''}` : '', true, 'DATE / TIME', when, false],
    ['NAME', name, true, 'AGE / SEX', patient ? `${patient.age}Y / ${patient.gender.toUpperCase()}` : '', false],
    ['ADDRESS', patient?.address ?? '', false, 'PHONE NO.', patient?.mobile ?? '', false],
    ['PATIENT TYPE', '', false, 'COMPANY', '', false],
    ['CONS. DR.', doctorName, false, 'REF. DR.', refDoctor === '—' ? '' : refDoctor, false],
  ]
  rows.forEach(([l1, v1, b1, l2, v2, b2], i) => {
    const y = 58 + i * 5.6
    info(out, L, 38, 122, y, l1, v1, b1)
    info(out, 128, 150, R, y, l2, v2, b2)
  })
  out.push({ t: 'line', x1: L, y1: 85.5, x2: R, y2: 85.5, w: 0.5, color: INK })

  // Left column: vitals, investigation, follow-up date.
  out.push({ t: 'line', x1: COL, y1: 85.5, x2: COL, y2: 262, w: 0.4, color: INK })
  heading(out, L, 94, 'VITALS')
  const vitals: [string, string, string][] = [
    ['HEIGHT', num(v?.height), 'cm'],
    ['WEIGHT', num(v?.weight), 'kg'],
    ['TEMP', num(v?.temperature), '°F'],
    ['PULSE', num(v?.pulse), '/min'],
    ['BP', v?.bp ?? '', 'mmHg'],
    ['SPO2', num(v?.spo2), '%'],
    ['RR', '', '/min'],
    ['RS', '', ''],
    ['CVS', '', ''],
    ['CNS', '', ''],
    ['GIT-P/A', '', ''],
  ]
  vitals.forEach(([label, value, unit], i) => {
    const y = 103 + i * 8.6
    out.push({ t: 'text', x: L, y, s: label, size: 8.5, bold: true, color: SUBTLE })
    out.push({ t: 'text', x: 29, y, s: ':', size: 8.5, bold: true, color: SUBTLE })
    const unitW = unit ? measure(unit, { size: 7.5 }) + 1 : 0
    if (unit) out.push({ t: 'text', x: COL - 2.5, y, s: unit, size: 7.5, align: 'right', color: SUBTLE })
    if (value) out.push({ t: 'text', x: 31.5, y, s: value, size: 9.5, bold: true, color: INK })
    else out.push({ t: 'line', x1: 31.5, y1: y + 0.8, x2: COL - 3 - unitW, y2: y + 0.8, w: 0.2, color: MUTED, dash: true })
  })

  heading(out, L, 205, 'INVESTIGATION')
  heading(out, L, 252, 'FOLLOW UP DATE')
  if (visit?.followUpDate) out.push({ t: 'text', x: L, y: 258, s: fmtDate(visit.followUpDate), size: 9.5, bold: true, color: INK })
  else out.push({ t: 'line', x1: L, y1: 259, x2: COL - 3, y2: 259, w: 0.2, color: MUTED, dash: true })

  // Right column: the free writing area, headed by the complaints.
  heading(out, COL + 4, 94, 'PRESENTING COMPLAINT(S) :')
  if (visit?.chiefComplaint) {
    const c = visit.chiefComplaint
    out.push({ t: 'text', x: COL + 4, y: 101, s: c, size: fitSize(c, 10, R - COL - 6), italic: true, color: NAVY })
  }

  // Prescription: the Rx mark opens the medicines area in the lower half, as on the paper pad.
  if (input.rx) {
    out.push({ t: 'line', x1: COL + 4, y1: 158, x2: R, y2: 158, w: 0.2, color: MUTED, dash: true })
    out.push({ t: 'text', x: COL + 4, y: 170, s: 'Rx', size: 22, bold: true, italic: true, serif: true, color: NAVY })
  }

  // Footer: doctor bottom-right, the prescription footer bottom-left.
  out.push({ t: 'line', x1: L, y1: 262, x2: R, y2: 262, w: 0.5, color: INK })
  out.push({ t: 'text', x: R, y: 270, s: doctorName.toUpperCase(), size: 10, bold: true, align: 'right', color: INK })
  const sub = [doctor?.qualification, doctor?.regNo ? `Reg. No: ${doctor.regNo}` : ''].filter(Boolean).join('  ·  ')
  if (sub) out.push({ t: 'text', x: R, y: 274.5, s: sub.toUpperCase(), size: fitSize(sub.toUpperCase(), 8, 90, true), bold: true, align: 'right', color: SUBTLE })
  if (h.prescriptionFooter) out.push({ t: 'text', x: L, y: 270, s: h.prescriptionFooter, size: fitSize(h.prescriptionFooter, 8, 95), color: MUTED })
  if (h.emergencyLine) out.push({ t: 'text', x: L, y: 275, s: h.emergencyLine, size: 9, bold: true, color: INK })
  return out
}

/** The prescription sheet for an OPD visit or an admission, shared by the screen paper and the PDF. */
export function prescriptionPrims(
  db: Pick<DB, 'opdVisits' | 'users' | 'patients' | 'doctors' | 'settings'>,
  p: Pick<Prescription, 'source' | 'sourceId' | 'patientId' | 'doctorId' | 'date'>,
): Prim[] {
  const patient = db.patients.find((x) => x.id === p.patientId)
  const visit = p.source === 'OPD' ? db.opdVisits.find((v) => v.id === p.sourceId) : undefined
  const doctor = db.users.find((u) => u.id === p.doctorId)
  const ref = db.doctors.find((d) => d.id === patient?.referringDoctorId)
  return caseSheetPrims({
    hospital: db.settings, patient, visit, visitNo: p.sourceId, doctor,
    doctorName: doctor?.name ?? '',
    refDoctor: ref?.name ?? '',
    isNew: visit ? isFirstVisit(db, visit) : false,
    title: visit ? undefined : 'PRESCRIPTION',
    date: p.date,
    rx: true,
  })
}
