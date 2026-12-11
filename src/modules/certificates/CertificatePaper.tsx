import type { Certificate, Patient, Settings, User } from '../../types'
import { salutation } from '../../lib/domain'
import { fmtDate } from '../../lib/utils'
import { certificateContent, type CertRun } from './certificateText'

interface Props {
  hospital: Settings
  cert: Certificate
  patient?: Patient
  doctor?: User
}

/** Times for the certificate text, matching the serif used throughout the PDF. */
const serif = { fontFamily: "Times, 'Times New Roman', serif" }

function Runs({ runs }: { runs: CertRun[] }) {
  return (
    <>
      {runs.map((r, i) => (
        <span key={i} className={[r.bold ? 'font-bold' : '', r.underline ? 'underline decoration-1 underline-offset-[0.25cqw]' : ''].join(' ').trim()}>
          {r.text}
        </span>
      ))}
    </>
  )
}

/**
 * The certificate sheet. It mirrors the PDF layout — a centred header with the logo,
 * triple rule, serial/date, serif title with an ornament, the certificate text, a circular
 * seal, the signature block and a centred footer. Container-query units keep it scalable
 * inside the A4 preview or print.
 */
export default function CertificatePaper({ hospital, cert, patient, doctor }: Props) {
  const patientName = patient ? `${salutation(patient.gender)} ${patient.name}`.trim() : ''
  const content = certificateContent(cert, { blank: false, patientName })

  return (
    <div className="relative h-full w-full overflow-hidden bg-white text-navy [container-type:inline-size]">
      {/* Decorative triple rule around the whole sheet. */}
      <div className="pointer-events-none absolute inset-[4.29cqw] border-[0.17cqw] border-navy" />
      <div className="pointer-events-none absolute inset-[5.48cqw] border-[0.06cqw] border-navy" />
      <div className="pointer-events-none absolute inset-[6.43cqw] border-[0.025cqw] border-navy" />

      <div className="flex h-full flex-col px-[6.7cqw] pt-[5.7cqw] pb-[7.6cqw]">
        {/* Centred certificate header inside the frame, logo first. */}
        <div className="mx-auto mt-[3.8cqw] w-[81cqw] max-w-full text-center">
          <p className="text-[2.7cqw] font-bold leading-tight text-navy">{hospital.hospitalName}</p>
          {hospital.tagline && <p className="mt-[0.5cqw] text-[1.6cqw] text-subtle">{hospital.tagline}</p>}
          {hospital.address && <p className="mt-[0.4cqw] text-[1.5cqw] text-muted">{hospital.address}</p>}
          <p className="mt-[0.4cqw] text-[1.45cqw] text-muted">
            {[hospital.phone, hospital.email].filter(Boolean).join('  ·  ')}
            {hospital.regNo ? `  ·  Reg ${hospital.regNo}` : ''}
          </p>
          <div className="mt-[1.9cqw] h-px w-full bg-navy" />
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-[4.8cqw]" style={serif}>
          <div className="mt-[3.3cqw] flex items-baseline justify-between text-[1.6cqw] text-subtle">
            <span>Sr. No: {cert.serialNo || cert.id}</span>
            <span>Date: {fmtDate(cert.date)}</span>
          </div>

          <p className="mt-[4.5cqw] text-center text-[3.7cqw] font-bold uppercase leading-none tracking-[0.14em] text-navy">{content.title}</p>

          {/* Ornament: centred rule with a small diamond. */}
          <div className="mx-auto mt-[1.9cqw] flex w-[25.7cqw] items-center justify-center">
            <span className="h-px flex-1 bg-navy" />
            <span className="mx-[0.9cqw] size-[0.95cqw] shrink-0 rotate-45 bg-navy" />
            <span className="h-px flex-1 bg-navy" />
          </div>

          {content.salutation && (
            <p className="mt-[3cqw] text-center text-[2.03cqw] font-bold">
              <Runs runs={content.salutation} />
            </p>
          )}

          <p className="mt-[2.6cqw] max-w-[75.2cqw] text-justify text-[2.03cqw] leading-[1.7]">
            <Runs runs={content.body} />
          </p>

          {content.closing && (
            <p className="mt-[3cqw] text-center text-[2.03cqw] font-bold">
              <Runs runs={content.closing} />
            </p>
          )}

          <div className="mt-auto">
            <div className="flex items-end justify-between gap-[3cqw]">
              {/* Circular hospital seal — left mostly empty for a physical stamp. */}
              <div className="ml-[8.1cqw] grid size-[16.2cqw] place-items-center rounded-full border-[0.08cqw] border-navy/80">
                <div className="grid size-[13.3cqw] place-items-center rounded-full border-[0.08cqw] border-navy/80">
                  <span className="text-[1.05cqw] tracking-[0.06em] text-muted">HOSPITAL SEAL</span>
                </div>
              </div>

              {/* Signature block, bottom-right. */}
              <div className="relative w-[28.6cqw] text-right">
                <div className="border-t border-navy pt-[1.3cqw]">
                  <p className="text-[2.03cqw] font-bold">{doctor?.name ?? '—'}</p>
                  {doctor?.qualification && <p className="text-[1.6cqw] text-subtle">{doctor.qualification}</p>}
                  <p className="text-[1.6cqw] text-subtle">Reg. No: {doctor?.regNo || '—'}</p>
                </div>
              </div>
            </div>

            {/* Centred hospital name + address footer. */}
            <div className="mt-[2.6cqw] text-center">
              <p className="text-[1.85cqw] font-bold">{hospital.hospitalName}</p>
              {hospital.address && <p className="mt-[0.3cqw] text-[1.34cqw] text-muted">{hospital.address}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}