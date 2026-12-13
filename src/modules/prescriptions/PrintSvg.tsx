import { NAVY, PAGE_MM, PT, SANS, SERIF, type Prim, type RGB } from '../../lib/printLayout'

const rgb = (c: RGB | undefined, fallback: RGB = NAVY) => `rgb(${(c ?? fallback).join(',')})`
const ANCHOR = { left: 'start', center: 'middle', right: 'end' } as const

/** Draws a printLayout page as SVG, filling its container (an A4-shaped box). */
export default function PrintSvg({ prims }: { prims: Prim[] }) {
  return (
    <svg viewBox={`0 0 ${PAGE_MM.w} ${PAGE_MM.h}`} className="absolute inset-0 h-full w-full bg-white" aria-hidden="true">
      {prims.map((p, i) => {
        if (p.t === 'text') {
          return (
            <text
              key={i} x={p.x} y={p.y} fontSize={p.size * PT} fontWeight={p.bold ? 700 : 400} fontStyle={p.italic ? 'italic' : undefined}
              fontFamily={p.serif ? SERIF : SANS} textAnchor={p.spacing ? 'start' : ANCHOR[p.align ?? 'left']} fill={rgb(p.color)}
              letterSpacing={p.spacing || undefined} style={{ whiteSpace: 'pre' }}
            >
              {p.s}
            </text>
          )
        }
        if (p.t === 'line') {
          return (
            <line
              key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={rgb(p.color)} strokeWidth={p.w ?? 0.25}
              strokeDasharray={p.dash ? '0.6 0.8' : undefined}
            />
          )
        }
        if (p.t === 'rect') {
          return (
            <rect
              key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} ry={p.r}
              fill={p.fill ? rgb(p.fill) : 'none'} stroke={p.lw === 0 ? 'none' : rgb(p.color)} strokeWidth={p.lw || 0.3}
            />
          )
        }
        if (p.t === 'circle') {
          return (
            <circle
              key={i} cx={p.cx} cy={p.cy} r={p.r}
              fill={p.fill ? rgb(p.fill) : 'none'} stroke={p.lw === 0 ? 'none' : rgb(p.color)} strokeWidth={p.lw || 0.3}
            />
          )
        }
        if (p.t === 'poly') return <polygon key={i} points={p.pts.map((pt) => pt.join(',')).join(' ')} fill={rgb(p.fill)} />
        return (
          <image
            key={i} href={p.src} x={p.x} y={p.y} width={p.w} height={p.h} opacity={p.opacity}
            preserveAspectRatio={p.valign === 'middle' ? 'xMidYMid meet' : 'xMidYMin meet'}
          />
        )
      })}
    </svg>
  )
}
