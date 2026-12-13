import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Bill, Certificate, DB, Payment, Prescription, PrescriptionStroke, Settings } from '../types'
import { billTotals, isFirstVisit, lookup } from './domain'
import { fmtDate } from './utils'
import { flattenStrokes } from '../modules/prescriptions/PrescriptionCanvas'
import { certificatePrims } from '../modules/certificates/certificateLayout'
import { dischargePrims } from '../modules/prescriptions/dischargeLayout'
import { caseSheetPrims } from '../modules/prescriptions/caseSheetLayout'
import { drawPdf, pdfText } from './printLayout'

// The built-in PDF fonts have no rupee glyph.
const amt = (n: number) => `${n < 0 ? '-' : ''}Rs. ${Math.abs(n).toLocaleString('en-IN')}`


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
  if (s.letterhead) {
    drawPdf(doc, [{ t: 'image', src: s.letterhead, x: M, y: 6, w: w - 2 * M, h: 27 }])
  } else {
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
      pdfText(doc, s.hospitalName.charAt(0), M + 7, 21, { size: 14, bold: true, align: 'center', color: [255, 255, 255] })
    }
    pdfText(doc, s.hospitalName, M + 18, 17, { size: 15, bold: true, color: NAVY })
    pdfText(doc, s.tagline, M + 18, 22, { size: 8.5, color: MUTED })
    pdfText(doc, s.address, M + 18, 26, { size: 8.5, color: MUTED })
    pdfText(doc, `${[s.phone, s.mobile, s.email].filter(Boolean).join('   ')}${s.regNo ? `   Reg: ${s.regNo}` : ''}`, M + 18, 30, { size: 8.5, color: MUTED })
  }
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
