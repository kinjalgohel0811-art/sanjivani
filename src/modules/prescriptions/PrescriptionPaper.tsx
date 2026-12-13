import { useMemo } from 'react'
import type { Prescription } from '../../types'
import { useStore } from '../../store/store'
import PrintSvg from './PrintSvg'
import { prescriptionPrims } from './caseSheetLayout'

type Props = Pick<Prescription, 'source' | 'sourceId' | 'patientId' | 'doctorId' | 'date'>

/**
 * The printed prescription paper: the hospital's OPD sheet with the Rx area. The handwriting
 * canvas is layered on top by PrescriptionCanvas, and the PDF is drawn from the same layout,
 * so what you write lands exactly where it prints.
 */
export default function PrescriptionPaper({ source, sourceId, patientId, doctorId, date }: Props) {
  const { db } = useStore()
  const prims = useMemo(
    () => prescriptionPrims(db, { source, sourceId, patientId, doctorId, date }),
    [db, source, sourceId, patientId, doctorId, date],
  )
  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      <PrintSvg prims={prims} />
    </div>
  )
}
