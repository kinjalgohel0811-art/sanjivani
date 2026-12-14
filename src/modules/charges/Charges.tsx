import { useState } from 'react'
import { Pencil, Plus, Power } from 'lucide-react'
import { PageHead } from '../../components/Layout'
import { Actions, Button, Card, DataTable, Field, FormError, IconButton, Modal, SearchBox, StatusBadge, Toolbar } from '../../components/ui'
import { useStore } from '../../store/store'
import { matches, money } from '../../lib/utils'
import type { Charge } from '../../types'

function ChargeForm({ charge, onClose }: { charge?: Charge; onClose: () => void }) {
  const { act, toast } = useStore()
  const [name, setName] = useState(charge?.name ?? '')
  const [rate, setRate] = useState(charge ? String(charge.rate) : '')
  const [error, setError] = useState('')

  const submit = async () => {
    if (!name.trim()) return setError('Enter the charge name.')
    if (!(Number(rate) > 0)) return setError('Enter the amount per day.')
    if (!(await act((api) => api.saveCharge({ name: name.trim(), rate: Number(rate), active: charge?.active ?? true }, charge?.id)))) return
    toast(charge ? 'Charge updated' : 'Charge added')
    onClose()
  }

  return (
    <Modal title={charge ? `Edit ${charge.name}` : 'Add extra charge'} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={submit}>{charge ? 'Save changes' : 'Add charge'}</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <Field label="Charge name" required><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nursing, Oxygen, Visit…" /></Field>
        <Field label="Amount per day (₹)" required><input type="number" min={0} className="input" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
        <FormError>{error}</FormError>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

export default function Charges() {
  const { db, act, toast } = useStore()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Charge | 'new' | null>(null)
  const rows = db.charges.filter((c) => matches(q, c.name)).sort((a, b) => a.name.localeCompare(b.name))

  const toggle = async (c: Charge) => {
    if (await act((api) => api.setChargeActive(c.id, !c.active))) toast(`${c.name} ${c.active ? 'turned off' : 'turned on'}`)
  }

  return (
    <>
      <PageHead description="Per-day charges that can be ticked onto a bill">
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add charge</Button>
      </PageHead>

      <Card flush>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Search charges" />
        </Toolbar>
        <DataTable rows={rows} rowKey={(c) => c.id} empty="No extra charges yet. Add the ones you bill." columns={[
          { header: 'Charge', cell: (c) => <span className="font-medium">{c.name}</span> },
          { header: 'Per day', className: 'text-right', cell: (c) => money(c.rate) },
          { header: 'Status', cell: (c) => <StatusBadge status={c.active ? 'Active' : 'Inactive'} /> },
          {
            header: '', cell: (c) => (
              <Actions>
                <IconButton icon={Pencil} label="Edit charge" onClick={() => setEditing(c)} />
                <IconButton icon={Power} label={c.active ? 'Turn off' : 'Turn on'} onClick={() => toggle(c)} />
              </Actions>
            ),
          },
        ]} />
      </Card>

      {editing && <ChargeForm charge={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}
