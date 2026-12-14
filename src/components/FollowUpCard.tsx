import { Button, Card, Field } from './ui'
import { useStore } from '../store/store'
import { addDays, fmtDate, today } from '../lib/utils'

const QUICK: [string, number][] = [['3 days', 3], ['1 week', 7], ['15 days', 15], ['1 month', 30]]

/** Next visit date for an OPD visit or admission. The patient gets a WhatsApp reminder the day before. */
export default function FollowUpCard({ source, id, date }: { source: 'OPD' | 'IPD'; id: string; date?: string }) {
  const { act, toast } = useStore()

  const save = async (next: string | null) => {
    if (await act((api) => api.setFollowUp(source, id, next))) toast(next ? `Follow-up on ${fmtDate(next)}` : 'Follow-up removed')
  }

  return (
    <Card title="Next follow-up">
      <div className="space-y-3">
        <Field label="Visit date">
          <input key={date ?? ''} type="date" className="input" min={addDays(today(), 1)} defaultValue={date ?? ''}
            // While a date is being typed the year is incomplete, so only a future date is saved.
            onChange={(e) => { if (e.target.value > today()) void save(e.target.value) }} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {QUICK.map(([label, days]) => <Button key={days} size="sm" onClick={() => save(addDays(today(), days))}>{label}</Button>)}
          {date && <Button size="sm" onClick={() => save(null)}>Remove</Button>}
        </div>
        <p className="text-xs text-muted">{date ? `A WhatsApp reminder goes to the patient the day before ${fmtDate(date)}.` : 'Pick a date to send the patient a WhatsApp reminder the day before.'}</p>
      </div>
    </Card>
  )
}
