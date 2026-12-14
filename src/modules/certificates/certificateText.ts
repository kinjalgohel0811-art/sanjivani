import type { Certificate, Gender } from '../../types'
import { fmtDate } from '../../lib/utils'

/** A styled fragment of the certificate body. Runs are laid out inline, in order. */
export type CertRun = { text: string; bold?: boolean; underline?: boolean }

export interface CertificateContent {
  title: string
  salutation: CertRun[] | null
  body: CertRun[]
  closing: CertRun[] | null
  /** Optional free-text note printed under the body. */
  remarks: CertRun[] | null
}

export const BLANK = '________________'

/** Printed titles. The paper fitness form is headed simply "Certificate". */
const PRINT_TITLE: Record<Certificate['type'], string> = {
  treatment: 'TREATMENT CERTIFICATE',
  fitness: 'CERTIFICATE',
}

const b = (text: string): CertRun => ({ text, bold: true, underline: true })
const t = (text: string): CertRun => ({ text })

/**
 * The single source of truth for the certificate wording. The HTML paper and the PDF
 * both render these runs, so the printed and on-screen documents never drift apart.
 */
export function certificateContent(
  cert: Certificate,
  { blank, patientName }: { blank: boolean; patientName: string; gender?: Gender },
): CertificateContent {
  const fill = (v: string) => (blank || !v.trim() ? BLANK : v.trim())
  const dateFill = (v: string) => (blank || !v ? BLANK : fmtDate(v))
  const title = PRINT_TITLE[cert.type]
  const remarks = !blank && cert.remarks?.trim() ? [{ text: 'Remarks: ', bold: true }, t(cert.remarks.trim())] : null

  if (cert.type === 'fitness') {
    return {
      title,
      salutation: null,
      closing: null,
      remarks,
      body: [
        t('This is to certify that '),
        ...(blank || !patientName.trim() ? [t('Mr./Mrs./Miss '), b(BLANK)] : [b(patientName.trim())]),
        t(' is/was suffering from '),
        b(fill(cert.diagnosis)),
        t('. He/She is/was under my treatment from Dt. '),
        b(dateFill(cert.treatmentFrom)),
        t(' to Dt. '),
        b(dateFill(cert.treatmentTo)),
        t('. He/She is/was advised rest for '),
        b(fill(cert.restFor)),
        t('. He/She was admitted on '),
        b(dateFill(cert.admittedOn)),
        t(' and discharged on '),
        b(dateFill(cert.dischargedOn)),
        t('. He/She is/was fit to resume his/her duties from '),
        b(dateFill(cert.fitFrom)),
        t('.'),
      ],
    }
  }

  return {
    title,
    salutation: [{ text: 'TO WHOM SO EVER IT MAY CONCERN,', bold: true }],
    closing: [{ text: 'THANKS', bold: true }],
    remarks,
    body: [
      b(fill(patientName)),
      t(' IS / WAS SUFFERING FROM '),
      b(fill(cert.diagnosis)),
      t('. HE / SHE IS / WAS UNDER MY TREATMENT SINCE LAST '),
      b(fill(cert.sinceDays)),
      t(' DAYS. HE / SHE IS / WAS ADVISED TO TAKE MEDICINE AND FOLLOW UP ON OPD BASIS REGULARLY. HE / SHE WAS ADMITTED ON '),
      b(dateFill(cert.admittedOn)),
      t(' AND DISCHARGED ON '),
      b(dateFill(cert.dischargedOn)),
      t('.'),
    ],
  }
}
