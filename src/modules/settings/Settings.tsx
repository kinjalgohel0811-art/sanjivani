import { useState, type ChangeEvent } from 'react'
import { CircleCheck, RotateCcw, Save, Trash2, Upload } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Button, Card, Confirm, DataTable, Field, FormError, Logo, Tabs } from '../../components/ui'
import { useStore, isRemote } from '../../store/store'
import { ADMIN_ONLY, ALL_MODULES, DEFAULT_PERMISSIONS, MODULE_LABEL } from '../../data/permissions'
import { lookup } from '../../lib/domain'
import { fmtDateTime } from '../../lib/utils'
import { ROLE_LABEL, type ModuleKey, type Role, type Settings as S } from '../../types'

type Tab = 'hospital' | 'documents' | 'fees' | 'permissions' | 'password' | 'audit'

const TABS: [Tab, string][] = [
  ['hospital', 'Hospital'], ['documents', 'Documents'], ['fees', 'Fees'], ['permissions', 'User Permissions'],
  ['password', 'Password'], ['audit', 'Audit Log'],
]

/** Local draft of some settings keys with an explicit Save button. */
function useDraft<K extends keyof S>(keys: K[]) {
  const { db, act, toast } = useStore()
  const [draft, setDraft] = useState(() => Object.fromEntries(keys.map((k) => [k, db.settings[k]])) as Pick<S, K>)
  return {
    draft,
    set: (patch: Partial<Pick<S, K>>) => setDraft((d) => ({ ...d, ...patch })),
    save: async (note: string) => {
      if (await act((api) => api.saveSettings(draft, note))) toast('Settings saved')
    },
    /** Persist a single field at once (e.g. removing an image), without waiting for Save. */
    saveNow: async (patch: Partial<Pick<S, K>>, note: string) => {
      setDraft((d) => ({ ...d, ...patch }))
      if (await act((api) => api.saveSettings(patch, note))) toast(note)
    },
  }
}

const SaveRow = ({ onSave }: { onSave: () => void }) => (
  <div className="flex justify-end sm:col-span-2"><Button variant="primary" icon={Save} onClick={onSave}>Save changes</Button></div>
)

function Hospital() {
  const { draft, set, save, saveNow } = useDraft(['hospitalName', 'tagline', 'logo', 'stamp', 'letterhead', 'address', 'phone', 'mobile', 'email', 'regNo', 'headerDoctor'])
  const [error, setError] = useState('')
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) return setError('Choose a PNG or JPG image.')
    if (file.size > 300_000) return setError('Logo must be smaller than 300 KB.')
    const reader = new FileReader()
    reader.onload = () => { set({ logo: String(reader.result) }); setError('') }
    reader.readAsDataURL(file)
  }
  const pickLetterhead = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) return setError('Choose a PNG or JPG image.')
    if (file.size > 600_000) return setError('Letterhead must be smaller than 600 KB.')
    const reader = new FileReader()
    reader.onload = () => { set({ letterhead: String(reader.result) }); setError('') }
    reader.readAsDataURL(file)
  }
  const pickStamp = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type)) return setError('Choose a PNG or JPG image.')
    if (file.size > 300_000) return setError('Stamp must be smaller than 300 KB.')
    const reader = new FileReader()
    reader.onload = () => { set({ stamp: String(reader.result) }); setError('') }
    reader.readAsDataURL(file)
  }
  return (
    <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
      <div className="flex items-center gap-3 sm:col-span-2">
        {draft.logo
          ? <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success"><CircleCheck size={18} /> Logo uploaded</span>
          : <Logo size={56} />}
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-page">
          <Upload size={15} /> Upload logo
          <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={pick} />
        </label>
        {draft.logo && <Button variant="ghost" icon={Trash2} onClick={() => saveNow({ logo: '' }, 'Logo removed')}>Remove</Button>}
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        {draft.stamp && <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success"><CircleCheck size={18} /> Stamp uploaded</span>}
        <div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-page">
            <Upload size={15} /> Upload stamp
            <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={pickStamp} />
          </label>
          <p className="mt-1 text-xs text-muted">The stamp prints on certificates.</p>
        </div>
        {draft.stamp && <Button variant="ghost" icon={Trash2} onClick={() => saveNow({ stamp: '' }, 'Stamp removed')}>Remove</Button>}
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        {draft.letterhead && <img src={draft.letterhead} alt="Letterhead" className="h-12 max-w-48 rounded border border-line object-contain" />}
        <div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-medium hover:bg-page">
            <Upload size={15} /> Upload letterhead
            <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={pickLetterhead} />
          </label>
          <p className="mt-1 text-xs text-muted">Optional. A scan of the top of your printed paper, cropped to the header. It replaces the generated header on discharge summaries, certificates, invoices and receipts.</p>
        </div>
        {draft.letterhead && <Button variant="ghost" icon={Trash2} onClick={() => saveNow({ letterhead: '' }, 'Letterhead removed')}>Remove</Button>}
      </div>
      <div className="sm:col-span-2"><FormError>{error}</FormError></div>
      <Field label="Hospital name"><input className="input" value={draft.hospitalName} onChange={(e) => set({ hospitalName: e.target.value })} /></Field>
      <Field label="Tagline"><input className="input" value={draft.tagline} onChange={(e) => set({ tagline: e.target.value })} /></Field>
      <Field label="Contact number"><input className="input" value={draft.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
      <Field label="Mobile number"><input className="input" value={draft.mobile ?? ''} onChange={(e) => set({ mobile: e.target.value })} /></Field>
      <Field label="Email"><input className="input" value={draft.email} onChange={(e) => set({ email: e.target.value })} /></Field>
      <Field label="Registration no."><input className="input" value={draft.regNo} onChange={(e) => set({ regNo: e.target.value })} /></Field>
      <Field label="Hospital address" className="sm:col-span-2"><textarea rows={2} className="input" value={draft.address} onChange={(e) => set({ address: e.target.value })} /></Field>
      <Field label="Doctor block in header" className="sm:col-span-2" hint="Printed on the right of the discharge summary header, one line per row (Gujarati is fine). Leave empty to print the consultant's name and qualification.">
        <textarea rows={3} className="input" value={draft.headerDoctor ?? ''} placeholder={'Dr. Name\nM.B., D.T.C.D., F.I.C.M.\nConsultant Physician & Intensivist'} onChange={(e) => set({ headerDoctor: e.target.value })} />
      </Field>
      <SaveRow onSave={() => (draft.hospitalName.trim() ? save('Hospital profile') : setError('Hospital name is required.'))} />
    </div>
  )
}

function DocumentsTab() {
  const { draft, set, save } = useDraft(['invoiceTerms', 'invoiceFooter', 'receiptFooter', 'prescriptionFooter', 'showSignatureLine', 'emergencyLine', 'departments', 'dischargeNotes'])
  return (
    <div className="grid max-w-2xl gap-3">
      <h3 className="font-semibold">Invoice settings</h3>
      <Field label="Terms printed on invoices"><textarea rows={2} className="input" value={draft.invoiceTerms} onChange={(e) => set({ invoiceTerms: e.target.value })} /></Field>
      <Field label="Invoice footer"><input className="input" value={draft.invoiceFooter} onChange={(e) => set({ invoiceFooter: e.target.value })} /></Field>
      <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={draft.showSignatureLine} onChange={(e) => set({ showSignatureLine: e.target.checked })} /> Show signature line on invoices</label>
      <h3 className="mt-2 font-semibold">Receipt & prescription</h3>
      <Field label="Receipt footer"><input className="input" value={draft.receiptFooter} onChange={(e) => set({ receiptFooter: e.target.value })} /></Field>
      <Field label="Prescription footer"><input className="input" value={draft.prescriptionFooter} onChange={(e) => set({ prescriptionFooter: e.target.value })} /></Field>
      <h3 className="mt-2 font-semibold">Discharge summary</h3>
      <Field label="Emergency line" hint="Printed above the footer, e.g. 24 Hours Emergency Service"><input className="input" value={draft.emergencyLine ?? ''} onChange={(e) => set({ emergencyLine: e.target.value })} /></Field>
      <Field label="Departments" hint="Comma-separated; printed as a strip at the foot of page 1"><input className="input" value={draft.departments ?? ''} placeholder="ICU, Medical Store, X-Ray, Laboratory, Poison Centre, Emergency" onChange={(e) => set({ departments: e.target.value })} /></Field>
      <Field label="Instructions on page 2" hint="One per line. {doctor} prints the consultant's name; use ____ for blanks to fill by hand.">
        <textarea rows={3} className="input" value={draft.dischargeNotes ?? ''} onChange={(e) => set({ dischargeNotes: e.target.value })} />
      </Field>
      <p className="text-xs text-muted">Certificates print the issuing doctor's name, qualification and registration number from their Staff profile. Update them in Staff.</p>
      <div className="flex justify-end"><Button variant="primary" icon={Save} onClick={() => save('Document text')}>Save changes</Button></div>
    </div>
  )
}

function FeesTab() {
  const { draft, set, save } = useDraft(['registrationFee', 'defaultConsultationFee'])
  return (
    <div className="grid max-w-xl gap-3">
      <Field label="Patient registration fee (₹)" hint="Optional; pre-filled when registering a patient"><input type="number" min={0} className="input w-40" value={draft.registrationFee} onChange={(e) => set({ registrationFee: Math.max(0, Number(e.target.value)) })} /></Field>
      <Field label="Default consultation fee (₹)" hint="Pre-filled on new OPD visits"><input type="number" min={0} className="input w-40" value={draft.defaultConsultationFee} onChange={(e) => set({ defaultConsultationFee: Math.max(0, Number(e.target.value)) })} /></Field>
      <div className="flex justify-end"><Button variant="primary" icon={Save} onClick={() => save('Fee defaults')}>Save changes</Button></div>
    </div>
  )
}

function Permissions() {
  const { draft, set, save } = useDraft(['permissions', 'receptionistCanEditBills', 'receptionistMaxDiscountPct'])
  const roles: Role[] = ['admin', 'receptionist']
  const toggle = (role: Role, m: ModuleKey) => {
    const list = draft.permissions[role]
    set({ permissions: { ...draft.permissions, [role]: list.includes(m) ? list.filter((x) => x !== m) : [...list, m] } })
  }
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full text-sm">
          <thead className="bg-page/60 text-xs text-muted">
            <tr><th className="px-3 py-2 text-left font-medium">Module</th>{roles.map((r) => <th key={r} className="px-3 py-2 font-medium">{ROLE_LABEL[r]}</th>)}</tr>
          </thead>
          <tbody>
            {ALL_MODULES.map((m) => (
              <tr key={m} className="border-t border-line">
                <td className="whitespace-nowrap px-3 py-1.5">{MODULE_LABEL[m]}</td>
                {roles.map((r) => (
                  <td key={r} className="px-3 py-1.5 text-center">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      aria-label={`${ROLE_LABEL[r]} access to ${MODULE_LABEL[m]}`}
                      checked={r === 'admin' || draft.permissions[r].includes(m)}
                      disabled={r === 'admin' || m === 'dashboard' || ADMIN_ONLY.includes(m)}
                      onChange={() => toggle(r, m)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={draft.receptionistCanEditBills} onChange={(e) => set({ receptionistCanEditBills: e.target.checked })} /> Receptionists may edit bills</label>
      <Field label="Receptionist discount limit (%)" className="max-w-52"><input type="number" min={0} max={100} className="input" value={draft.receptionistMaxDiscountPct} onChange={(e) => set({ receptionistMaxDiscountPct: Math.min(100, Math.max(0, Number(e.target.value))) })} /></Field>
      <div className="flex justify-end gap-2">
        <Button onClick={() => set({ permissions: structuredClone(DEFAULT_PERMISSIONS) })}>Restore default access</Button>
        <Button variant="primary" icon={Save} onClick={() => save('Role permissions')}>Save changes</Button>
      </div>
    </div>
  )
}

function Password() {
  const { draft, set, save } = useDraft(['passwordMinLength', 'passwordRequireNumber'])
  const { resetDemo, toast } = useStore()
  const [resetting, setResetting] = useState(false)
  return (
    <div className="grid max-w-xl gap-3">
      <Field label="Minimum password length" className="max-w-52"><input type="number" min={4} max={32} className="input" value={draft.passwordMinLength} onChange={(e) => set({ passwordMinLength: Number(e.target.value) })} /></Field>
      <label className="flex items-center gap-2"><input type="checkbox" className="accent-primary" checked={draft.passwordRequireNumber} onChange={(e) => set({ passwordRequireNumber: e.target.checked })} /> Require at least one number</label>
      <p className="text-xs text-muted">{isRemote ? 'Applies when staff change their own password.' : 'Applies to new and reset passwords.'} Change your own password from the profile menu.</p>
      <div className="flex justify-end"><Button variant="primary" icon={Save} onClick={() => save('Password rules')}>Save changes</Button></div>
      {!isRemote && (
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="font-semibold">Demo data</h3>
          <p className="mb-2 text-xs text-muted">Data is stored in this browser only.</p>
          <Button variant="danger" icon={RotateCcw} onClick={() => setResetting(true)}>Reset demo data</Button>
        </div>
      )}
      {resetting && <Confirm danger title="Reset demo data?" message="All patients, admissions, bills and settings you added in this browser will be permanently replaced with fresh sample data." confirmLabel="Reset" onConfirm={() => { resetDemo(); toast('Sample data restored') }} onClose={() => setResetting(false)} />}
    </div>
  )
}

function AuditLog() {
  const { db } = useStore()
  const l = lookup(db)
  return (
    <DataTable rows={db.audit} pageSize={15} rowKey={(a) => a.id} empty="No sensitive changes recorded yet." columns={[
      { header: 'When', cell: (a) => <span className="whitespace-nowrap">{fmtDateTime(a.at)}</span> },
      { header: 'User', cell: (a) => <span className="whitespace-nowrap">{l.userName(a.userId)}</span> },
      { header: 'Action', cell: (a) => <span className="whitespace-nowrap font-medium">{a.action}</span> },
      { header: 'Details', cell: (a) => a.detail },
    ]} />
  )
}

export default function Settings() {
  const [tab, setTab] = useState<Tab>('hospital')
  const flush = tab === 'audit'
  return (
    <>
      <PageHead description="Hospital profile, fees and access" />
      <Card flush>
        <div className="px-2 pt-1"><Tabs tabs={TABS} active={tab} onChange={setTab} /></div>
        <div className={flush ? '' : 'p-4'}>
          {tab === 'hospital' && <Hospital />}
          {tab === 'documents' && <DocumentsTab />}
          {tab === 'fees' && <FeesTab />}
          {tab === 'permissions' && <Permissions />}
          {tab === 'password' && <Password />}
          {tab === 'audit' && <AuditLog />}
        </div>
      </Card>
    </>
  )
}
