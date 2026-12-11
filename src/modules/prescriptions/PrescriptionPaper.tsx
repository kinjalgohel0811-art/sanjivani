import type { Patient, Settings } from '../../types'
import { fmtDate } from '../../lib/utils'
import { PaperLetterhead } from './PaperLetterhead'

interface Props {
  hospital: Settings
  patient?: Patient
  source: string
  reference: string
  date: string
  doctorName: string
}

/**
 * The printed prescription paper. The handwriting canvas is layered on top of this by
 * PrescriptionCanvas, so what you write lands exactly where it prints.
 * Sizes use container-query units so the sheet scales cleanly with its width.
 */
export default function PrescriptionPaper({ hospital: h, patient, source, reference, date, doctorName }: Props) {
  return (
    <div className="relative h-full w-full overflow-hidden bg-white text-navy [container-type:inline-size]">
      <div className="flex h-full flex-col px-[6cqw] py-[5cqw]">
        {/* Letterhead */}
        <PaperLetterhead hospital={h} />

        <div className="my-[2.4cqw] border-t-2 border-primary/70" />

        {/* Patient banner */}
        <div className="grid grid-cols-2 gap-x-[4cqw] gap-y-[0.8cqw] rounded-[1cqw] bg-page px-[2.6cqw] py-[1.6cqw] text-[1.5cqw]">
          <p><span className="text-muted">Name: </span><span className="font-semibold">{patient?.name ?? '—'}</span></p>
          <p><span className="text-muted">Age / Sex: </span>{patient ? `${patient.age} / ${patient.gender}` : '—'}</p>
          <p><span className="text-muted">{source} No: </span>{reference}</p>
          <p><span className="text-muted">Date: </span>{fmtDate(date)}</p>
          <p><span className="text-muted">Consultant: </span>{doctorName}</p>
          <p><span className="text-muted">Mobile: </span>{patient?.mobile ?? '—'}</p>
        </div>

        {/* Rx */}
        <div className="mt-[2.4cqw] flex items-baseline gap-[1.2cqw]">
          <span className="font-serif text-[6cqw] italic leading-none text-primary">℞</span>
          <span className="text-[1.3cqw] font-medium uppercase tracking-[0.25em] text-muted">Prescription</span>
        </div>

        {/* Writing area with faint ruled lines */}
        <div
          className="mt-[1.6cqw] flex-1"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, transparent 0, transparent calc(3.2cqw - 1px), #eef2f8 calc(3.2cqw - 1px), #eef2f8 3.2cqw)',
          }}
        />

        {/* Footer */}
        <div className="mt-[2cqw] flex items-end justify-between gap-[4cqw] border-t border-line pt-[1.6cqw]">
          <p className="max-w-[60%] text-[1.15cqw] text-muted">{h.prescriptionFooter}</p>
          <div className="text-right">
            <p className="mb-[3.4cqw] text-[1.3cqw] font-semibold">{doctorName}</p>
            <p className="text-[1.1cqw] text-muted">Signature</p>
          </div>
        </div>
      </div>
    </div>
  )
}