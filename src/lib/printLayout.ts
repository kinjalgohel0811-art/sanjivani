import { jsPDF } from 'jspdf'

/**
 * A printed page described once, in millimetres on an A4 sheet (210 × 297), and drawn
 * twice: as SVG for the on-screen paper (under the handwriting canvas) and with jsPDF for
 * the downloaded PDF. Because both read the same numbers, handwriting written over the
 * screen paper lands in exactly the same place on the PDF.
 */
export type RGB = [number, number, number]
export type Align = 'left' | 'center' | 'right'

export interface TextStyle {
  size: number
  bold?: boolean
  italic?: boolean
  serif?: boolean
  align?: Align
  color?: RGB
  /** Extra space after each character, in mm (left-aligned text only). */
  spacing?: number
}

export type Prim =
  | ({ t: 'text'; x: number; y: number; s: string } & TextStyle)
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w?: number; color?: RGB; dash?: boolean }
  | { t: 'rect'; x: number; y: number; w: number; h: number; r?: number; lw?: number; color?: RGB; fill?: RGB }
  | { t: 'circle'; cx: number; cy: number; r: number; lw?: number; color?: RGB; fill?: RGB }
  /** A filled triangle or quadrilateral (e.g. an ornament diamond). */
  | { t: 'poly'; pts: [number, number][]; fill: RGB }
  | { t: 'image'; src: string; x: number; y: number; w: number; h: number; valign?: 'top' | 'middle'; opacity?: number }

export const PAGE_MM = { w: 210, h: 297 }
export const INK: RGB = [17, 24, 39]
export const NAVY: RGB = [23, 43, 77]
export const SUBTLE: RGB = [70, 85, 110]
export const MUTED: RGB = [120, 132, 150]
export const FAINT: RGB = [205, 212, 224]

/** 1 pt in mm. Text sizes are given in points like jsPDF; positions in mm. */
const PT = 0.3528

const SANS = "Helvetica, Arial, 'Nirmala UI', 'Noto Sans Gujarati', 'Shruti', sans-serif"
const SERIF = "Times, 'Times New Roman', 'Nirmala UI', 'Noto Serif Gujarati', 'Shruti', serif"

const cssFont = (o: { size: number; bold?: boolean; italic?: boolean; serif?: boolean }, pxPerMm: number) =>
  `${o.italic ? 'italic ' : ''}${o.bold ? 700 : 400} ${o.size * PT * pxPerMm}px ${o.serif ? SERIF : SANS}`

const pdfStyle = (o: { bold?: boolean; italic?: boolean }) =>
  o.bold && o.italic ? 'bolditalic' : o.bold ? 'bold' : o.italic ? 'italic' : 'normal'

let measureCtx: CanvasRenderingContext2D | null = null
let metricsDoc: jsPDF | null = null

/** Glyphs the built-in PDF fonts lack, swapped for close equivalents. */
export const pdfSafe = (s: string) =>
  s.replace(/[·•]/g, '|').replace(/[—–]/g, '-').replace(/₂/g, '2').replace(/₹/g, 'Rs. ').replace(/[’‘]/g, "'").replace(/[“”]/g, '"')

/** True when the text needs a font jsPDF does not have (Gujarati, Hindi, …). */
const needsRaster = (s: string) => /[^\u0000-ÿ]/.test(pdfSafe(s))

/**
 * Width of Latin text exactly as jsPDF draws it (no kerning: getTextWidth() subtracts
 * kerning pairs that text() never applies). Screen SVG uses Times/Helvetica-metric fonts,
 * so the same numbers place words on screen too.
 */
function latinWidth(s: string, o: { size: number; bold?: boolean; italic?: boolean; serif?: boolean }): number {
  metricsDoc ??= new jsPDF({ unit: 'mm' })
  const doc = metricsDoc
  doc.setFont(o.serif ? 'times' : 'helvetica', pdfStyle(o)).setFontSize(o.size)
  const widths = (doc.getFont() as unknown as { metadata?: { Unicode?: { widths?: Record<number, number> & { fof?: number } } } })
    .metadata?.Unicode?.widths
  const safe = pdfSafe(s)
  if (!widths?.fof) return doc.getTextWidth(safe)
  let units = 0
  for (const ch of safe) units += (widths[ch.charCodeAt(0)] ?? widths[110] ?? 500) / widths.fof
  return (units * o.size) / doc.internal.scaleFactor
}

/** Text width in mm: jsPDF metrics for Latin text, the browser's fonts for anything else. */
export function measure(s: string, o: { size: number; bold?: boolean; italic?: boolean; serif?: boolean }): number {
  if (!needsRaster(s)) return latinWidth(s, o)
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return s.length * o.size * PT * 0.5
  measureCtx.font = cssFont(o, 10)
  return measureCtx.measureText(s).width / 10
}

/** Text width in mm (kept for callers that only vary weight and family). */
export function textWidth(s: string, size: number, bold?: boolean, serif?: boolean): number {
  return measure(s, { size, bold, serif })
}

/** The largest size ≤ `size` (down to 60%) at which `s` fits in `maxW` mm. */
export function fitSize(s: string, size: number, maxW: number, bold?: boolean, serif?: boolean): number {
  const w = measure(s, { size, bold, serif })
  return w <= maxW ? size : Math.max(size * 0.6, (size * maxW) / w)
}

/** Draws one line of text into the PDF; non-Latin text is rendered by the browser and placed as an image. */
export function pdfText(doc: jsPDF, s: string, x: number, y: number, o: TextStyle) {
  if (!s) return
  const color = o.color ?? NAVY
  if (!needsRaster(s)) {
    doc.setFont(o.serif ? 'times' : 'helvetica', pdfStyle(o)).setFontSize(o.size).setTextColor(...color)
    doc.text(pdfSafe(s), x, y, o.spacing ? { charSpace: o.spacing } : { align: o.align ?? 'left' })
    return
  }
  const pxPerMm = 12
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.font = cssFont(o, pxPerMm)
  const m = ctx.measureText(s)
  // Gujarati/Devanagari vowel signs rise above the font's nominal ascent, so size the
  // image from the actual glyph box plus headroom, or their tops are clipped (ી reads as ા).
  const em = o.size * PT * pxPerMm
  const ascent = Math.ceil(Math.max(m.fontBoundingBoxAscent || 0, m.actualBoundingBoxAscent || 0, em) + em * 0.25)
  const descent = Math.ceil(Math.max(m.fontBoundingBoxDescent || 0, m.actualBoundingBoxDescent || 0, em * 0.35) + em * 0.15)
  c.width = Math.max(1, Math.ceil(m.width) + 2)
  c.height = ascent + descent
  ctx.font = cssFont(o, pxPerMm)
  ctx.fillStyle = `rgb(${color.join(',')})`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(s, 1, ascent)
  const w = c.width / pxPerMm
  const left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
  try {
    doc.addImage(c.toDataURL('image/png'), 'PNG', left, y - ascent / pxPerMm, w, c.height / pxPerMm)
  } catch {
    // canvas unavailable: leave the text out rather than print boxes
  }
}

/** Fits an image inside a box (contain), centred horizontally. */
function containBox(nw: number, nh: number, p: Extract<Prim, { t: 'image' }>) {
  const scale = Math.min(p.w / nw, p.h / nh)
  const w = nw * scale
  const h = nh * scale
  return { x: p.x + (p.w - w) / 2, y: p.valign === 'middle' ? p.y + (p.h - h) / 2 : p.y, w, h }
}

/** Runs `draw` with a fill/stroke opacity, where this jsPDF build supports it. */
function withOpacity(doc: jsPDF, opacity: number | undefined, draw: () => void) {
  const GState = (doc as unknown as { GState?: new (p: { opacity?: number; 'stroke-opacity'?: number }) => unknown }).GState
  const fade = opacity !== undefined && opacity < 1 && GState && typeof doc.setGState === 'function' ? GState : null
  if (fade) doc.setGState(new fade({ opacity, 'stroke-opacity': opacity }))
  try {
    draw()
  } finally {
    if (fade) doc.setGState(new fade({ opacity: 1, 'stroke-opacity': 1 }))
  }
}

/** Draws the primitives on the current PDF page. */
export function drawPdf(doc: jsPDF, prims: Prim[]) {
  for (const p of prims) {
    if (p.t === 'text') {
      pdfText(doc, p.s, p.x, p.y, p)
    } else if (p.t === 'line') {
      doc.setDrawColor(...(p.color ?? NAVY)).setLineWidth(p.w ?? 0.25)
      if (p.dash) doc.setLineDashPattern([0.6, 0.8], 0)
      doc.line(p.x1, p.y1, p.x2, p.y2)
      if (p.dash) doc.setLineDashPattern([], 0)
    } else if (p.t === 'rect') {
      const style = p.fill ? (p.lw === 0 ? 'F' : 'FD') : 'S'
      if (p.fill) doc.setFillColor(...p.fill)
      doc.setDrawColor(...(p.color ?? NAVY)).setLineWidth(p.lw || 0.3)
      if (p.r) doc.roundedRect(p.x, p.y, p.w, p.h, p.r, p.r, style)
      else doc.rect(p.x, p.y, p.w, p.h, style)
    } else if (p.t === 'circle') {
      const style = p.fill ? (p.lw === 0 ? 'F' : 'FD') : 'S'
      if (p.fill) doc.setFillColor(...p.fill)
      doc.setDrawColor(...(p.color ?? NAVY)).setLineWidth(p.lw || 0.3)
      doc.circle(p.cx, p.cy, p.r, style)
    } else if (p.t === 'poly') {
      doc.setFillColor(...p.fill)
      const [a, b, c, d] = p.pts
      doc.triangle(a[0], a[1], b[0], b[1], c[0], c[1], 'F')
      if (d) doc.triangle(a[0], a[1], c[0], c[1], d[0], d[1], 'F')
    } else {
      try {
        const props = doc.getImageProperties(p.src)
        const b = containBox(props.width, props.height, p)
        withOpacity(doc, p.opacity, () => doc.addImage(p.src, b.x, b.y, b.w, b.h))
      } catch {
        // unsupported image: skip it
      }
    }
  }
}

/** Ruled writing lines from y0 to y1 (inclusive of y0), `gap` mm apart. */
export function ruled(x1: number, x2: number, y0: number, y1: number, gap = 7): Prim[] {
  const out: Prim[] = []
  for (let y = y0; y <= y1 + 0.01; y += gap) out.push({ t: 'line', x1, y1: y, x2, y2: y, w: 0.2, color: FAINT })
  return out
}

/** A small filled diamond centred on (cx, cy). */
export const diamond = (cx: number, cy: number, r: number, fill: RGB): Prim => ({
  t: 'poly', pts: [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], fill,
})

export { SANS, SERIF, PT }
