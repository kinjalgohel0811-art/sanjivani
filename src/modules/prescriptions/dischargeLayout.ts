import type { Admission, Patient, Settings, User } from '../../types'
import { salutation } from '../../lib/domain'
import { fmtDateTime } from '../../lib/utils'
import { FAINT, INK, MUTED, NAVY, SUBTLE, fitSize, ruled, textWidth, type Prim } from '../../lib/printLayout'

const L = 12
const R = 198

export interface DischargeInput {
  hospital: Settings
  patient?: Patient
  admission?: Admission
  /** Indoor number to print when the admission row is unavailable. */
  indoorNo?: string
  doctor?: User
  doctorName: string
}

const lines = (s: string | undefined) => (s ?? '').split('\n').map((x) => x.trim()).filter(Boolean)

/**
 * The hospital header shared by both pages: the uploaded letterhead image when there is one,
 * otherwise logo + name/tagline/address on the left and phone, mobile and the doctor block
 * on the right, closed by a rule.
 */
export function headerPrims(h: Settings, doctor: User | undefined, doctorName: string): Prim[] {
  if (h.letterhead) return [{ t: 'image', src: h.letterhead, x: L, y: 7, w: R - L, h: 35 }]

  const out: Prim[] = []
  let x = L
  if (h.logo) {
    out.push({ t: 'image', src: h.logo, x: L, y: 9, w: 22, h: 22, valign: 'middle' })
    x = L + 26
  }
  const leftW = 112 - (x - L)
  out.push({ t: 'text', x, y: 18, s: h.hospitalName, size: fitSize(h.hospitalName, 19, leftW, true), bold: true, color: INK })
  if (h.tagline) out.push({ t: 'text', x, y: 24, s: h.tagline, size: fitSize(h.tagline, 10, leftW, true), bold: true, color: NAVY })
  if (h.address) out.push({ t: 'text', x, y: 29.5, s: h.address, size: fitSize(h.address, 8.5, leftW), color: SUBTLE })
  const contact = [h.email, h.regNo ? `Reg: ${h.regNo}` : ''].filter(Boolean).join('   ')
  if (contact) out.push({ t: 'text', x, y: 34, s: contact, size: fitSize(contact, 7.5, leftW), color: MUTED })

  // Right column: numbers, then the doctor block.
  let ry = 13
  for (const [label, value] of [['Ph', h.phone], ['Mo', h.mobile]] as const) {
    if (!value) continue
    out.push({ t: 'text', x: R, y: ry, s: `${label}: ${value}`, size: 8.5, bold: true, align: 'right', color: NAVY })
    ry += 4.2
  }
  ry += 1.6
  const block = lines(h.headerDoctor)
  const doctorLines = block.length ? block : [doctorName, doctor?.qualification ?? ''].filter(Boolean)
  doctorLines.slice(0, 4).forEach((s, i) => {
    out.push({ t: 'text', x: R, y: ry, s, size: fitSize(s, i === 0 ? 11 : 8, 70, i === 0), bold: i === 0, align: 'right', color: i === 0 ? INK : SUBTLE })
    ry += i === 0 ? 4.8 : 3.8
  })
  out.push({ t: 'line', x1: L, y1: 40.5, x2: R, y2: 40.5, w: 0.5, color: INK })
  return out
}

/** "Label: value" with a writing line under the value when it is blank. */
function field(out: Prim[], x: number, y: number, label: string, value: string, endX: number, bold = false) {
  out.push({ t: 'text', x, y, s: `${label}:`, size: 9, color: SUBTLE })
  const vx = x + labelW(label)
  if (value) out.push({ t: 'text', x: vx, y, s: value, size: fitSize(value, 9.5, endX - vx, bold), bold, color: INK })
  else out.push({ t: 'line', x1: vx, y1: y + 0.8, x2: endX, y2: y + 0.8, w: 0.2, color: MUTED, dash: true })
}

/** Label width at 9 pt plus a gap. The layout is built once and drawn twice, so screen and PDF share it. */
const labelW = (label: string) => textWidth(`${label}:`, 9) + 2

function vitalsBox(out: Prim[], x: number, title: string) {
  const w = 91
  const y = 119
  out.push({ t: 'rect', x, y, w, h: 84, r: 4, lw: 0.35, color: INK })
  out.push({ t: 'text', x: x + w / 2, y: y + 8, s: title, size: 12, bold: true, align: 'center', color: INK })
  out.push({ t: 'text', x: x + 4, y: y + 17, s: 'C/o:', size: 9.5, color: SUBTLE })
  for (const [x1, yy] of [[x + 13, y + 18], [x + 4, y + 26], [x + 4, y + 34]] as const) {
    out.push({ t: 'line', x1, y1: yy, x2: x + w - 4, y2: yy, w: 0.2, color: MUTED, dash: true })
  }
  out.push({ t: 'text', x: x + w / 2, y: y + 43, s: 'Vitals', size: 9.5, bold: true, align: 'center', color: INK })
  const rows: [string, string][] = [['T°', '°F'], ['Pulse', '/min'], ['RR', '/min'], ['BP', 'mmHg'], ['SpO2', '% on RA']]
  rows.forEach(([label, unit], i) => {
    const ry = y + 50 + i * 7
    out.push({ t: 'text', x: x + 4, y: ry, s: `${label}:`, size: 9.5, color: SUBTLE })
    out.push({ t: 'line', x1: x + 17, y1: ry + 0.8, x2: x + w - 20, y2: ry + 0.8, w: 0.2, color: MUTED, dash: true })
    out.push({ t: 'text', x: x + w - 4, y: ry, s: unit, size: 8.5, align: 'right', color: SUBTLE })
  })
}

/** A small rounded label box, like the boxed headings on the paper form. */
function tag(out: Prim[], x: number, y: number, s: string, w?: number) {
  const width = w ?? s.length * 2.05 + 8
  out.push({ t: 'rect', x, y, w: width, h: 8, r: 1.6, lw: 0.35, color: INK })
  out.push({ t: 'text', x: x + width / 2, y: y + 5.6, s, size: 10.5, bold: true, align: 'center', color: INK })
}

function footer(out: Prim[], h: Settings, pageLabel: string, notes: string[]) {
  let y = notes.length ? 288 - notes.length * 5 - 9 : 270
  if (h.emergencyLine) out.push({ t: 'text', x: R, y, s: h.emergencyLine, size: 11, bold: true, align: 'right', color: INK })
  if (h.emergencyLine || notes.length) out.push({ t: 'line', x1: L, y1: y + 2, x2: R, y2: y + 2, w: 0.4, color: INK })
  y += 7
  for (const n of notes) {
    out.push({ t: 'text', x: L + 4, y, s: `*  ${n}`, size: 9.5, color: INK })
    y += 5
  }
  out.push({ t: 'text', x: L, y: 291, s: pageLabel, size: 7.5, color: MUTED })
}

function departmentStrip(out: Prim[], h: Settings) {
  const deps = (h.departments ?? '').split(',').map((d) => d.trim()).filter(Boolean)
  if (!deps.length) return
  const y = 276
  const w = (R - L) / deps.length
  deps.forEach((d, i) => {
    const x = L + i * w
    out.push({ t: 'rect', x: x + 0.6, y, w: w - 1.2, h: 8, r: 0.8, lw: 0, fill: [236, 239, 244] })
    out.push({ t: 'text', x: x + w / 2, y: y + 5.5, s: d, size: fitSize(d, 9, w - 3, true), bold: true, align: 'center', color: INK })
  })
}

/** The two printed pages of the discharge summary, as drawing primitives in mm. */
export function dischargePrims(input: DischargeInput, page: 1 | 2): Prim[] {
  const { hospital: h, patient, admission, doctor, doctorName } = input
  const out: Prim[] = [...headerPrims(h, doctor, doctorName)]
  const name = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : ''
  const indoor = admission?.id ?? input.indoorNo ?? ''
  const admitted = admission ? fmtDateTime(admission.admittedAt) : ''
  const discharged = admission?.dischargedAt ? fmtDateTime(admission.dischargedAt) : ''
  const mediclaim = admission?.mediclaim ? 'YES' : 'NO'

  out.push({ t: 'text', x: 105, y: 51.5, s: 'DISCHARGE SUMMARY', size: 14, bold: true, align: 'center', color: INK })

  if (page === 1) {
    out.push({ t: 'rect', x: L, y: 55, w: R - L, h: 60, r: 4, lw: 0.35, color: INK })
    const x2 = 122
    field(out, L + 4, 62, 'Mr./Mrs./Miss', name, R - 4, true)
    field(out, L + 4, 69, 'Address', patient?.address ?? '', R - 4)
    field(out, L + 4, 76, 'Age', patient ? `${patient.age} yrs` : '', 58)
    field(out, 64, 76, 'Sex', patient?.gender ?? '', 116)
    field(out, x2, 76, 'Mediclaim', mediclaim, R - 4, true)
    field(out, L + 4, 83, 'Consultant Dr', doctorName, R - 4)
    field(out, L + 4, 90, 'Admission Date & Time', admitted, 118)
    field(out, x2, 90, 'Indoor No', indoor, R - 4, true)
    field(out, L + 4, 97, 'Discharge Date & Time', discharged, 118)
    field(out, x2, 97, 'Outdoor No', patient?.id ?? '', R - 4)
    field(out, L + 4, 104, 'Provisional Diagnosis', '', R - 4)
    field(out, L + 4, 111, 'Final Diagnosis', '', R - 4)

    vitalsBox(out, L, 'On Admission')
    vitalsBox(out, R - 91, 'On Discharge')

    out.push({ t: 'text', x: L, y: 213, s: 'Investigation', size: 12, bold: true, color: INK })
    out.push(...ruled(L, R, 220, 262))
    departmentStrip(out, h)
    footer(out, h, 'Page 1 of 2', [])
    return out
  }

  // Page 2: a short identity strip so the pages stay together if separated.
  out.push({ t: 'rect', x: L, y: 55, w: R - L, h: 15, r: 3, lw: 0, fill: [244, 246, 250] })
  field(out, L + 4, 61, 'Name', name, 112, true)
  field(out, 116, 61, 'Indoor No', indoor, 160, true)
  field(out, 162, 61, 'Mediclaim', mediclaim, R - 3, true)
  field(out, L + 4, 67, 'Admission', admitted, 104)
  field(out, 108, 67, 'Discharge', discharged, R - 3)

  const boxW = 54
  tag(out, L, 75, 'USG Abdomen', boxW)
  tag(out, 105 - boxW / 2, 75, 'CT Scan', boxW)
  tag(out, R - boxW, 75, 'MRI', boxW)
  for (const lx of [L + boxW + 5.5, R - boxW - 5.5]) out.push({ t: 'line', x1: lx, y1: 86, x2: lx, y2: 116, w: 0.2, color: FAINT })

  tag(out, L, 121, 'Treatment Given in Hospital')
  out.push(...ruled(L, R, 138, 180))
  tag(out, L, 186, 'Treatment on Discharge')
  out.push(...ruled(L, R, 203, 231))

  // Signature, bottom right.
  out.push({ t: 'line', x1: 140, y1: 240, x2: R, y2: 240, w: 0.3, color: INK })
  out.push({ t: 'text', x: R, y: 245, s: doctorName, size: 10, bold: true, align: 'right', color: INK })
  const sub = [doctor?.qualification, doctor?.regNo ? `Reg. No: ${doctor.regNo}` : ''].filter(Boolean).join('  ·  ')
  if (sub) out.push({ t: 'text', x: R, y: 249.2, s: sub, size: fitSize(sub, 8, 80), align: 'right', color: SUBTLE })

  const notes = lines(h.dischargeNotes).map((n) => n.replace(/\{doctor\}/g, doctorName))
  footer(out, h, 'Page 2 of 2', notes)
  return out
}
