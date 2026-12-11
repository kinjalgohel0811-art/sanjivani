import type { ReactNode } from 'react'
import type { Admission, OpdVisit, Patient, Settings } from '../../types'
import { lookup } from '../../lib/domain'
import { fmtDate } from '../../lib/utils'
import { useStore } from '../../store/store'
import { PaperLetterhead } from './PaperLetterhead'

interface Props {
  hospital: Settings
  patient?: Patient
  /** An OPD visit or an IPD admission — both carry id, diagnosis and notes. */
  visit: OpdVisit | Admission
  doctor: string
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

/**
 * The printed case-sheet underlay. The handwriting canvas is layered on top by
 * PrescriptionCanvas, so what you write lands exactly where it prints. Sizes use
 * container-query units so the sheet scales cleanly with its width.
 */
export default function CaseSheetPaper({ hospital, patient, visit, doctor }: Props) {
  const { db } = useStore()
  const l = lookup(db)
  const opd = 'vitals' in visit ? visit : undefined
  const admission = opd ? undefined : (visit as Admission)
  const vit = opd?.vitals
  const date = opd?.date ?? admission!.admittedAt.slice(0, 10)

  return (
    <div className="relative h-full w-full overflow-hidden bg-white text-navy [container-type:inline-size]">
      <div className="flex h-full flex-col px-[6cqw] py-[5cqw]">
        <PaperLetterhead hospital={hospital} />

        <div className="my-[1.6cqw] border-t-2 border-primary/70" />

        {/* Patient / visit banner */}
        <div className="grid grid-cols-4 gap-x-[2.4cqw] gap-y-[0.7cqw] rounded-[1cqw] bg-page px-[2.6cqw] py-[1.4cqw] text-[1.3cqw]">
          <p><span className="text-muted">{opd ? 'OPD No' : 'Admission No'}: </span><span className="font-semibold">{visit.id}</span></p>
          <p><span className="text-muted">Token: </span>{opd?.token ?? '—'}</p>
          <p className="col-span-2 truncate"><span className="text-muted">Name: </span><span className="font-semibold">{patient?.name ?? '—'}</span></p>
          <p><span className="text-muted">Age / Sex: </span>{patient ? `${patient.age} / ${patient.gender}` : '—'}</p>
          <p><span className="text-muted">Mobile: </span>{patient?.mobile ?? '—'}</p>
          <p><span className="text-muted">Date: </span>{fmtDate(date)}</p>
          <p className="truncate"><span className="text-muted">Ref. Dr: </span>{l.doctorName(patient?.referringDoctorId)}</p>
          <p className="col-span-4 truncate"><span className="text-muted">Consultant: </span>{doctor}</p>
        </div>

        {/* Labelled writing sections */}
        <div className="mt-[1.8cqw] flex min-h-0 flex-1 flex-col gap-[1.6cqw]">
          <Section title="Presenting complaints" grow={1.1} />

          <Section title="Vitals & Examination" grow={1.5}>
            <p className="mt-[0.5cqw] flex flex-wrap gap-x-[2.4cqw] gap-y-[0.4cqw] text-[1.2cqw] text-subtle">
              <span>Ht: {vit?.height ?? '____'} cm</span>
              <span>Wt: {vit?.weight ?? '____'} kg</span>
              <span>Temp: {vit?.temperature ?? '____'} °F</span>
              <span>Pulse: {vit?.pulse ?? '____'} bpm</span>
              <span>SpO₂: {vit?.spo2 ?? '____'} %</span>
              <span>BP: {vit?.bp || '____'}</span>
            </p>
            <p className="mt-[0.5cqw] flex flex-wrap gap-x-[2.4cqw] text-[1.2cqw] text-subtle">
              <span>CVS: ________</span>
              <span>CNS: ________</span>
              <span>PA: ________</span>
              <span>GPE: ________</span>
            </p>
          </Section>

          <Section title="Diagnosis" grow={1} />
          <Section title="Treatment / Advice" grow={1.6} />
        </div>

        {/* Footer */}
        <div className="mt-[1.8cqw] flex items-end justify-between gap-[4cqw] border-t border-line pt-[1.2cqw]">
          <p className="max-w-[60%] text-[1.15cqw] text-muted">Follow-up: ____________________</p>
          <div className="text-right">
            <p className="mb-[3cqw] text-[1.3cqw] font-semibold">{doctor}</p>
            <p className="text-[1.1cqw] text-muted">Signature</p>
          </div>
        </div>
      </div>
    </div>
  )
}