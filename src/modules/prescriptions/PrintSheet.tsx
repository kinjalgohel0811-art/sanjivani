import { useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PrescriptionStroke } from '../../types'
import { flattenStrokes } from './PrescriptionCanvas'

interface Props {
  paper: ReactNode
  strokes: PrescriptionStroke[]
  /** Force a page break after this sheet when printing (used by multi-page documents). */
  breakAfter?: boolean
}

/**
 * Hidden until printing: the on-screen paper plus the flattened handwriting laid over the
 * full A4 page. Portaled to <body> because the print CSS hides #root.
 */
export default function PrintSheet({ paper, strokes, breakAfter }: Props) {
  const image = useMemo(() => flattenStrokes(strokes), [strokes])
  return createPortal(
    <div className="print-overlay" style={breakAfter ? { breakAfter: 'page', pageBreakAfter: 'always' } : undefined}>
      <div className="print-paper relative overflow-hidden bg-white">
        {paper}
        <img src={image} alt="" className="absolute inset-0 h-full w-full" />
      </div>
    </div>,
    document.body,
  )
}