import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Download, FileDown, Printer, Save } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, Field, FormError, Info, Segmented } from '../../components/ui'
import { useStore, useUser } from '../../store/store'
import { lookup } from '../../lib/domain'
import { today } from '../../lib/utils'
import { certificatePdf } from '../../lib/pdf'
import { CERTIFICATE_LABEL, type Certificate, type CertificateType, type PrescriptionStroke } from '../../types'
import CertificatePaper from './CertificatePaper'
import PrintSheet from '../prescriptions/PrintSheet'

const EMPTY_STROKES: PrescriptionStroke[] = []

/** Opens the certificate form. A saved certificate is loaded by id; /new starts a fresh one. */
export default function CertificateEditor() {
  return <EditorRoute />
}

function EditorRoute() {
  const { id } = useParams()
  const { db } = useStore()
  const existing = db.certificates.find((c) => c.id === id)
  return <Editor key={existing?.id ?? 'new'} existing={existing} />
}

function Editor({ existing }: { existing?: Certificate }) {
  const { db, act, toast } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const l = lookup(db)

  const [type, setType] = useState<CertificateType>(existing?.type ?? 'treatment')
  const [patientId, setPatientId] = useState(existing?.patientId ?? params.get('patient') ?? '')
  const [date, setDate] = useState(existing?.date ?? today())
  const [f, setF] = useState({
    diagnosis: existing?.diagnosis ?? '',
    sinceDays: existing?.sinceDays ?? '',
    treatmentFrom: existing?.treatmentFrom ?? '',
    treatmentTo: existing?.treatmentTo ?? '',
    restFor: existing?.restFor ?? '',
    fitFrom: existing?.fitFrom ?? '',
    admittedOn: existing?.admittedOn ?? '',
    dischargedOn: existing?.dischargedOn ?? '',
    remarks: existing?.remarks ?? '',
  })
  const [doctorId] = useState(existing?.doctorId ?? user.id)
  const [error, setError] = useState('')

  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }))
  const doctor = db.users.find((u) => u.id === doctorId)
  const patient = l.patient(patientId)

  const build = (): Certificate => ({
    id: existing?.id ?? 'DRAFT',
    serialNo: existing?.serialNo ?? '',
    createdAt: existing?.createdAt ?? '',
    type, patientId, doctorId, date,
    ...f,
  })

  const needPatient = () => {
    if (patientId) return true
    setError('Select a patient first.')
    return false
  }

  const print = () => {
    if (!needPatient()) return
    setError('')
    window.print()
  }

  const download = () => certificatePdf(db, build())
  const downloadBlank = () => certificatePdf(db, build(), true)

  const save = async () => {
    if (!patientId) return setError('Select a patient first.')
    if (!f.diagnosis.trim()) return setError('Enter a diagnosis.')
    setError('')
    const saved = await act((api) => api.saveCertificate({ type, patientId, date, doctorId, ...f, id: existing?.id }))
    if (!saved) return
    toast(`Certificate ${saved} saved`)
    if (!existing) navigate('/certificates/' + saved, { replace: true })
  }

  const paper = <CertificatePaper hospital={db.settings} cert={build()} patient={patient} doctor={doctor} />

  return (
    <>
      <PageHead
        title={existing ? 'Certificate' : 'New certificate'}
        description={patient ? `${patient.name} · ${patient.id}` : 'Treatment and fitness certificates'}
      >
        <Button icon={ArrowLeft} onClick={() => navigate('/certificates')}>Back</Button>
        <Button icon={Printer} onClick={print}>Print</Button>
        <Button icon={Download} onClick={download}>Download PDF</Button>
        <Button icon={FileDown} onClick={downloadBlank}>Blank form</Button>
        <Button variant="primary" icon={Save} onClick={save}>Save</Button>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card title="Certificate">
            <div className="grid gap-3">
              <Field label="Patient" required>
                <select className="input" value={patientId} onChange={(e) => { setPatientId(e.target.value); setError('') }}>
                  <option value="">Select patient…</option>
                  {db.patients.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
                </select>
              </Field>
              <div>
                <span className="mb-1.5 block text-xs font-medium text-navy">Type</span>
                <Segmented
                  options={[['treatment', CERTIFICATE_LABEL.treatment], ['fitness', CERTIFICATE_LABEL.fitness]]}
                  value={type}
                  onChange={setType}
                />
              </div>
              <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              <Field label="Diagnosis" required>
                <textarea rows={2} className="input" value={f.diagnosis} placeholder="e.g. Acute viral pharyngitis" onChange={(e) => set({ diagnosis: e.target.value })} />
              </Field>

              {type === 'treatment' ? (
                <>
                  <Field label="Under treatment since (days)">
                    <input type="number" min={0} className="input" value={f.sinceDays} onChange={(e) => set({ sinceDays: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Admitted on"><input type="date" className="input" value={f.admittedOn} onChange={(e) => set({ admittedOn: e.target.value })} /></Field>
                    <Field label="Discharged on"><input type="date" className="input" value={f.dischargedOn} onChange={(e) => set({ dischargedOn: e.target.value })} /></Field>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Treatment from"><input type="date" className="input" value={f.treatmentFrom} onChange={(e) => set({ treatmentFrom: e.target.value })} /></Field>
                    <Field label="Treatment to"><input type="date" className="input" value={f.treatmentTo} onChange={(e) => set({ treatmentTo: e.target.value })} /></Field>
                  </div>
                  <Field label="Rest advised"><input className="input" value={f.restFor} placeholder="e.g. 5 days" onChange={(e) => set({ restFor: e.target.value })} /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Admitted on"><input type="date" className="input" value={f.admittedOn} onChange={(e) => set({ admittedOn: e.target.value })} /></Field>
                    <Field label="Discharged on"><input type="date" className="input" value={f.dischargedOn} onChange={(e) => set({ dischargedOn: e.target.value })} /></Field>
                  </div>
                  <Field label="Fit to resume duties from"><input type="date" className="input" value={f.fitFrom} onChange={(e) => set({ fitFrom: e.target.value })} /></Field>
                </>
              )}

              <Field label="Remarks" hint="Optional; printed under the certificate text">
                <textarea rows={2} className="input" value={f.remarks} placeholder="e.g. Rest from 31/07 to 03/08" onChange={(e) => set({ remarks: e.target.value })} />
              </Field>

              <FormError>{error}</FormError>
            </div>
          </Card>

          <Card title="Signatory">
            <Info cols={2} items={[
              ['Doctor', doctor?.name ?? '—'],
              ['Qualification', doctor?.qualification || '—'],
              ['Reg. No', doctor?.regNo || '—'],
              ['Hospital', db.settings.hospitalName],
            ]} />
            {(!doctor?.qualification || !doctor?.regNo) && (
              <p className="mt-3 rounded-md bg-warning/15 px-3 py-2 text-xs text-[#a86a0c]">
                This doctor's qualification and registration number are missing. Add them in Staff so they print on the certificate.
              </p>
            )}
          </Card>
        </div>

        <Card title="Preview">
          <div className="mx-auto w-full max-w-[600px] overflow-hidden rounded-lg border border-line bg-white shadow-card">
            <div className="relative aspect-[210/297] w-full">{paper}</div>
          </div>
        </Card>
      </div>

      <PrintSheet paper={paper} strokes={EMPTY_STROKES} />
    </>
  )
}