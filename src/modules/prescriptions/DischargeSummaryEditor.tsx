import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FileDown, Printer, Save } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, Info } from '../../components/ui'
import { useStore } from '../../store/store'
import { docKind, lookup } from '../../lib/domain'
import { fmtDateTime } from '../../lib/utils'
import { dischargeSummaryPdf } from '../../lib/pdf'
import type { Admission, Patient, Prescription, PrescriptionStroke } from '../../types'
import DischargeSummaryPaper from './DischargeSummaryPaper'
import PrescriptionCanvas, { flattenStrokes } from './PrescriptionCanvas'
import PrintSheet from './PrintSheet'

/** Two-page handwritten discharge summary for an IPD admission. Doctor-only, so the route is behind the clinical guard. */
export default function DischargeSummaryEditor() {
  return <EditorRoute />
}

function EditorRoute() {
  const { id } = useParams()
  const { db } = useStore()
  const l = lookup(db)
  const sourceId = id ?? ''
  const admission = db.admissions.find((a) => a.id === sourceId)

  if (!admission) {
    return <Card>Admission not found. <Link className="text-primary" to="/ipd">Go back</Link></Card>
  }
  const patient = l.patient(admission.patientId)
  const existing = db.prescriptions
    .filter((p) => p.source === 'IPD' && p.sourceId === sourceId && docKind(p) === 'discharge_summary')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]

  return <Editor key={admission.id} admission={admission} patient={patient} existing={existing} />
}

function Editor({ admission, patient, existing }: { admission: Admission; patient?: Patient; existing?: Prescription }) {
  const { db, act, toast } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const doctor = db.users.find((u) => u.id === admission.doctorId)
  const doctorName = doctor?.name ?? l.userName(admission.doctorId)

  // PrescriptionCanvas is uncontrolled after mount, so each page keeps its own list.
  const initial1 = (existing?.strokes ?? []).filter((s) => (s.page ?? 0) === 0)
  const initial2 = (existing?.strokes ?? []).filter((s) => (s.page ?? 0) === 1)
  const [page1, setPage1] = useState<PrescriptionStroke[]>(initial1)
  const [page2, setPage2] = useState<PrescriptionStroke[]>(initial2)

  const date = admission.dischargedAt || admission.admittedAt

  const allStrokes = (): PrescriptionStroke[] => [
    ...page1.map((s) => ({ ...s, page: 0 })),
    ...page2.map((s) => ({ ...s, page: 1 })),
  ]

  const build = (): Prescription => ({
    id: existing?.id ?? 'DRAFT',
    source: 'IPD', sourceId: admission.id, patientId: admission.patientId, doctorId: admission.doctorId, date,
    kind: 'discharge_summary',
    strokes: allStrokes(), image: flattenStrokes(page1), notes: '',
    createdAt: existing?.createdAt ?? '', updatedAt: existing?.updatedAt ?? '',
  })

  const save = async () => {
    const strokes = allStrokes()
    const image = flattenStrokes(page1)
    const saved = await act((api) => api.savePrescription({
      source: 'IPD', sourceId: admission.id, patientId: admission.patientId, doctorId: admission.doctorId, date,
      kind: 'discharge_summary', strokes, image, notes: '',
    }, existing?.id))
    if (saved) toast(`Discharge summary ${saved} saved`)
  }

  const download = () => {
    dischargeSummaryPdf(db, build())
  }

  // Empty form: auto-filled details print, handwriting is omitted.
  const downloadBlank = () => dischargeSummaryPdf(db, { ...build(), strokes: [], image: '' })

  const paper1 = <DischargeSummaryPaper hospital={db.settings} patient={patient} admission={admission} doctorName={doctorName} doctorQualification={doctor?.qualification} page={1} />
  const paper2 = <DischargeSummaryPaper hospital={db.settings} patient={patient} admission={admission} doctorName={doctorName} doctorQualification={doctor?.qualification} page={2} />

  return (
    <>
      <PageHead title="Discharge Summary" description={`${patient?.name ?? ''} · ${admission.id}`}>
        <Button icon={ArrowLeft} onClick={() => navigate(`/ipd/${admission.id}`)}>Back to admission</Button>
        <Button icon={Printer} onClick={() => window.print()}>Print</Button>
        <Button icon={Download} onClick={download}>Download PDF</Button>
        <Button icon={FileDown} onClick={downloadBlank}>Blank form</Button>
        <Button variant="primary" icon={Save} onClick={save}>Save</Button>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card title="Page 1">
            <PrescriptionCanvas
              key={`${admission.id}-p1`}
              paper={paper1}
              initialStrokes={initial1}
              onChange={setPage1}
              documentLabel="discharge summary page 1"
            />
          </Card>
          <Card title="Page 2">
            <PrescriptionCanvas
              key={`${admission.id}-p2`}
              paper={paper2}
              initialStrokes={initial2}
              onChange={setPage2}
              documentLabel="discharge summary page 2"
            />
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Patient">
            <Info cols={2} items={[
              ['Name', patient?.name ?? '—'],
              ['Indoor No', admission.id],
              ['Age / Sex', patient ? `${patient.age} / ${patient.gender}` : '—'],
              ['Admitted', fmtDateTime(admission.admittedAt)],
              ['Discharged', admission.dischargedAt ? fmtDateTime(admission.dischargedAt) : 'Staying'],
              ['Mediclaim', admission.mediclaim ? 'YES' : 'NO'],
            ]} />
          </Card>
          <Card title="Writing tips">
            <p className="text-xs text-muted">The patient and admission details print automatically. Write the clinical sections by hand on each page with a stylus. Save keeps both pages; Print and Download PDF reproduce the two A4 pages with your handwriting.</p>
          </Card>
        </div>
      </div>

      <PrintSheet paper={paper1} strokes={page1} breakAfter />
      <PrintSheet paper={paper2} strokes={page2} />
    </>
  )
}
