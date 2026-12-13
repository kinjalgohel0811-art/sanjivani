import { useMemo } from 'react'
import type { Admission, Patient, Settings, User } from '../../types'
import PrintSvg from './PrintSvg'
import { dischargePrims } from './dischargeLayout'

interface Props {
  hospital: Settings
  patient?: Patient
  admission: Admission
  doctor?: User
  doctorName: string
  page: 1 | 2
}

/**
 * The printed discharge-summary underlay (two pages), laid out like the hospital's paper
 * form. The same layout (dischargeLayout.ts) draws the PDF, so handwriting written over
 * this paper lands in the same place when downloaded. PrescriptionCanvas layers the ink on top.
 */
export default function DischargeSummaryPaper({ hospital, patient, admission, doctor, doctorName, page }: Props) {
  const prims = useMemo(
    () => dischargePrims({ hospital, patient, admission, doctor, doctorName }, page),
    [hospital, patient, admission, doctor, doctorName, page],
  )
  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      <PrintSvg prims={prims} />
    </div>
  )
}
