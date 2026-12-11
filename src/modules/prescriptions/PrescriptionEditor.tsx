import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Download, FileDown, FileSignature, Printer, Save } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Badge, Button, Card, DataTable, Empty, Field, Info } from '../../components/ui'
import { useStore } from '../../store/store'
import { docKind, lookup } from '../../lib/domain'
import { fmtDate } from '../../lib/utils'
import { prescriptionPdf } from '../../lib/pdf'
import type { BillSource, Patient, Prescription, PrescriptionStroke } from '../../types'
import PrescriptionPaper from './PrescriptionPaper'
import PrescriptionCanvas, { flattenStrokes } from './PrescriptionCanvas'
import PrintSheet from './PrintSheet'

interface Props {
  embedded?: boolean
  patientId?: string
  source?: BillSource
  sourceId?: string
  onClose?: () => void
}

/** Handwritten prescription. Embedded in the patient profile it lists saved sheets; on its own route it opens the canvas. */
export default function PrescriptionEditor(props: Props) {
  if (props.embedded) return <EmbeddedList patientId={props.patientId ?? ''} />
  return <EditorRoute source={props.source ?? 'OPD'} />
}

function EmbeddedList({ patientId }: { patientId: string }) {
  const { db } = useStore()
  const l = lookup(db)
  const rows = db.prescriptions.filter((p) => p.patientId === patientId && docKind(p) === 'prescription').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return (
    <div>
      <div className="mb-3 flex items-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-xs text-primary">
        <FileSignature size={15} />
        Open an OPD visit or admission to write a handwritten prescription, then save and download the PDF.
      </div>
      {rows.length === 0 ? (
        <Empty>No prescriptions saved yet.</Empty>
      ) : (
        <DataTable
          rows={rows}
          rowKey={(p) => p.id}
          empty="No prescriptions saved yet."
          columns={[
            { header: 'Rx No.', cell: (p) => <span className="font-medium">{p.id}</span> },
            { header: 'Source', cell: (p) => <Badge tone={p.source === 'OPD' ? 'blue' : 'neutral'}>{p.source}</Badge> },
            { header: 'Date', cell: (p) => fmtDate(p.date) },
            { header: 'Doctor', cell: (p) => l.userName(p.doctorId) },
            { header: 'Notes', cell: (p) => <span className="text-muted">{p.notes || '—'}</span> },
            { header: '', className: 'text-right', cell: (p) => <Link className="text-sm font-medium text-primary" to={p.source === 'OPD' ? `/opd/${p.sourceId}/prescription` : `/ipd/${p.sourceId}/prescription`}>Open</Link> },
          ]}
        />
      )}
    </div>
  )
}

function EditorRoute({ source }: { source: BillSource }) {
  const { id } = useParams()
  const { db } = useStore()
  const l = lookup(db)
  const sourceId = id ?? ''
  const visit = source === 'OPD' ? db.opdVisits.find((v) => v.id === sourceId) : undefined
  const admission = source === 'IPD' ? db.admissions.find((a) => a.id === sourceId) : undefined

  if (!visit && !admission) {
    return <Card>{source} record not found. <Link className="text-primary" to={source === 'OPD' ? '/opd' : '/ipd'}>Go back</Link></Card>
  }
  const patientId = visit?.patientId ?? admission!.patientId
  const doctorId = visit?.doctorId ?? admission!.doctorId
  const date = visit?.date ?? admission!.admittedAt.slice(0, 10)
  const patient = l.patient(patientId)
  const existing = db.prescriptions.filter((p) => p.source === source && p.sourceId === sourceId && docKind(p) === 'prescription').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]

  return <Editor key={sourceId} source={source} sourceId={sourceId} patient={patient} patientId={patientId} doctorId={doctorId} date={date} existing={existing} />
}

function Editor({ source, sourceId, patient, patientId, doctorId, date, existing }: {
  source: BillSource
  sourceId: string
  patient?: Patient
  patientId: string
  doctorId: string
  date: string
  existing?: Prescription
}) {
  const { db, act, toast } = useStore()
  const navigate = useNavigate()
  const l = lookup(db)
  const [strokes, setStrokes] = useState<PrescriptionStroke[]>(existing?.strokes ?? [])
  const [notes, setNotes] = useState(existing?.notes ?? '')

  const build = (): Prescription => ({
    id: existing?.id ?? 'DRAFT',
    source, sourceId, patientId, doctorId, date,
    kind: 'prescription',
    strokes, image: flattenStrokes(strokes), notes,
    createdAt: existing?.createdAt ?? '', updatedAt: existing?.updatedAt ?? '',
  })

  const save = async () => {
    const image = flattenStrokes(strokes)
    const id = await act((api) => api.savePrescription({ source, sourceId, patientId, doctorId, date, kind: 'prescription', strokes, image, notes }, existing?.id))
    if (id) toast(`Prescription ${id} saved`)
  }

  const download = () => {
    prescriptionPdf(db, build())
  }

  // Empty form: auto-filled details print, handwriting is omitted.
  const downloadBlank = () => prescriptionPdf(db, { ...build(), strokes: [], image: '' })

  const paper = <PrescriptionPaper hospital={db.settings} patient={patient} source={source} reference={sourceId} date={date} doctorName={l.userName(doctorId)} />

  return (
    <>
      <PageHead title="Prescription" description={`${patient?.name ?? ''} · ${source} ${sourceId}`}>
        <Button icon={ArrowLeft} onClick={() => navigate(source === 'OPD' ? `/opd/${sourceId}` : `/ipd/${sourceId}`)}>Back</Button>
        <Button icon={Printer} onClick={() => window.print()}>Print</Button>
        <Button icon={Download} onClick={download}>Download PDF</Button>
        <Button icon={FileDown} onClick={downloadBlank}>Blank form</Button>
        <Button variant="primary" icon={Save} onClick={save}>Save</Button>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <PrescriptionCanvas
            key={sourceId}
            paper={paper}
            initialStrokes={existing?.strokes ?? []}
            onChange={setStrokes}
          />
        </Card>

        <div className="space-y-4">
          <Card title="Patient">
            <Info cols={2} items={[
              ['Name', patient?.name ?? '—'],
              ['ID', patientId],
              ['Age / Sex', patient ? `${patient.age} / ${patient.gender}` : '—'],
              ['Date', fmtDate(date)],
            ]} />
          </Card>
          <Card title="Notes">
            <Field label="Typed notes (optional)" hint="Anything easier to type than to write"><textarea rows={4} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </Card>
          <Card title="Writing tips">
            <p className="text-xs text-muted">Write on the sheet with a finger, a touchscreen pen or a mouse. Use Undo, Redo or Clear to correct. Save keeps it with the record; Download PDF prints the sheet with your handwriting.</p>
          </Card>
        </div>
      </div>

      <PrintSheet paper={paper} strokes={strokes} />
    </>
  )
}