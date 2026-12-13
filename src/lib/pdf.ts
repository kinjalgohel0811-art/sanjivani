import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Bill, Certificate, DB, Payment, Prescription, PrescriptionStroke } from '../types'
import { balanceAt, bedCharges, billTotals, isFirstVisit, lookup, salutation } from './domain'
import { referrerOf } from './referral'
import { fmtDate, fmtDateTime, rupeesInWords } from './utils'
import { flattenStrokes } from '../modules/prescriptions/PrescriptionCanvas'
import { certificatePrims } from '../modules/certificates/certificateLayout'
import { dischargePrims, headerPrims } from '../modules/prescriptions/dischargeLayout'
import { caseSheetPrims, prescriptionPrims } from '../modules/prescriptions/caseSheetLayout'
import { INK, SUBTLE, drawPdf, fitSize, pdfText } from './printLayout'

// The built-in PDF fonts have no rupee glyph.
const amt = (n: number) => `${n < 0 ? '-' : ''}Rs. ${Math.abs(n).toLocaleString('en-IN')}`



const lastY = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

/** Table look shared by the invoice and receipt: black rules like the hospital's other printed forms. */
const formTable = {
  theme: 'grid' as const,
  margin: { left: 12, right: 12, bottom: 20 },
  styles: { fontSize: 9, textColor: INK, lineColor: [150, 158, 172] as [number, number, number], lineWidth: 0.2, cellPadding: 2 },
  headStyles: { fillColor: [236, 238, 242] as [number, number, number], textColor: INK, fontStyle: 'bold' as const },
}

/** Hospital header (same as the OPD sheet), document title and the patient block. Returns the next y. */
function billHeader(doc: jsPDF, db: DB, bill: Bill | undefined, title: string, patientId: string, rows: [string, string][]): number {
  const l = lookup(db)
  const patient = l.patient(patientId)
  const source = bill?.source === 'OPD' ? l.opd(bill.sourceId) : bill ? l.admission(bill.sourceId) : undefined
  const doctor = db.users.find((u) => u.id === source?.doctorId)
  drawPdf(doc, headerPrims(db.settings, doctor, doctor?.name ?? ''))
  pdfText(doc, title, 105, 49, { size: 13, bold: true, align: 'center', color: INK })

  const left: [string, string][] = [
    ['NAME', patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : '-'],
    ['AGE / SEX', patient ? `${patient.age}Y / ${patient.gender}` : '-'],
    ['ADDRESS', patient?.address || '-'],
    ['MOBILE', patient?.mobile || '-'],
    ['UHID', patientId],
    ['REF. DR.', l.doctorName(bill ? referrerOf(db, bill) : patient?.referringDoctorId)],
  ]
  const column = (items: [string, string][], x: number, valueX: number, width: number) => {
    let y = 57
    for (const [label, value] of items) {
      pdfText(doc, label, x, y, { size: 8.5, bold: true, color: SUBTLE })
      pdfText(doc, ':', valueX - 3, y, { size: 8.5, bold: true, color: SUBTLE })
      // Long addresses wrap; Gujarati text is shrunk to fit on one line instead.
      const latin = !/[^\u0000-\u00ff]/.test(value)
      doc.setFont('helvetica', 'normal').setFontSize(9)
      const lines: string[] = latin ? (doc.splitTextToSize(value, width) as string[]) : [value]
      lines.forEach((line, i) => pdfText(doc, line, valueX, y + i * 4, { size: latin ? 9 : fitSize(line, 9, width), color: INK }))
      y += 5 + (lines.length - 1) * 4
    }
    return y
  }
  const end = Math.max(column(left, 12, 39, 72), column(rows, 118, 149, 49))
  doc.setDrawColor(...INK).setLineWidth(0.4).line(12, end - 1, 198, end - 1)
  return end + 3
}

/** Continues on a new page when `height` mm would not fit. */
function room(doc: jsPDF, y: number, height: number): number {
  if (y + height <= 280) return y
  doc.addPage()
  return 18
}

export function invoicePdf(db: DB, bill: Bill) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait', compress: true })
  const s = db.settings
  const t = billTotals(db, bill)
  const admission = bill.source === 'IPD' ? db.admissions.find((a) => a.id === bill.sourceId) : undefined

  const info: [string, string][] = [
    ['BILL NO', bill.id],
    ['BILL DATE', fmtDate(bill.date)],
    [bill.source === 'OPD' ? 'OPD NO' : 'IPD NO', bill.sourceId],
    ...(admission ? ([
      ['ADMITTED', fmtDateTime(admission.admittedAt)],
      ['DISCHARGED', admission.dischargedAt ? fmtDateTime(admission.dischargedAt) : 'Still admitted'],
    ] as [string, string][]) : []),
    ['STATUS', t.cancelled ? `Cancelled${t.received > 0 ? ' - refund due' : ''}` : t.state],
  ]
  let y = billHeader(doc, db, bill, 'BILL / INVOICE', bill.patientId, info)

  const rows = [
    ...(admission ? bedCharges(admission).map((r) => ['Room charges', 'Room', `${r.days} day(s)`, amt(r.rate), amt(r.days * r.rate)]) : []),
    ...bill.items.map((i) => [i.description, i.kind, String(i.qty), amt(i.rate), amt(i.qty * i.rate)]),
  ]
  autoTable(doc, {
    ...formTable,
    startY: y,
    head: [['#', 'Particulars', 'Category', 'Qty', 'Rate', 'Amount']],
    body: rows.length ? rows.map((r, i) => [String(i + 1), ...r]) : [['', 'No charges', '', '', '', amt(0)]],
    columnStyles: { 0: { cellWidth: 9 }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
  })

  const totals: [string, string][] = [
    ['Gross amount', amt(t.subtotal)],
    ...(t.discount ? [['Discount', amt(-t.discount)] as [string, string]] : []),
    ['Net amount', amt(t.total)],
    ['Paid', amt(t.received)],
    [t.outstanding < 0 ? 'Refund due' : 'Balance due', amt(Math.abs(t.outstanding))],
  ]
  y = room(doc, lastY(doc) + 3, totals.length * 7 + 14)
  autoTable(doc, {
    ...formTable,
    startY: y,
    margin: { left: 118, right: 12 },
    body: totals,
    columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'right' } },
  })
  y = lastY(doc) + 6
  pdfText(doc, `Net amount in words: ${rupeesInWords(t.total)}`, 12, y, { size: 9, bold: true, color: INK })
  y += 6

  const payments = db.payments.filter((p) => p.billId === bill.id)
  if (payments.length) {
    autoTable(doc, {
      ...formTable,
      startY: room(doc, y, 20),
      head: [['Receipt', 'Date', 'Method', 'Amount']],
      body: payments.map((p) => [
        p.reverses ? `${p.id} (cancels ${p.reverses})` : p.amount < 0 ? `${p.id} (refund)` : p.id,
        fmtDate(p.date), `${p.method}${p.reference ? ` - ${p.reference}` : ''}`, amt(p.amount),
      ]),
      columnStyles: { 3: { halign: 'right' } },
    })
    y = lastY(doc) + 6
  }

  y = room(doc, y, 34)
  if (bill.discount && bill.discountReason && t.discount) {
    pdfText(doc, `Discount reason: ${bill.discountReason}`, 12, y, { size: 8.5, color: SUBTLE })
    y += 5
  }
  for (const text of [s.invoiceTerms, s.invoiceFooter].filter(Boolean)) {
    pdfText(doc, text, 12, y, { size: fitSize(text, 8.5, 130), color: SUBTLE })
    y += 5
  }
  if (s.showSignatureLine) {
    doc.setDrawColor(...INK).setLineWidth(0.3).line(148, y + 12, 198, y + 12)
    pdfText(doc, 'Authorised signatory', 198, y + 17, { size: 9, bold: true, align: 'right', color: INK })
  }

  doc.save(`${bill.id}-invoice.pdf`)
}

export function receiptPdf(db: DB, payment: Payment) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait', compress: true })
  const s = db.settings
  const l = lookup(db)
  const bill = db.bills.find((b) => b.id === payment.billId)
  const balance = balanceAt(db, payment)
  const back = payment.amount < 0
  const amount = Math.abs(payment.amount)

  const y = billHeader(doc, db, bill, payment.reverses ? 'PAYMENT CANCELLATION' : back ? 'REFUND VOUCHER' : 'PAYMENT RECEIPT', payment.patientId, [
    ['RECEIPT NO', payment.id],
    ['DATE', fmtDate(payment.date)],
    ['BILL NO', payment.billId],
    ['METHOD', payment.method],
    ...(payment.reference ? [['REFERENCE', payment.reference] as [string, string]] : []),
  ])

  autoTable(doc, {
    ...formTable,
    startY: y,
    head: [['Particulars', 'Amount']],
    body: [[payment.reverses ? `Cancels payment ${payment.reverses}` : back ? 'Amount refunded' : 'Amount received', amt(amount)]],
    columnStyles: { 1: { halign: 'right' } },
  })
  let ty = lastY(doc) + 6
  pdfText(doc, `In words: ${rupeesInWords(amount)}`, 12, ty, { size: 9, bold: true, color: INK })
  if (payment.note) pdfText(doc, `Reason: ${payment.note}`, 12, (ty += 6), { size: 9, color: INK })

  // Balance as it stood right after this entry, so an old receipt reprints the same.
  if (balance) {
    autoTable(doc, {
      ...formTable,
      startY: ty + 4,
      margin: { left: 118, right: 12 },
      body: [['Bill amount', amt(balance.total)], ['Paid up to this receipt', amt(balance.paid)], [balance.outstanding < 0 ? 'Refund due' : 'Balance', amt(Math.abs(balance.outstanding))]],
      columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'right' } },
    })
    ty = lastY(doc)
  }

  doc.setDrawColor(...INK).setLineWidth(0.3).line(148, ty + 22, 198, ty + 22)
  pdfText(doc, back ? 'Authorised signatory' : 'Received by', 198, ty + 27, { size: 9, bold: true, align: 'right', color: INK })
  pdfText(doc, l.userName(payment.receivedBy), 198, ty + 32, { size: 9, align: 'right', color: SUBTLE })
  if (s.receiptFooter) pdfText(doc, s.receiptFooter, 12, ty + 32, { size: fitSize(s.receiptFooter, 8.5, 130), color: SUBTLE })

  doc.save(`${payment.id}-receipt.pdf`)
}

/** A handwritten prescription on the OPD sheet layout (the same layout the screen paper uses). */
export function prescriptionPdf(db: DB, p: Prescription) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait', compress: true })
  const patient = lookup(db).patient(p.patientId)
  drawPdf(doc, prescriptionPrims(db, p))
  if (p.notes) {
    doc.setTextColor(23, 43, 77).setFont('helvetica', 'normal').setFontSize(10)
    doc.text(doc.splitTextToSize(p.notes, 120), 80, 178)
  }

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

/** The OPD case sheet: the printed form (shared layout with the screen) plus the handwriting. */
export function caseSheetPdf(db: DB, p: Prescription) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait', compress: true })
  const l = lookup(db)
  const patient = l.patient(p.patientId)
  const visit = p.source === 'OPD' ? db.opdVisits.find((v) => v.id === p.sourceId) : undefined
  const doctor = db.users.find((u) => u.id === p.doctorId)
  drawPdf(doc, caseSheetPrims({
    hospital: db.settings, patient, visit, visitNo: p.sourceId, doctor,
    doctorName: doctor?.name ?? l.userName(p.doctorId),
    refDoctor: l.doctorName(patient?.referringDoctorId),
    isNew: visit ? isFirstVisit(db, visit) : true,
  }))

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
 * Prints the two-page discharge summary from the same layout as the on-screen paper,
 * then lays the matching page of handwriting over each A4 page.
 * Page-2 ink is flattened on its own so it never bleeds onto page 1.
 */
export function dischargeSummaryPdf(db: DB, p: Prescription) {
  // compress: the handwriting and any Gujarati text are embedded as images.
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait', compress: true })
  const patient = lookup(db).patient(p.patientId)
  const admission = db.admissions.find((a) => a.id === p.sourceId)
  const doctor = db.users.find((u) => u.id === p.doctorId)
  const input = { hospital: db.settings, patient, admission, indoorNo: p.sourceId, doctor, doctorName: doctor?.name ?? '' }

  drawPdf(doc, dischargePrims(input, 1))
  overlayInk(doc, p.strokes.filter((st) => (st.page ?? 0) === 0))
  doc.addPage()
  drawPdf(doc, dischargePrims(input, 2))
  overlayInk(doc, p.strokes.filter((st) => (st.page ?? 0) === 1))

  const safe = (patient?.name ?? 'patient').replace(/[^\w -]/g, '').trim()
  doc.save(`${p.id}-${safe || 'discharge-summary'}.pdf`)
}

/** A treatment or fitness certificate, optionally with the patient details left blank. */
export function certificatePdf(db: DB, cert: Certificate, blank = false) {
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait', compress: true })
  const patient = lookup(db).patient(cert.patientId)
  const doctor = db.users.find((u) => u.id === cert.doctorId)
  drawPdf(doc, certificatePrims({ hospital: db.settings, cert, patient, doctor, blank }))
  doc.save(`${blank ? 'blank-' : ''}${cert.id}-${cert.type}-certificate.pdf`)
}
