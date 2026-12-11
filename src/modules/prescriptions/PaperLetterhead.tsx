import type { Settings } from '../../types'

/** The letterhead block shared by every printed paper, so prescriptions and case sheets match. */
export function PaperLetterhead({ hospital: h }: { hospital: Settings }) {
  return (
    <div className="flex items-start gap-[2.4cqw]">
      <span className="grid size-[7cqw] shrink-0 place-items-center overflow-hidden rounded-[1cqw] bg-primary text-[3cqw] font-bold text-white">
        {h.hospitalName.charAt(0)}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-[2.7cqw] font-bold tracking-tight">{h.hospitalName}</p>
        {h.tagline && <p className="text-[1.3cqw] text-muted">{h.tagline}</p>}
        {h.address && <p className="mt-[0.4cqw] text-[1.2cqw] text-subtle">{h.address}</p>}
        <p className="text-[1.2cqw] text-subtle">
          {[h.phone, h.email].filter(Boolean).join('  ·  ')}
          {h.regNo ? `  ·  Reg ${h.regNo}` : ''}
        </p>
      </div>
    </div>
  )
}