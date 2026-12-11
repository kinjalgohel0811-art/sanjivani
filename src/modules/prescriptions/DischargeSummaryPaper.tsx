import type { ReactNode } from 'react'
import type { Admission, Patient, Settings } from '../../types'
import { salutation } from '../../lib/domain'
import { fmtDateTime } from '../../lib/utils'
import { PaperLetterhead } from './PaperLetterhead'

interface Props {
  hospital: Settings
  patient?: Patient
  admission: Admission
  doctorName: string
  doctorQualification?: string
  page: 1 | 2
}

/** Faint ruled lines sized in container units so they scale with the sheet. */
const ruled = (step = 3) => ({
  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent calc(${step}cqw - 1px), #eef2f8 calc(${step}cqw - 1px), #eef2f8 ${step}cqw)`,
})

function Section({ title, grow, children }: { title: string; grow: number; children?: ReactNode }) {
  return (
    <section className="flex min-h-0 flex-col" style={{ flexGrow: grow, flexBasis: 0 }}>
      <p className="text-[1.35cqw] font-semibold uppercase tracking-[0.18em] text-primary">{title}</p>
      {children}
      <div className="mt-[0.7cqw] min-h-0 flex-1" style={ruled()} />
    </section>
  )
}

/** Printed label only: the vitals values are handwritten on the ruled space beside them. */
const VitalsLabels = () => (
  <p className="mt-[0.5cqw] flex flex-wrap gap-x-[2.4cqw] gap-y-[0.4cqw] text-[1.2cqw] text-subtle">
    <span>BP: ____</span>
    <span>Pulse: ____ /min</span>
    <span>SpO₂: ____ %</span>
  </p>
)

function Footer({ left, signature }: { left: string; signature?: boolean }) {
  return (
    <div className="mt-[1.4cqw] flex items-end justify-between gap-[4cqw] border-t border-line pt-[1.2cqw]">
      <p className="text-[1.1cqw] text-muted">{left}</p>
      {signature && <p className="text-[1.1cqw] text-muted">Doctor&apos;s signature: ____________________</p>}
    </div>
  )
}

/**
 * The printed discharge-summary underlay (two pages). Everything clinical is
 * handwritten, so only labels, ruled lines and the auto-fetched admission block
 * are printed. PrescriptionCanvas layers the handwriting on top.
 */
export default function DischargeSummaryPaper({ hospital, patient, admission, doctorName, doctorQualification, page }: Props) {
  const name = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : '—'
  const admitted = fmtDateTime(admission.admittedAt)
  const discharged = admission.dischargedAt ? fmtDateTime(admission.dischargedAt) : '—'
  const mediclaim = admission.mediclaim ? 'YES' : 'NO'

  return (
    <div className="relative h-full w-full overflow-hidden bg-white text-navy [container-type:inline-size]">
      <div className="flex h-full flex-col px-[6cqw] py-[4.5cqw]">
        <PaperLetterhead hospital={hospital} />

        <div className="my-[1.4cqw] border-t-2 border-primary/70" />

        {/* Centered title with the consultant right-aligned */}
        <div className="relative flex items-center justify-center">
          <p className="text-[2.2cqw] font-bold tracking-[0.28em] text-navy">DISCHARGE SUMMARY</p>
          <div className="absolute right-0 text-right leading-tight">
            <p className="text-[1.3cqw] font-semibold">{doctorName}</p>
            {doctorQualification && <p className="text-[1.1cqw] text-muted">{doctorQualification}</p>}
          </div>
        </div>

        {page === 1 ? (
          <>
            {/* Auto-fetched admission details — printed from records, never handwritten */}
            <div className="mt-[1.6cqw] grid grid-cols-4 gap-x-[2.4cqw] gap-y-[0.7cqw] rounded-[1cqw] bg-page px-[2.6cqw] py-[1.4cqw] text-[1.3cqw]">
              <p><span className="text-muted">Indoor No: </span><span className="font-semibold">{admission.id}</span></p>
              <p><span className="text-muted">Outdoor No: </span>{patient?.id ?? '—'}</p>
              <p><span className="text-muted">Admission: </span>{admitted}</p>
              <p><span className="text-muted">Discharge: </span>{discharged}</p>
              <p className="col-span-2 truncate"><span className="text-muted">Name: </span><span className="font-semibold">{name}</span></p>
              <p><span className="text-muted">Age / Sex: </span>{patient ? `${patient.age} / ${patient.gender}` : '—'}</p>
              <p><span className="text-muted">Mediclaim: </span><span className="font-semibold">{mediclaim}</span></p>
              <p className="col-span-4 truncate"><span className="text-muted">Address: </span>{patient?.address ?? '—'}</p>
              <p className="col-span-4 truncate"><span className="text-muted">Consultant: </span>{doctorName}</p>
            </div>

            <div className="mt-[1.8cqw] flex min-h-0 flex-1 flex-col gap-[1.6cqw]">
              <Section title="Provisional Diagnosis" grow={1.3} />
              <Section title="On Admission" grow={1.5}><VitalsLabels /></Section>
              <Section title="Investigation" grow={1.7} />
            </div>

            <Footer left="Page 1 of 2" />
          </>
        ) : (
          <>
            {/* Compact identity strip repeating the key admission details */}
            <div className="mt-[1.6cqw] grid grid-cols-4 gap-x-[2.4cqw] gap-y-[0.7cqw] rounded-[1cqw] bg-page px-[2.6cqw] py-[1.4cqw] text-[1.3cqw]">
              <p className="col-span-2 truncate"><span className="text-muted">Name: </span><span className="font-semibold">{name}</span></p>
              <p><span className="text-muted">Indoor No: </span><span className="font-semibold">{admission.id}</span></p>
              <p><span className="text-muted">Mediclaim: </span><span className="font-semibold">{mediclaim}</span></p>
              <p><span className="text-muted">Admission: </span>{admitted}</p>
              <p><span className="text-muted">Discharge: </span>{discharged}</p>
            </div>

            <div className="mt-[1.8cqw] flex min-h-0 flex-1 flex-col gap-[1.6cqw]">
              <Section title="Final Diagnosis" grow={1.1} />
              <Section title="On Discharge" grow={1.3}><VitalsLabels /></Section>
              <Section title="Treatment Given in Hospital" grow={1.5} />
              <Section title="Treatment on Discharge" grow={1.3} />
              <Section title="Advice" grow={1.1} />
            </div>

            <Footer left="Page 2 of 2" signature />
          </>
        )}
      </div>
    </div>
  )
}
