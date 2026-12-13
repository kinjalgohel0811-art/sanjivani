import { useMemo } from 'react'
import type { OpdVisit, Patient, Settings } from '../../types'
import { isFirstVisit, lookup } from '../../lib/domain'
import { useStore } from '../../store/store'
import PrintSvg from './PrintSvg'
import { caseSheetPrims } from './caseSheetLayout'

interface Props {
  hospital: Settings
  patient?: Patient
  visit: OpdVisit
}

/**
 * The printed case-sheet underlay, laid out like the hospital's "OPD New Case" paper.
 * The PDF is drawn from the same layout (caseSheetLayout.ts), so handwriting written
 * over this paper lands in the same place when downloaded.
 */
export default function CaseSheetPaper({ hospital, patient, visit }: Props) {
  const { db } = useStore()
  const prims = useMemo(() => {
    const l = lookup(db)
    const doctor = db.users.find((u) => u.id === visit.doctorId)
    return caseSheetPrims({
      hospital, patient, visit, doctor,
      doctorName: doctor?.name ?? l.userName(visit.doctorId),
      refDoctor: l.doctorName(patient?.referringDoctorId),
      isNew: isFirstVisit(db, visit),
    })
  }, [db, hospital, patient, visit])
  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      <PrintSvg prims={prims} />
    </div>
  )
}
