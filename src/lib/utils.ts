export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

const pad = (n: number) => String(n).padStart(2, '0')

export const toISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => toISODate(new Date())
export const nowStamp = () => {
  const d = new Date()
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00')
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

export const fmtDate = (iso?: string) =>
  iso ? new Date(iso.length === 10 ? iso + 'T00:00' : iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export const fmtTime = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
}

export const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso.slice(11, 16))}`

export const money = (n: number) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`

export const ageFromDob = (dob: string) => {
  const b = new Date(dob + 'T00:00')
  const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--
  return Math.max(0, a)
}

export const matches = (q: string, ...fields: (string | number | undefined)[]) => {
  const s = q.trim().toLowerCase()
  return !s || fields.some((f) => String(f ?? '').toLowerCase().includes(s))
}

export type RangeKey = 'today' | 'week' | 'month' | 'custom' | 'all'
export interface DateRange { key: RangeKey; from: string; to: string }

export const makeRange = (key: RangeKey, from?: string, to?: string): DateRange => {
  const t = today()
  if (key === 'today') return { key, from: t, to: t }
  if (key === 'week') {
    const day = (new Date().getDay() + 6) % 7
    const start = addDays(t, -day)
    return { key, from: start, to: addDays(start, 6) }
  }
  if (key === 'month') {
    const d = new Date()
    return { key, from: toISODate(new Date(d.getFullYear(), d.getMonth(), 1)), to: toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
  }
  if (key === 'all') return { key, from: '0000-01-01', to: '9999-12-31' }
  return { key, from: from || t, to: to || t }
}

export const inRange = (date: string, r: DateRange) => {
  const d = date.slice(0, 10)
  return d >= r.from && d <= r.to
}

export const datesBetween = (from: string, to: string, max = 62) => {
  const out: string[] = []
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) out.push(d)
  return out
}

export const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0)
