import { useMemo } from 'react'
import type { Certificate, Patient, Settings, User } from '../../types'
import PrintSvg from '../prescriptions/PrintSvg'
import { certificatePrims } from './certificateLayout'

interface Props {
  hospital: Settings
  cert: Certificate
  patient?: Patient
  doctor?: User
}

/**
 * The certificate sheet. Drawn from the same layout as the PDF (certificateLayout.ts),
 * so the preview, the printout and the download always look the same.
 */
export default function CertificatePaper({ hospital, cert, patient, doctor }: Props) {
  const prims = useMemo(() => certificatePrims({ hospital, cert, patient, doctor }), [hospital, cert, patient, doctor])
  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      <PrintSvg prims={prims} />
    </div>
  )
}
