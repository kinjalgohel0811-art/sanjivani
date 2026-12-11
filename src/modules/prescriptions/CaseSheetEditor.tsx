import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FileDown, Printer, Save } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, Info } from '../../components/ui'
import { useStore } from '../../store/store'
import { docKind, lookup } from '../../lib/domain'
import { fmtDate } from '../../lib/utils'
import { caseSheetPdf } from '../../lib/pdf'
import type { OpdVisit, Patient, Prescription, PrescriptionStroke } from '../../types'
import CaseSheetPaper from './CaseSheetPaper'
import PrescriptionCanvas, { flattenStrokes } from './PrescriptionCanvas'
import PrintSheet from './PrintSheet'

/** Handwritten case sheet for an OPD visit. Doctor-only, so the route is behind the clinical guard. */
export default function CaseSheetEditor() {
  return <EditorRoute />
}

function EditorRoute() {
  const { id } = useParams()
  const { db } = useStore()
  const l = lookup(db)
  const sourceId = id ?? ''
  const visit = db.opdVisits.find((v) => v.id === sourceId)

  if (!visit) {
    return <Card>OPD visit not found. <Link className="text-primary" to="/opd">Go back</Link></Card>
  }
  const patient = l.patient(visit.patientId)
  const existing = db.prescriptions
    .filter((p) => p.source === 'OPD' && p.sourceId === sourceId && docKind(p) === 'case_sheet')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]

  return <Editor key={visit.id} visit={visit} patient={patient} existing={existing} />
}

function Editor({ visit, patient, existing }: { visit: OpdVisit; patient?: Patient; existing?: Prescription }) {
  const { db, act, toast } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const [strokes, setStrokes] = useState<PrescriptionStroke[]>(existing?.strokes ?? [])
  const doctor = l.userName(visit.doctorId)

  const build = (): Prescription => ({
    id: existing?.id ?? 'DRAFT',
    source: 'OPD', sourceId: visit.id, patientId: visit.patientId, doctorId: visit.doctorId, date: visit.date,
    kind: 'case_sheet',
    strokes, image: flattenStrokes(strokes), notes: '',
    createdAt: existing?.createdAt ?? '', updatedAt: existing?.updatedAt ?? '',
  })

  const save = async () => {
    const image = flattenStrokes(strokes)
    const saved = await act((api) => api.savePrescription({
      source: 'OPD', sourceId: visit.id, patientId: visit.patientId, doctorId: visit.doctorId, date: visit.date,
      kind: 'case_sheet', strokes, image, notes: '',
    }, existing?.id))
    if (saved) toast(`Case sheet ${saved} saved`)
  }

  const download = () => {
    caseSheetPdf(db, build())
  }

  // Empty form: auto-filled details print, handwriting is omitted.
  const downloadBlank = () => caseSheetPdf(db, { ...build(), strokes: [], image: '' })

  const paper = <CaseSheetPaper hospital={db.settings} patient={patient} visit={visit} doctor={doctor} />

  return (
    <>
      <PageHead title="Case Sheet" description={`${patient?.name ?? ''} · OPD ${visit.id}`}>
        <Button icon={ArrowLeft} onClick={() => navigate(`/opd/${visit.id}`)}>Back to visit</Button>
        <Button icon={Printer} onClick={() => window.print()}>Print</Button>
        <Button icon={Download} onClick={download}>Download PDF</Button>
        <Button icon={FileDown} onClick={downloadBlank}>Blank form</Button>
        <Button variant="primary" icon={Save} onClick={save}>Save</Button>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <PrescriptionCanvas
            key={visit.id}
            paper={paper}
            initialStrokes={existing?.strokes ?? []}
            onChange={setStrokes}
            documentLabel="case sheet"
          />
        </Card>

        <div className="space-y-4">
          <Card title="Patient">
            <Info cols={2} items={[
              ['Name', patient?.name ?? '—'],
              ['ID', visit.patientId],
              ['Age / Sex', patient ? `${patient.age} / ${patient.gender}` : '—'],
              ['Date', fmtDate(visit.date)],
            ]} />
          </Card>
          <Card title="Writing tips">
            <p className="text-xs text-muted">Write the presenting complaints, examination, diagnosis and advice straight onto the sheet. Save keeps it with the visit; Print and Download PDF reproduce the sheet with your handwriting.</p>
          </Card>
        </div>
      </div>

      <PrintSheet paper={paper} strokes={strokes} />
    </>
  )
}
