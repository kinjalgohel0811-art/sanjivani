import { supabase } from '../lib/supabase'

/**
 * Keeps a copy of the database rows in this browser (IndexedDB) and, after the first load,
 * downloads only rows listed in `change_log` (migration 0011). This keeps Supabase egress low.
 */
export type Row = Record<string, any>
export type Rows = Record<string, Row[]>

interface Table {
  name: string
  order: string
  ascending?: boolean
  key?: string
  columns?: string
  /** Only the newest rows are kept. */
  limit?: number
  /** Added by a later migration: an older database keeps working without it. */
  optional?: boolean
}

const TABLES: Table[] = [
  { name: 'profiles', order: 'name' },
  { name: 'settings', order: 'id' },
  { name: 'referring_doctors', order: 'name' },
  { name: 'referral_cuts', order: 'doctor_id', key: 'doctor_id' },
  { name: 'referral_payouts', order: 'date', ascending: false, optional: true },
  { name: 'patients', order: 'id' },
  { name: 'appointments', order: 'id' },
  { name: 'wards', order: 'id' },
  { name: 'beds', order: 'id' },
  { name: 'admissions', order: 'id' },
  { name: 'opd_visits', order: 'id' },
  { name: 'bills', order: 'id' },
  { name: 'bill_items', order: 'id' },
  { name: 'bill_events', order: 'id' },
  { name: 'payments', order: 'id' },
  { name: 'products', order: 'id' },
  { name: 'charges', order: 'name', optional: true },
  { name: 'stock_movements', order: 'id' },
  // Not `image`: it is a large PNG of the same handwriting that `strokes` already holds.
  { name: 'prescriptions', order: 'id', columns: 'id,source,source_id,patient_id,doctor_id,date,kind,strokes,notes,created_at,updated_at' },
  { name: 'certificates', order: 'created_at', ascending: false },
  { name: 'audit_log', order: 'id', ascending: false, limit: 500 },
]

const PAGE = 1000
/** Re-read this many earlier entries: two saves at the same moment can commit out of order. */
const OVERLAP = 20
/** The server keeps 30 days of changes, so an older copy cannot be brought up to date. */
const MAX_AGE = 25 * 86_400_000

interface Cache {
  format: 1
  uid: string
  rows: Rows
  /** Newest change applied, or null when the database has no change log yet. */
  last: number | null
  seen: number[]
  savedAt: number
}

let cache: Cache | null = null
/** Bumped on sign-out so a download still in flight is thrown away. */
let session = 0
let queue: Promise<unknown> = Promise.resolve()

type Result = { data: any; error: { message: string; code?: string } | null }

export const explain = (e: { message: string; code?: string }) => {
  if (e.code === 'PGRST205' || e.code === '42P01') return 'The database is not set up yet. Run the SQL files in the supabase folder.'
  if (e.code === '42501') return "You don't have permission to make this change."
  if (e.code === '23505') return 'That value is already in use.'
  return e.message
}

async function read(query: PromiseLike<Result>): Promise<Row[]> {
  const { data, error } = await query
  if (error) throw new Error(explain(error))
  return data as Row[]
}

async function loadTable(t: Table): Promise<Row[]> {
  const out: Row[] = []
  const max = t.limit ?? Infinity
  try {
    for (let from = 0; from < max; from += PAGE) {
      const page = await read(supabase!.from(t.name).select(t.columns ?? '*')
        .order(t.order, { ascending: t.ascending ?? true }).range(from, Math.min(from + PAGE, max) - 1))
      out.push(...page)
      if (page.length < PAGE) break
    }
  } catch (e) {
    if (!t.optional) throw e
  }
  return out
}

/** Number of the newest change, 0 when none yet, or null without migration 0011. */
async function latest(): Promise<number | null> {
  const { data, error } = await supabase!.from('change_log').select('seq').order('seq', { ascending: false }).limit(1)
  return error ? null : Number(data?.[0]?.seq ?? 0)
}

async function loadAll(uid: string): Promise<Cache> {
  // Read the position first: anything saved while the tables download is picked up next time.
  const last = await latest()
  const lists = await Promise.all(TABLES.map(loadTable))
  return { format: 1, uid, last, seen: [], savedAt: Date.now(), rows: Object.fromEntries(TABLES.map((t, i) => [t.name, lists[i]])) }
}

const compare = (t: Table) => (a: Row, b: Row) => {
  const x = a[t.order], y = b[t.order]
  return (x < y ? -1 : x > y ? 1 : 0) * (t.ascending === false ? -1 : 1)
}

/** The cache brought up to date, or the same object when nothing changed. */
async function pull(current: Cache): Promise<Cache> {
  const last = current.last!
  const log = await read(supabase!.from('change_log').select('seq,tbl,row_id').gt('seq', Math.max(0, last - OVERLAP)).order('seq').limit(PAGE))
  // Not even the change already applied came back: this login may no longer read the data.
  if (!log.length && last > 0) return loadAll(current.uid)
  const seen = new Set(current.seen)
  const fresh = log.filter((c) => !seen.has(Number(c.seq)))
  if (!fresh.length) return current
  // Too far behind, or the rules for what this person may see could have changed: start again.
  const admin = current.rows.profiles?.some((p) => p.id === current.uid && p.role === 'admin')
  const access = fresh.some((c) => (c.tbl === 'profiles' && c.row_id === current.uid) || (c.tbl === 'settings' && !admin))
  if (log.length === PAGE || access) return loadAll(current.uid)

  const rows: Rows = { ...current.rows }
  await Promise.all(TABLES.map(async (t) => {
    const ids = [...new Set(fresh.filter((c) => c.tbl === t.name).map((c) => String(c.row_id)))]
    if (!ids.length) return
    const key = t.key ?? 'id'
    const got: Row[] = []
    for (let i = 0; i < ids.length; i += 100) {
      got.push(...await read(supabase!.from(t.name).select(t.columns ?? '*').in(key, ids.slice(i, i + 100))))
    }
    // A changed row that no longer comes back was deleted.
    const changed = new Set(ids)
    rows[t.name] = [...(rows[t.name] ?? []).filter((r) => !changed.has(String(r[key]))), ...got].sort(compare(t)).slice(0, t.limit)
  }))
  const newest = Number(log[log.length - 1].seq)
  return {
    ...current, rows, last: Math.max(last, newest), savedAt: Date.now(),
    seen: log.map((c) => Number(c.seq)).filter((n) => n > newest - OVERLAP),
  }
}

/** The newest server rows held in memory. */
export const currentRows = () => cache?.rows ?? null

/** True when a live notification is about a change this browser does not have yet. */
export const isNews = (seq: number) => !cache || cache.last === null || seq > cache.last || !cache.seen.includes(seq)

// ---------------------------- Browser storage ----------------------------
function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open('hms-cache', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('cache')
      open.onerror = () => resolve(null)
      open.onsuccess = () => {
        const tx = open.result.transaction('cache', mode)
        const request = run(tx.objectStore('cache'))
        tx.oncomplete = () => { resolve(request.result); open.result.close() }
        tx.onerror = tx.onabort = () => { resolve(null); open.result.close() }
      }
    } catch {
      resolve(null) // storage blocked: the app still works, it just downloads again
    }
  })
}

/** The rows saved by an earlier visit of this user, without any download. */
export async function cachedRows(uid: string): Promise<Rows | null> {
  const saved = await store<Cache | undefined>('readonly', (s) => s.get('rows'))
  if (!saved || saved.format !== 1 || saved.uid !== uid || saved.last === null || Date.now() - saved.savedAt > MAX_AGE) return null
  cache = saved
  return saved.rows
}

/**
 * Brings the copy up to date and returns it, or null when nothing changed.
 * Without the change log (or with `full`) every table is downloaded again.
 */
export function syncRows(uid: string, full = false): Promise<Rows | null> {
  const mine = session
  const run = queue.then(async () => {
    if (mine !== session) return null
    const current = !full && cache?.uid === uid ? cache : null
    const next = current && current.last !== null ? await pull(current) : await loadAll(uid)
    if (mine !== session || next === current) return null
    cache = next
    await store('readwrite', (s) => s.put(next, 'rows'))
    return next.rows
  })
  queue = run.catch(() => {})
  return run
}

/** Forget everything on sign-out, so patient data does not stay on a shared computer. */
export async function clearRows() {
  session++
  cache = null
  await store('readwrite', (s) => s.delete('rows'))
}
