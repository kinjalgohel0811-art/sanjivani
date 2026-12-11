import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Redo2, Trash2, Undo2 } from 'lucide-react'
import { Button, Confirm, Segmented } from '../../components/ui'
import type { PrescriptionPoint, PrescriptionStroke } from '../../types'

/** A4 at 150 dpi. Strokes are stored normalised (0..1) so they print identically anywhere. */
export const PAGE_W = 1240
export const PAGE_H = 1754
const PEN_COLOR = '#1f2937'
const ERASER_PX = 18

type PtrLike = { clientX: number; clientY: number; pointerType: string; pressure: number }
type Tool = 'pen' | 'eraser'

/** Pen pressure (0..1) varies the line weight; touch and mouse stay constant. */
const widthAt = (s: PrescriptionStroke, p: PrescriptionPoint) => s.width * (0.55 + (p.p ?? 0.5))
const baseWidth = (e: PtrLike) => (e.pointerType === 'pen' ? 3.4 : 3)

function drawOne(ctx: CanvasRenderingContext2D, s: PrescriptionStroke) {
  const pts = s.points
  if (!pts.length) return
  ctx.strokeStyle = s.color
  ctx.fillStyle = s.color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (pts.length === 1) {
    const p = pts[0]
    ctx.beginPath()
    ctx.arc(p.x * PAGE_W, p.y * PAGE_H, Math.max(0.8, widthAt(s, p) / 2), 0, Math.PI * 2)
    ctx.fill()
    return
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    ctx.beginPath()
    ctx.lineWidth = (widthAt(s, a) + widthAt(s, b)) / 2
    ctx.moveTo(a.x * PAGE_W, a.y * PAGE_H)
    ctx.lineTo(b.x * PAGE_W, b.y * PAGE_H)
    ctx.stroke()
  }
}

/** Renders the strokes to an offscreen canvas and returns a transparent PNG data URL. */
export function flattenStrokes(strokes: PrescriptionStroke[], w = PAGE_W, h = PAGE_H): string {
  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const ctx = off.getContext('2d')
  if (!ctx) return ''
  for (const s of strokes) drawOne(ctx, s)
  return off.toDataURL('image/png')
}

interface Props {
  paper: ReactNode
  initialStrokes?: PrescriptionStroke[]
  onChange: (strokes: PrescriptionStroke[]) => void
  /** Used in the clear-confirm copy, e.g. 'prescription' or 'case sheet'. */
  documentLabel?: string
}

export default function PrescriptionCanvas({ paper, initialStrokes = [], onChange, documentLabel = 'prescription' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [strokes, setStrokes] = useState<PrescriptionStroke[]>(initialStrokes)
  const [tool, setTool] = useState<Tool>('pen')
  const [clearing, setClearing] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  const strokesRef = useRef(strokes)
  const past = useRef<PrescriptionStroke[][]>([])
  const future = useRef<PrescriptionStroke[][]>([])
  const active = useRef<PrescriptionStroke | null>(null)
  const isDown = useRef(false)
  const penSeen = useRef(false)
  const eraseTouched = useRef(false)

  const context = () => canvasRef.current?.getContext('2d') ?? null

  const redraw = (list: PrescriptionStroke[]) => {
    const ctx = context()
    if (!ctx) return
    ctx.clearRect(0, 0, PAGE_W, PAGE_H)
    for (const s of list) drawOne(ctx, s)
  }

  useEffect(() => {
    redraw(strokesRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const syncHistory = () => {
    setCanUndo(past.current.length > 0)
    setCanRedo(future.current.length > 0)
  }

  /** Replace the current strokes everywhere (state, canvas, parent) without touching history. */
  const show = (list: PrescriptionStroke[]) => {
    strokesRef.current = list
    setStrokes(list)
    redraw(list)
    onChange(list)
  }

  const snapshot = () => {
    past.current.push(strokesRef.current)
    future.current = []
    syncHistory()
  }

  const point = (e: PtrLike): PrescriptionPoint => {
    const r = canvasRef.current!.getBoundingClientRect()
    return {
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
      p: e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5,
    }
  }

  const eraseAt = (p: PrescriptionPoint) => {
    const x = p.x * PAGE_W
    const y = p.y * PAGE_H
    const list = strokesRef.current
    const next = list.filter((s) => !s.points.some((pt) => Math.hypot(pt.x * PAGE_W - x, pt.y * PAGE_H - y) <= ERASER_PX))
    if (next.length === list.length) return
    if (!eraseTouched.current) {
      past.current.push(list)
      future.current = []
      syncHistory()
      eraseTouched.current = true
    }
    show(next)
  }

  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    // Palm rejection: once a pen has been used, ignore fingers. Touch-only devices still work.
    if (e.pointerType === 'pen') penSeen.current = true
    if (e.pointerType === 'touch' && (penSeen.current || isDown.current)) return
    if (isDown.current) return
    e.preventDefault()
    canvasRef.current!.setPointerCapture(e.pointerId)
    isDown.current = true

    if (tool === 'eraser') {
      eraseTouched.current = false
      eraseAt(point(e.nativeEvent))
      return
    }

    snapshot()
    const stroke: PrescriptionStroke = { color: PEN_COLOR, width: baseWidth(e.nativeEvent), points: [point(e.nativeEvent)] }
    active.current = stroke
    const ctx = context()
    if (ctx) {
      const p = stroke.points[0]
      ctx.fillStyle = stroke.color
      ctx.beginPath()
      ctx.arc(p.x * PAGE_W, p.y * PAGE_H, Math.max(0.8, widthAt(stroke, p) / 2), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDown.current) return
    e.preventDefault()
    if (tool === 'eraser') {
      const native = e.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }
      const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native]
      for (const ev of events) eraseAt(point(ev))
      return
    }
    const stroke = active.current
    if (!stroke) return
    const ctx = context()
    if (!ctx) return
    const native = e.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native]
    for (const ev of events) {
      const p = point(ev)
      const prev = stroke.points[stroke.points.length - 1]
      stroke.points.push(p)
      ctx.strokeStyle = stroke.color
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = (widthAt(stroke, prev) + widthAt(stroke, p)) / 2
      ctx.beginPath()
      ctx.moveTo(prev.x * PAGE_W, prev.y * PAGE_H)
      ctx.lineTo(p.x * PAGE_W, p.y * PAGE_H)
      ctx.stroke()
    }
  }

  const up = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDown.current) return
    isDown.current = false
    try {
      canvasRef.current!.releasePointerCapture(e.pointerId)
    } catch {
      // pointer already released
    }
    const stroke = active.current
    active.current = null
    if (stroke) show([...strokesRef.current, stroke])
  }

  const undo = () => {
    if (!past.current.length) return
    const prev = past.current.pop()!
    future.current.push(strokesRef.current)
    syncHistory()
    show(prev)
  }

  const redoLast = () => {
    if (!future.current.length) return
    const next = future.current.pop()!
    past.current.push(strokesRef.current)
    syncHistory()
    show(next)
  }

  const clear = () => {
    if (!strokesRef.current.length) return setClearing(false)
    past.current.push(strokesRef.current)
    future.current = []
    syncHistory()
    show([])
    setClearing(false)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented options={[['pen', 'Pen'], ['eraser', 'Eraser']]} value={tool} onChange={setTool} />
        <Button size="sm" icon={Undo2} onClick={undo} disabled={!canUndo}>Undo</Button>
        <Button size="sm" icon={Redo2} onClick={redoLast} disabled={!canRedo}>Redo</Button>
        <Button size="sm" icon={Trash2} onClick={() => setClearing(true)} disabled={!strokes.length}>Clear</Button>
        <span className="ml-auto text-xs text-muted">{strokes.length} stroke(s)</span>
      </div>
      <div className="relative mx-auto w-full max-w-[820px] overflow-hidden rounded-lg border border-line bg-white shadow-card">
        <div className="relative aspect-[210/297] w-full">
          {paper}
          <canvas
            ref={canvasRef}
            width={PAGE_W}
            height={PAGE_H}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className={`absolute inset-0 h-full w-full ${tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'}`}
            style={{ touchAction: 'none' }}
          />
        </div>
      </div>
      <p className="text-center text-[11px] text-muted">
        {tool === 'eraser' ? 'Eraser: drag over ink to remove whole strokes.' : 'Pen: write with a stylus, finger or mouse. Fingers are ignored once a pen is used.'}
      </p>
      {clearing && (
        <Confirm
          danger
          title="Clear the page?"
          message={`All handwriting on this ${documentLabel} will be erased.`}
          confirmLabel="Clear page"
          onConfirm={clear}
          onClose={() => setClearing(false)}
        />
      )}
    </div>
  )
}