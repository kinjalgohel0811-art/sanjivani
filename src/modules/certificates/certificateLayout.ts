import type { Certificate, Patient, Settings, User } from '../../types'
import { salutation } from '../../lib/domain'
import { fmtDate } from '../../lib/utils'
import { diamond, fitSize, measure, type Prim, type RGB, type TextStyle } from '../../lib/printLayout'
import { BLANK, certificateContent, type CertRun } from './certificateText'

const NAVY: RGB = [22, 41, 74]
const INK: RGB = [33, 37, 45]
const GOLD: RGB = [168, 128, 62]
const SOFT: RGB = [96, 106, 122]
const WASH: RGB = [248, 245, 238]

const BODY_X = 28
const BODY_W = 154
const BLANK_W = 34

export interface CertificateInput {
  hospital: Settings
  cert: Certificate
  patient?: Patient
  doctor?: User
  blank?: boolean
}

/** Centred text with letter-spacing, positioned from its measured width so screen and PDF agree. */
function spaced(out: Prim[], s: string, cx: number, y: number, st: TextStyle & { spacing: number }) {
  const w = measure(s, st) + st.spacing * Math.max(0, s.length - 1)
  out.push({ t: 'text', x: cx - w / 2, y, s, ...st })
}

/** The decorative frame: a heavy navy rule, a fine gold rule, corner brackets and diamonds. */
function frame(out: Prim[]) {
  out.push({ t: 'rect', x: 8, y: 8, w: 194, h: 281, lw: 1.2, color: NAVY })
  out.push({ t: 'rect', x: 11, y: 11, w: 188, h: 275, lw: 0.35, color: GOLD })
  const corners: [number, number, number, number][] = [[11, 11, 1, 1], [199, 11, -1, 1], [11, 286, 1, -1], [199, 286, -1, -1]]
  for (const [x, y, dx, dy] of corners) {
    out.push(diamond(x, y, 1.8, GOLD))
    out.push({ t: 'line', x1: x + dx * 4, y1: y + dy * 4, x2: x + dx * 16, y2: y + dy * 4, w: 0.6, color: NAVY })
    out.push({ t: 'line', x1: x + dx * 4, y1: y + dy * 4, x2: x + dx * 4, y2: y + dy * 16, w: 0.6, color: NAVY })
  }
}

/** A faint emblem behind the text: the hospital logo when there is one, otherwise a medical cross in a ring. */
function watermark(out: Prim[], h: Settings) {
  const cx = 105
  const cy = 195
  if (h.logo) {
    out.push({ t: 'image', src: h.logo, x: cx - 42, y: cy - 42, w: 84, h: 84, valign: 'middle', opacity: 0.06 })
    return
  }
  out.push({ t: 'circle', cx, cy, r: 34, lw: 0.7, color: [243, 240, 233] })
  out.push({ t: 'circle', cx, cy, r: 30.5, lw: 0.25, color: [243, 240, 233] })
  out.push({ t: 'rect', x: cx - 6.5, y: cy - 21, w: 13, h: 42, r: 1.5, lw: 0, fill: [250, 248, 243] })
  out.push({ t: 'rect', x: cx - 21, y: cy - 6.5, w: 42, h: 13, r: 1.5, lw: 0, fill: [250, 248, 243] })
}

function header(out: Prim[], h: Settings): number {
  if (h.letterhead) {
    out.push({ t: 'image', src: h.letterhead, x: 20, y: 16, w: 170, h: 33 })
  } else {
    if (h.logo) out.push({ t: 'image', src: h.logo, x: 20, y: 18, w: 22, h: 22, valign: 'middle' })
    const maxW = h.logo ? 120 : 160
    out.push({ t: 'text', x: 105, y: 28, s: h.hospitalName, size: fitSize(h.hospitalName, 22, maxW, true, true), bold: true, serif: true, align: 'center', color: NAVY })
    if (h.tagline) {
      const tag = h.tagline.toUpperCase()
      const st = { size: 8, bold: true, color: GOLD, spacing: 0.9 }
      if (/[^\u0000-ÿ]/.test(tag)) out.push({ t: 'text', x: 105, y: 34.5, s: h.tagline, size: 9.5, bold: true, align: 'center', color: GOLD })
      else spaced(out, tag.replace(/\s*[·•|]\s*/g, '  |  '), 105, 34.5, st)
    }
    if (h.address) out.push({ t: 'text', x: 105, y: 40.5, s: h.address, size: fitSize(h.address, 9.5, 160, false, true), serif: true, align: 'center', color: SOFT })
    const contact = [h.phone && `Ph: ${h.phone}`, h.mobile && `Mo: ${h.mobile}`, h.email, h.regNo && `Reg. ${h.regNo}`].filter(Boolean).join('   |   ')
    if (contact) out.push({ t: 'text', x: 105, y: 45.5, s: contact, size: fitSize(contact, 8.5, 165, false, true), serif: true, align: 'center', color: SOFT })
  }
  out.push({ t: 'line', x1: 20, y1: 51, x2: 190, y2: 51, w: 0.7, color: NAVY })
  out.push({ t: 'line', x1: 20, y1: 52.4, x2: 190, y2: 52.4, w: 0.25, color: GOLD })
  return 52.4
}

type Word = { s: string; w: number; run: number; bold?: boolean; underline?: boolean; blank?: boolean; space: number }

/**
 * Lays the certificate runs out word by word, justified, with filled-in values bold and
 * underlined (one continuous rule across a multi-word value) and blanks as empty rules.
 */
function flow(out: Prim[], runs: CertRun[], y: number, o: { size: number; lh: number; color?: RGB; indent?: number }): number {
  const words: Word[] = []
  runs.forEach((r, run) => {
    const st = { size: o.size, bold: r.bold, serif: true }
    const space = measure(' ', st)
    if (r.text === BLANK) {
      words.push({ s: '', w: BLANK_W, run, blank: true, space: 0 })
      return
    }
    for (const part of r.text.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) {
        if (words.length) words[words.length - 1].space = space
        continue
      }
      words.push({ s: part, w: measure(part, st), run, bold: r.bold, underline: r.underline, space: 0 })
    }
  })
  // A word carries the gap after it only where the source text had whitespace,
  // so "fever" + "." stays joined across runs.
  const lines: Word[][] = [[]]
  let lineW = 0
  for (const w of words) {
    const cur = lines[lines.length - 1]
    const gap = cur.length ? cur[cur.length - 1].space : 0
    if (cur.length && lineW + gap + w.w > BODY_W) {
      lines.push([w])
      lineW = w.w
    } else {
      cur.push(w)
      lineW += gap + w.w
    }
  }

  lines.forEach((line, li) => {
    const natural = line.reduce((sum, w, i) => sum + w.w + (i < line.length - 1 ? w.space : 0), 0)
    const gaps = line.slice(0, -1).filter((w) => w.space > 0).length
    const last = li === lines.length - 1
    const extra = !last && gaps ? Math.min((BODY_W - natural) / gaps, 4) : 0
    let x = BODY_X + (o.indent ?? 0)
    line.forEach((w, i) => {
      const color = w.bold ? NAVY : (o.color ?? INK)
      if (w.blank) {
        out.push({ t: 'line', x1: x, y1: y + 1.2, x2: x + w.w, y2: y + 1.2, w: 0.3, color: SOFT })
      } else {
        out.push({ t: 'text', x, y, s: w.s, size: o.size, bold: w.bold, serif: true, color })
        if (w.underline) {
          const next = line[i + 1]
          const joins = next && next.run === w.run && next.underline && w.space > 0
          const end = x + w.w + (joins ? w.space + extra : 0)
          out.push({ t: 'line', x1: x, y1: y + 1.3, x2: end, y2: y + 1.3, w: 0.25, color: GOLD })
        }
      }
      x += w.w + (w.space > 0 ? w.space + extra : 0)
    })
    if (!last) y += o.lh
  })
  return y
}

/** The certificate page as drawing primitives in mm, shared by the screen preview and the PDF. */
export function certificatePrims({ hospital: h, cert, patient, doctor, blank = false }: CertificateInput): Prim[] {
  const out: Prim[] = []
  const patientName = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : ''
  const content = certificateContent(cert, { blank, patientName, gender: patient?.gender })

  watermark(out, h)
  frame(out)
  const top = header(out, h)

  // Serial number and date.
  const metaY = top + 9
  const label: TextStyle = { size: 9.5, serif: true, color: SOFT }
  out.push({ t: 'text', x: 22, y: metaY, s: 'Serial No.', ...label })
  out.push({ t: 'text', x: 22 + measure('Serial No. ', label), y: metaY, s: blank ? '' : cert.serialNo || cert.id, size: 10.5, bold: true, serif: true, color: NAVY })
  if (blank) out.push({ t: 'line', x1: 40, y1: metaY + 1, x2: 72, y2: metaY + 1, w: 0.3, color: SOFT })
  const date = blank ? '' : fmtDate(cert.date)
  const dateW = blank ? 32 : measure(date, { size: 10.5, bold: true, serif: true })
  out.push({ t: 'text', x: 188 - dateW - measure('Date ', label), y: metaY, s: 'Date', ...label })
  if (blank) out.push({ t: 'line', x1: 188 - dateW, y1: metaY + 1, x2: 188, y2: metaY + 1, w: 0.3, color: SOFT })
  else out.push({ t: 'text', x: 188, y: metaY, s: date, size: 10.5, bold: true, serif: true, align: 'right', color: NAVY })

  // Title with ornament.
  const titleY = metaY + 22
  const titleSize = content.title.length > 12 ? 24 : 30
  spaced(out, content.title, 105, titleY, { size: titleSize, bold: true, serif: true, color: NAVY, spacing: content.title.length > 12 ? 1.4 : 2.6 })
  const oy = titleY + 7
  out.push({ t: 'line', x1: 66, y1: oy, x2: 99, y2: oy, w: 0.4, color: GOLD })
  out.push({ t: 'line', x1: 111, y1: oy, x2: 144, y2: oy, w: 0.4, color: GOLD })
  out.push(diamond(105, oy, 2.2, GOLD))
  out.push(diamond(101.2, oy, 0.9, GOLD), diamond(108.8, oy, 0.9, GOLD))

  let y = oy + 15
  if (content.salutation) {
    spaced(out, content.salutation.map((r) => r.text).join(''), 105, y, { size: 11.5, bold: true, serif: true, color: NAVY, spacing: 0.5 })
    y += 13
  } else {
    y += 3
  }

  y = flow(out, content.body, y, { size: 13, lh: 10 })

  if (content.remarks) {
    y += 14
    out.push({ t: 'rect', x: BODY_X - 2, y: y - 6.5, w: BODY_W + 4, h: 10, r: 1, lw: 0, fill: WASH })
    out.push({ t: 'rect', x: BODY_X - 2, y: y - 6.5, w: 1.1, h: 10, lw: 0, fill: GOLD })
    y = flow(out, content.remarks.map((r) => ({ ...r, underline: false })), y, { size: 11.5, lh: 7.5, color: INK, indent: 2 })
  }

  if (content.closing) {
    y += 16
    spaced(out, content.closing.map((r) => r.text).join(''), 105, y, { size: 12, bold: true, serif: true, color: NAVY, spacing: 1.2 })
  }

  // Seal (or the uploaded stamp) bottom-left; signature bottom-right.
  const sigY = 246
  if (h.stamp && !blank) {
    out.push({ t: 'image', src: h.stamp, x: 34, y: sigY - 20, w: 36, h: 36, valign: 'middle' })
  } else {
    out.push({ t: 'circle', cx: 52, cy: sigY - 2, r: 16, lw: 0.6, color: NAVY })
    out.push({ t: 'circle', cx: 52, cy: sigY - 2, r: 13.3, lw: 0.25, color: GOLD })
    out.push({ t: 'text', x: 52, y: sigY - 1, s: 'HOSPITAL SEAL', size: 6.5, serif: true, align: 'center', color: SOFT })
  }
  out.push({ t: 'line', x1: 128, y1: sigY, x2: 188, y2: sigY, w: 0.4, color: NAVY })
  if (!blank) {
    const name = doctor?.name ?? ''
    if (name) out.push({ t: 'text', x: 188, y: sigY + 6, s: name, size: fitSize(name, 13, 62, true, true), bold: true, serif: true, align: 'right', color: NAVY })
    if (doctor?.qualification) out.push({ t: 'text', x: 188, y: sigY + 11, s: doctor.qualification, size: fitSize(doctor.qualification, 9.5, 62, false, true), serif: true, align: 'right', color: SOFT })
    if (doctor?.regNo) out.push({ t: 'text', x: 188, y: sigY + 15.5, s: `Reg. No: ${doctor.regNo}`, size: 9.5, serif: true, align: 'right', color: SOFT })
  }
  out.push({ t: 'text', x: 188, y: blank ? sigY + 5.5 : sigY + 20.5, s: 'Signature of Doctor with Stamp', size: 8.5, italic: true, serif: true, align: 'right', color: GOLD })

  // Footer.
  out.push({ t: 'line', x1: 40, y1: 271, x2: 170, y2: 271, w: 0.25, color: GOLD })
  out.push(diamond(105, 271, 1.2, GOLD))
  const foot = [h.hospitalName, h.address].filter(Boolean).join('   |   ')
  out.push({ t: 'text', x: 105, y: 277.5, s: foot, size: fitSize(foot, 9, 165, false, true), serif: true, align: 'center', color: SOFT })
  if (h.emergencyLine) out.push({ t: 'text', x: 105, y: 282, s: h.emergencyLine, size: 8.5, bold: true, align: 'center', color: NAVY })
  return out
}
