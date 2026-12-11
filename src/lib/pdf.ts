import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Bill, Certificate, DB, Payment, Prescription, PrescriptionStroke, Settings } from '../types'
import { billTotals, lookup, salutation } from './domain'
import { fmtDate, fmtDateTime } from './utils'
import { flattenStrokes } from '../modules/prescriptions/PrescriptionCanvas'
import { BLANK, certificateContent, type CertRun } from '../modules/certificates/certificateText'

// The built-in PDF fonts have no rupee glyph.
const amt = (n: number) => `${n < 0 ? '-' : ''}Rs. ${Math.abs(n).toLocaleString('en-IN')}`

// Built-in PDF fonts render several glyphs that settings/user text may contain as boxes.
const pdfSafe = (s: string) => s.replace(/[·•]/g, '|').replace(/[—–]/g, '-').replace(/₂/g, '2').replace(/₹/g, 'Rs. ').replace(/[’‘]/g, "'").replace(/[“”]/g, '"')

const NAVY: [number, number, number] = [23, 43, 77]
const MUTED: [number, number, number] = [132, 145, 165]
const BLUE: [number, number, number] = [69, 104, 238]
const SUBTLE: [number, number, number] = [70, 85, 110]
const M = 14

const lastY = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

const tableStyle = {
  theme: 'grid' as const,
  margin: { left: M, right: M },
  styles: { fontSize: 9, textColor: NAVY, lineColor: [232, 237, 244] as [number, number, number], lineWidth: 0.2, cellPadding: 2.2 },
  headStyles: { fillColor: [247, 249, 252] as [number, number, number], textColor: NAVY, fontStyle: 'bold' as const },
}

function letterhead(doc: jsPDF, s: Settings, title: string): number {
  const w = doc.internal.pageSize.getWidth()
  let drawn = false
  if (s.logo) {
    try {
      doc.addImage(s.logo, M, 12, 14, 14)
      drawn = true
    } catch {
      // unsupported image format: fall back to the initial mark
    }
  }
  if (!drawn) {
    doc.setFillColor(...BLUE).roundedRect(M, 12, 14, 14, 2, 2, 'F')
    doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(14).text(pdfSafe(s.hospitalName).charAt(0), M + 7, 21, { align: 'center' })
  }
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(15).text(pdfSafe(s.hospitalName), M + 18, 17)
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...MUTED)
  doc.text(pdfSafe(s.tagline), M + 18, 22)
  doc.text(pdfSafe(`${s.address}`), M + 18, 26)
  doc.text(pdfSafe(`${[s.phone, s.email].filter(Boolean).join('   ')}${s.regNo ? `   Reg: ${s.regNo}` : ''}`), M + 18, 30)
  doc.setDrawColor(...BLUE).setLineWidth(0.6).line(M, 34, w - M, 34)
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(11).text(title.toUpperCase(), w / 2, 41, { align: 'center' })
  return 46
}

/** Itemised bill for an OPD or IPD stay. */
export function invoicePdf(db: DB, bill: Bill) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' })
  const s = db.settings
  const l = lookup(db)
  const p = l.patient(bill.patientId)
  const t = billTotals(db, bill)
  const startY = letterhead(doc, s, 'Invoice')

  const rows = [
    ...bill.items.map((i) => [i.description, i.kind, String(i.qty), amt(i.rate), amt(i.qty * i.rate)]),
  ]
  if (t.bed > 0) rows.push(['Room charges (accrued)', 'Room', '', '', amt(t.bed)])

  autoTable(doc, {
    ...tableStyle,
    startY,
    head: [['Description', 'Category', 'Qty', 'Rate', 'Amount']],
    body: rows.length ? rows : [['No charges', '', '', '', amt(0)]],
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
  })

  const y = lastY(doc) + 8
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...SUBTLE)
  doc.text([
    `Bill No: ${bill.id}`,
    `Date: ${fmtDate(bill.date)}`,
    `Patient: ${p?.name ?? '—'}  (${bill.patientId})`,
    `Source: ${bill.source}  ·  Ref: ${bill.sourceId}`,
    `Referred by: ${l.doctorName(p?.referringDoctorId)}`,
  ], M, y)

  const totals: [string, number][] = [
    ['Line items', t.items],
    ['Room charges', t.bed],
    ['Discount', -t.discount],
    ['Total', t.total],
    ['Received', t.received],
    ['Outstanding', t.outstanding],
  ]
  autoTable(doc, {
    ...tableStyle,
    startY: y + 4,
    margin: { left: doc.internal.pageSize.getWidth() - M - 80, right: M },
    head: [['Summary', 'Amount']],
    body: totals.map(([k, v]) => [k, amt(v)]),
    columnStyles: { 1: { halign: 'right' } },
    styles: { ...tableStyle.styles, fontSize: 9 },
  })

  const endY = lastY(doc) + 10
  doc.setFontSize(8).setTextColor(...MUTED)
  if (s.invoiceTerms) doc.text(doc.splitTextToSize(s.invoiceTerms, 120), M, endY)
  if (s.invoiceFooter) doc.text(s.invoiceFooter, M, endY + 8)
  if (s.showSignatureLine) doc.setFontSize(9).setTextColor(...NAVY).text('Authorised signatory', doc.internal.pageSize.getWidth() - M, endY + 20, { align: 'right' })

  doc.save(`${bill.id}-invoice.pdf`)
}

/** Receipt for a single payment. */
export function receiptPdf(db: DB, payment: Payment) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' })
  const s = db.settings
  const l = lookup(db)
  const p = l.patient(payment.patientId)
  const bill = db.bills.find((b) => b.id === payment.billId)
  const t = bill ? billTotals(db, bill) : null
  const startY = letterhead(doc, s, 'Receipt')

  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(11).text(`Receipt ${payment.id}`, M, startY + 6)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...SUBTLE)
  doc.text([
    `Date: ${fmtDate(payment.date)}`,
    `Patient: ${p?.name ?? '—'}  (${payment.patientId})`,
    `Bill: ${payment.billId}`,
    `Method: ${payment.method}${payment.reference ? `  ·  ${payment.reference}` : ''}`,
    `Received by: ${l.userName(payment.receivedBy)}`,
  ], M, startY + 14)

  autoTable(doc, {
    ...tableStyle,
    startY: startY + 50,
    head: [['Description', 'Amount']],
    body: [['Amount received', amt(payment.amount)]],
    columnStyles: { 1: { halign: 'right' } },
  })

  if (t) {
    const y = lastY(doc) + 8
    doc.setFontSize(9).setTextColor(...SUBTLE)
    doc.text([`Bill total: ${amt(t.total)}`, `Bill received: ${amt(t.received)}`, `Bill outstanding: ${amt(t.outstanding)}`], M, y)
  }

  doc.setFontSize(8).setTextColor(...MUTED)
  if (s.receiptFooter) doc.text(s.receiptFooter, M, 280)

  doc.save(`${payment.id}-receipt.pdf`)
}

/** Prints a prescription: the printed template first, then the transparent handwriting image over the full A4 page. */
export function prescriptionPdf(db: DB, p: Prescription) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' })
  const s = db.settings
  const l = lookup(db)
  const patient = l.patient(p.patientId)
  const W = doc.internal.pageSize.getWidth()

  // Letterhead
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(16).text(s.hospitalName, M, 20)
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...MUTED)
  doc.text(s.tagline, M, 25)
  const lines = [s.address, [s.phone, s.email].filter(Boolean).join('   '), s.regNo ? `Reg No: ${s.regNo}` : ''].filter(Boolean)
  doc.text(lines, M, 30)
  doc.setDrawColor(...BLUE).setLineWidth(0.6).line(M, 44, W - M, 44)

  // Patient banner
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(11).text(patient?.name ?? '—', M, 52)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...SUBTLE)
  doc.text([
    `Age/Sex: ${patient ? `${patient.age} / ${patient.gender}` : '—'}`,
    `Date: ${fmtDate(p.date)}`,
    `${p.source} No: ${p.sourceId}`,
    `Consultant: ${l.userName(p.doctorId)}`,
  ], M, 58)
  doc.setDrawColor(232, 237, 244).line(M, 78, W - M, 78)

  // Rx heading and any typed notes
  doc.setTextColor(...BLUE).setFont('helvetica', 'bold').setFontSize(20).text('Rx', M, 90)
  if (p.notes) {
    doc.setTextColor(...NAVY).setFont('helvetica', 'normal').setFontSize(9)
    doc.text(doc.splitTextToSize(p.notes, W - 2 * M), M, 100)
  }

  // Footer
  if (s.prescriptionFooter) {
    doc.setTextColor(...MUTED).setFontSize(8).text(doc.splitTextToSize(s.prescriptionFooter, W - 2 * M), M, 270)
  }
  doc.setTextColor(...NAVY).setFontSize(9).text(l.userName(p.doctorId), W - M, 275, { align: 'right' })
  doc.setFontSize(8).setTextColor(...MUTED).text('Signature', W - M, 279, { align: 'right' })

  // Handwriting overlay (transparent PNG across the whole A4 page)
  if (p.image) {
    try {
      doc.addImage(p.image, 'PNG', 0, 0, 210, 297)
    } catch {
      // unsupported image: leave the printed template only
    }
  }

  const safe = (patient?.name ?? 'patient').replace(/[^\w -]/g, '').trim()
  doc.save(`${p.id}-${safe || 'prescription'}.pdf`)
}

/** Prints a case sheet: the sectioned template first, then the transparent handwriting image over the full A4 page. */
export function caseSheetPdf(db: DB, p: Prescription) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' })
  const s = db.settings
  const l = lookup(db)
  const patient = l.patient(p.patientId)
  const visit = p.source === 'OPD' ? db.opdVisits.find((v) => v.id === p.sourceId) : undefined
  const admission = p.source === 'IPD' ? db.admissions.find((a) => a.id === p.sourceId) : undefined
  const W = doc.internal.pageSize.getWidth()

  // Letterhead
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(16).text(s.hospitalName, M, 20)
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...MUTED)
  doc.text(s.tagline, M, 25)
  const lines = [s.address, [s.phone, s.email].filter(Boolean).join('   '), s.regNo ? `Reg No: ${s.regNo}` : ''].filter(Boolean)
  doc.text(lines, M, 30)
  doc.setDrawColor(...BLUE).setLineWidth(0.6).line(M, 44, W - M, 44)

  // Patient / visit banner
  doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(11).text(patient?.name ?? '—', M, 52)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...SUBTLE)
  doc.text([
    `Age/Sex: ${patient ? `${patient.age} / ${patient.gender}` : '—'}`,
    `Date: ${fmtDate(visit?.date ?? (admission ? admission.admittedAt.slice(0, 10) : p.date))}`,
    `${p.source} No: ${p.sourceId}${visit ? `    Token: ${visit.token}` : ''}`,
    `Consultant: ${l.userName(p.doctorId)}`,
    `Mobile: ${patient?.mobile ?? '—'}    Ref: ${l.doctorName(patient?.referringDoctorId)}`,
  ], M, 58)
  doc.setDrawColor(232, 237, 244).line(M, 82, W - M, 82)

  // Labelled sections with faint ruled writing lines
  const v = visit?.vitals
  const vitalsLine = [
    `Ht: ${v?.height ?? '____'} cm`,
    `Wt: ${v?.weight ?? '____'} kg`,
    `Temp: ${v?.temperature ?? '____'} F`,
    `Pulse: ${v?.pulse ?? '____'} bpm`,
    `SpO2: ${v?.spo2 ?? '____'} %`,
    `BP: ${v?.bp || '____'}`,
  ].join('    ')
  const examLine = 'CVS: ____________    CNS: ____________    PA: ____________    GPE: ____________'

  let y = 92
  const section = (title: string, ruledHeight: number, extra?: string[]) => {
    doc.setTextColor(...BLUE).setFont('helvetica', 'bold').setFontSize(10).text(title.toUpperCase(), M, y)
    y += 6
    if (extra?.length) {
      doc.setTextColor(...SUBTLE).setFont('helvetica', 'normal').setFontSize(8.5).text(extra, M, y)
      y += extra.length * 5
    }
    doc.setDrawColor(238, 242, 248).setLineWidth(0.2)
    for (let i = 0; i < ruledHeight; i += 7) doc.line(M, y + i, W - M, y + i)
    y += ruledHeight + 6
  }

  section('Presenting complaints', 30)
  section('Vitals & Examination', 30, [vitalsLine, examLine])
  section('Diagnosis', 24)
  section('Treatment / Advice', 30)

  // Footer
  doc.setTextColor(...MUTED).setFontSize(8).text('Follow-up: ____________________', M, 262)
  if (s.prescriptionFooter) {
    doc.text(doc.splitTextToSize(s.prescriptionFooter, W - 2 * M), M, 270)
  }
  doc.setTextColor(...NAVY).setFontSize(9).text(l.userName(p.doctorId), W - M, 275, { align: 'right' })
  doc.setFontSize(8).setTextColor(...MUTED).text('Signature', W - M, 279, { align: 'right' })

  // Handwriting overlay (transparent PNG across the whole A4 page)
  if (p.image) {
    try {
      doc.addImage(p.image, 'PNG', 0, 0, 210, 297)
    } catch {
      // unsupported image: leave the printed template only
    }
  }

  const safe = (patient?.name ?? 'patient').replace(/[^\w -]/g, '').trim()
  doc.save(`${p.id}-${safe || 'case-sheet'}.pdf`)
}

/** Flattens one page's strokes and lays the transparent PNG across the full A4 page. */
function overlayInk(doc: jsPDF, strokes: PrescriptionStroke[]) {
  if (!strokes.length) return
  try {
    doc.addImage(flattenStrokes(strokes), 'PNG', 0, 0, 210, 297)
  } catch {
    // unsupported image: leave the printed template only
  }
}

/**
 * Prints the two-page discharge summary: the printed template with the auto-fetched
 * admission block first, then the correct page of handwriting over each A4 page.
 * Page-2 ink is flattened on its own so it never bleeds onto page 1.
 */
export function dischargeSummaryPdf(db: DB, p: Prescription) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' })
  const s = db.settings
  const l = lookup(db)
  const patient = l.patient(p.patientId)
  const admission = db.admissions.find((a) => a.id === p.sourceId)
  const doctor = db.users.find((u) => u.id === p.doctorId)
  const W = doc.internal.pageSize.getWidth()
  const indoor = p.sourceId || '—'
  const outdoor = p.patientId || '—'
  const name = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : '—'
  const admitted = admission ? fmtDateTime(admission.admittedAt) : '—'
  const discharged = admission?.dischargedAt ? fmtDateTime(admission.dischargedAt) : '—'
  const mediclaim = admission?.mediclaim ? 'YES' : 'NO'
  const consultant = `${doctor?.name ?? '—'}${doctor?.qualification ? `  (${doctor.qualification})` : ''}`

  let y = 46
  const section = (title: string, ruledHeight: number, extra?: string[]) => {
    doc.setTextColor(...BLUE).setFont('helvetica', 'bold').setFontSize(10).text(title.toUpperCase(), M, y)
    y += 6
    if (extra?.length) {
      doc.setTextColor(...SUBTLE).setFont('helvetica', 'normal').setFontSize(8.5).text(extra, M, y)
      y += extra.length * 5
    }
    doc.setDrawColor(238, 242, 248).setLineWidth(0.2)
    for (let i = 0; i < ruledHeight; i += 7) doc.line(M, y + i, W - M, y + i)
    y += ruledHeight + 6
  }
  const autoBlock = (lines: string[]) => {
    doc.setTextColor(...NAVY).setFont('helvetica', 'bold').setFontSize(12).text(name, M, y + 6)
    y += 13
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...SUBTLE)
    for (const ln of lines) {
      const wrapped = doc.splitTextToSize(pdfSafe(ln), W - 2 * M) as string[]
      for (const w of wrapped) { doc.text(w, M, y); y += 5.2 }
    }
    doc.setDrawColor(232, 237, 244).setLineWidth(0.3).line(M, y + 1, W - M, y + 1)
    y += 8
  }
  const header = () => {
    y = letterhead(doc, s, 'Discharge Summary')
    doc.setTextColor(...SUBTLE).setFont('helvetica', 'normal').setFontSize(9).text(pdfSafe(`Consultant: ${consultant}`), W - M, y - 1, { align: 'right' })
  }

  // ── Page 1 ───────────────────────────────────────────────────────
  header()
  autoBlock([
    `Indoor No: ${indoor}    Outdoor No: ${outdoor}`,
    `Admission: ${admitted}    Discharge: ${discharged}`,
    `Age/Sex: ${patient ? `${patient.age} / ${patient.gender}` : '—'}    Mediclaim: ${mediclaim}`,
    `Address: ${patient?.address ?? '—'}`,
  ])
  section('Provisional Diagnosis', 30)
  section('On Admission', 24, ['BP: ________     Pulse: ________ /min     SpO2: ________ %'])
  section('Investigation', 30)
  doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(8).text('Page 1 of 2', M, 286)
  overlayInk(doc, p.strokes.filter((st) => (st.page ?? 0) === 0))

  // ── Page 2 ───────────────────────────────────────────────────────
  doc.addPage()
  header()
  autoBlock([
    `Indoor No: ${indoor}    Admission: ${admitted}    Discharge: ${discharged}    Mediclaim: ${mediclaim}`,
  ])
  section('Final Diagnosis', 30)
  section('On Discharge', 24, ['BP: ________     Pulse: ________ /min     SpO2: ________ %'])
  section('Treatment Given in Hospital', 30)
  section('Treatment on Discharge', 30)
  section('Advice', 24)
  doc.setTextColor(...MUTED).setFont('helvetica', 'normal').setFontSize(8).text('Page 2 of 2', M, 286)
  doc.setTextColor(...NAVY).setFontSize(9).text(doctor?.name ?? '—', W - M, 279, { align: 'right' })
  doc.setFontSize(8).setTextColor(...MUTED).text('Signature', W - M, 283, { align: 'right' })
  overlayInk(doc, p.strokes.filter((st) => (st.page ?? 0) === 1))

  const safe = (patient?.name ?? 'patient').replace(/[^\w -]/g, '').trim()
  doc.save(`${p.id}-${safe || 'discharge-summary'}.pdf`)
}

/** Lays inline certificate runs out word by word in Times, wrapping at maxWidth and underlining marked runs. */
function drawRuns(
  doc: jsPDF,
  runs: CertRun[],
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  opts: { fontSize?: number; draw?: boolean } = {},
): number {
  const size = opts.fontSize ?? 12
  const draw = opts.draw ?? true
  doc.setTextColor(...NAVY)
  let cx = x
  let cy = y
  for (const run of runs) {
    doc.setFont('times', run.bold ? 'bold' : 'normal').setFontSize(size)
    const tokens = run.text.match(/\s+|\S+/g) ?? [run.text]
    for (const token of tokens) {
      const safe = pdfSafe(token)
      const width = doc.getTextWidth(safe)
      const space = /^\s+$/.test(token)
      if (space && cx === x) continue
      if (cx + width > x + maxWidth && cx > x) {
        cy += lineHeight
        cx = x
        if (space) continue
      }
      if (!space && draw) {
        doc.text(safe, cx, cy)
        if (run.underline) doc.setDrawColor(...NAVY).setLineWidth(0.3).line(cx, cy + 1, cx + width, cy + 1)
      }
      cx += width
    }
  }
  return cy
}

/** A treatment or fitness certificate, optionally with the patient details left blank. */
export function certificatePdf(db: DB, cert: Certificate, blank = false) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' })
  const s = db.settings
  const l = lookup(db)
  const patient = l.patient(cert.patientId)
  const doctor = db.users.find((u) => u.id === cert.doctorId)
  const patientName = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : ''
  const content = certificateContent(cert, { blank, patientName })

  // Decorative triple rule around the whole sheet, inset inside the A4 margins.
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(1.1).rect(9, 9, 192, 279)
  doc.setLineWidth(0.35).rect(11.5, 11.5, 187, 274)
  doc.setLineWidth(0.15).rect(13.5, 13.5, 183, 270)

  // Certificate letterhead: a centred block inside the decorative frame, logo first.
  let cy = 20

  if (s.logo) {
    try {
      const props = doc.getImageProperties(s.logo)
      const scale = Math.min(40 / props.width, 14 / props.height)
      const w = props.width * scale
      const h = props.height * scale
      doc.addImage(s.logo, 105 - w / 2, cy + (14 - h) / 2, w, h)
      cy += 14 + 3
    } catch {
      // unsupported image format: fall back to the text-only header
    }
  }

  doc.setTextColor(...NAVY).setFont('times', 'bold').setFontSize(16)
  doc.text(pdfSafe(s.hospitalName), 105, cy + 5, { align: 'center' })
  cy += 9

  doc.setFont('times', 'normal').setFontSize(9.5).setTextColor(...SUBTLE)
  doc.text(pdfSafe(s.tagline), 105, cy + 3, { align: 'center' })
  cy += 5.5

  doc.setFont('times', 'normal').setFontSize(9).setTextColor(...MUTED)
  doc.text(pdfSafe(s.address), 105, cy + 3, { align: 'center' })
  cy += 5.5

  doc.setFont('times', 'normal').setFontSize(8.5).setTextColor(...MUTED)
  doc.text(pdfSafe(`${[s.phone, s.email].filter(Boolean).join('  ·  ')}${s.regNo ? `  ·  Reg ${s.regNo}` : ''}`), 105, cy + 3, { align: 'center' })
  cy += 5.5

  // Divider across the inner frame, just below the contact line.
  const headerBottom = cy
  doc.setDrawColor(...NAVY).setLineWidth(0.5).line(20, headerBottom, 190, headerBottom)

  // Serial number (top-left) and date (top-right), just under the header.
  const serialY = headerBottom + 7
  doc.setTextColor(...SUBTLE).setFont('times', 'normal').setFontSize(9.5)
  doc.text(`Sr. No: ${blank ? BLANK : cert.serialNo || cert.id}`, 24, serialY)
  doc.text(`Date: ${blank ? BLANK : fmtDate(cert.date)}`, 186, serialY, { align: 'right' })

  // Title with a centred ornamental rule + diamond underneath.
  const titleY = serialY + 16
  doc.setTextColor(...NAVY).setFont('times', 'bold').setFontSize(22)
  doc.text(content.title, 105, titleY, { align: 'center', charSpace: 0.6 })

  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.5).line(78, titleY + 5.5, 102.8, titleY + 5.5)
  doc.line(107.2, titleY + 5.5, 132, titleY + 5.5)
  doc.setFillColor(...NAVY)
  doc.triangle(105, titleY + 4.1, 106.4, titleY + 5.5, 105, titleY + 6.9, 'F')
  doc.triangle(105, titleY + 4.1, 103.6, titleY + 5.5, 105, titleY + 6.9, 'F')

  if (content.salutation) {
    doc.setFont('times', 'bold').setFontSize(12).setTextColor(...NAVY)
    doc.text(content.salutation.map((r) => r.text).join(''), 105, titleY + 14, { align: 'center' })
  }

  // Body text, wrapped in Times; shrink slightly if it would collide with the signature area.
  const bodyY = content.salutation ? titleY + 24 : titleY + 16
  const measured = drawRuns(doc, content.body, 26, bodyY, 158, 7, { draw: false })
  const body = measured > 225
    ? drawRuns(doc, content.body, 26, bodyY, 158, 6.2, { fontSize: 10.5 })
    : drawRuns(doc, content.body, 26, bodyY, 158, 7)

  if (content.closing) {
    doc.setFont('times', 'bold').setFontSize(12).setTextColor(...NAVY)
    doc.text(content.closing.map((r) => r.text).join(''), 105, body + 12, { align: 'center' })
  }

  // Uploaded doctor's stamp (bottom-right, over the signature). A readable stamp
  // replaces the circular seal placeholder; blank certificates never carry it.
  let stamp: { w: number; h: number } | null = null
  if (s.stamp && !blank) {
    try {
      const props = doc.getImageProperties(s.stamp)
      const scale = Math.min(30 / props.width, 30 / props.height)
      stamp = { w: props.width * scale, h: props.height * scale }
    } catch {
      // unsupported image: fall back to the circular seal placeholder
    }
  }

  // Circular seal (bottom-left) — mostly empty so a physical stamp can be applied.
  if (!stamp) {
    doc.setDrawColor(...NAVY).setLineWidth(0.5)
    doc.circle(58, 244, 17, 'S')
    doc.circle(58, 244, 14, 'S')
    doc.setFont('times', 'normal').setFontSize(6.5).setTextColor(...MUTED)
    doc.text('HOSPITAL SEAL', 58, 244, { align: 'center', baseline: 'middle' })
  }

  // Signature block (bottom-right).
  doc.setDrawColor(...NAVY).setLineWidth(0.4).line(132, 242, 192, 242)
  doc.setFont('times', 'bold').setFontSize(12).setTextColor(...NAVY)
  doc.text(blank ? BLANK : doctor?.name ?? '—', 192, 249, { align: 'right' })
  doc.setFont('times', 'normal').setFontSize(9.5).setTextColor(...SUBTLE)
  doc.text(blank ? BLANK : doctor?.qualification ?? '', 192, 254.5, { align: 'right' })
  doc.text(`Reg. No: ${blank ? BLANK : doctor?.regNo ?? '—'}`, 192, 259.5, { align: 'right' })

  // Draw the stamp translucently over the signed name, like a rubber stamp.
  if (stamp) {
    try {
      const GState = (doc as unknown as { GState?: new (parameters: { opacity?: number }) => unknown }).GState
      const fade = GState && typeof doc.setGState === 'function' ? GState : null
      if (fade) doc.setGState(new fade({ opacity: 0.9 }))
      try {
        doc.addImage(s.stamp, 170 - stamp.w / 2, 251 - stamp.h / 2, stamp.w, stamp.h)
      } finally {
        if (fade) doc.setGState(new fade({ opacity: 1 }))
      }
    } catch {
      // the seal was already skipped; ignore a failed overlay
    }
  }

  // Centred hospital name + address footer, inside the border.
  doc.setFont('times', 'bold').setFontSize(11).setTextColor(...NAVY)
  doc.text(pdfSafe(s.hospitalName), 105, 276, { align: 'center' })
  doc.setFont('times', 'normal').setFontSize(8).setTextColor(...MUTED)
  doc.text(pdfSafe(s.address), 105, 281, { align: 'center' })

  doc.save(`${blank ? 'blank-' : ''}${cert.id}-${cert.type}-certificate.pdf`)
}
