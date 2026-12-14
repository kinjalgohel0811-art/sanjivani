import type { DB } from '../types'
import type { Api } from './api'
import { demoApi } from './demoApi'

/**
 * Makes changes feel instant: a change is applied to the copy in memory with the same rules
 * the demo uses, shown at once, and then saved to the server in the background, in order.
 *
 * Anything that needs a number from the database (a new patient, bill payment, visit…)
 * still waits for the server, as do passwords, logins, prescriptions and certificates.
 */
export interface Instant {
  api: Api
  /** Changes still on their way to the server. */
  pending: () => number
  /** Resolves when everything queued so far has been sent. */
  settled: () => Promise<unknown>
}

interface Hooks {
  get: () => DB
  show: (db: DB) => void
  me: () => string
  /** Bring the screen in line with the server (also undoes a rejected change). */
  reload: () => Promise<void>
  failed: (message: string) => void
}

/** Methods that can show at once. The test says whether this particular call can. */
const INSTANT: { [K in keyof Api]?: (...args: Parameters<Api[K]>) => boolean } = {
  setAppointmentStatus: () => true,
  cancelAppointment: () => true,
  saveReferringDoctor: () => true,
  setReferralCut: () => true,
  setOpdStatus: () => true,
  saveOpdVisit: () => true,
  dischargeAdmission: () => true,
  setFollowUp: () => true,
  setChargeActive: () => true,
  saveCharge: (_input, id) => !!id,
  saveWard: () => true,
  saveBed: () => true,
  setBillDiscount: () => true,
  addBillItem: () => true,
  removeBillItem: () => true,
  saveProduct: () => true,
  setProductActive: () => true,
  adjustStock: () => true,
  saveSettings: () => true,
  setStaffActive: () => true,
  // Editing an existing record: its number is already known.
  savePatient: (input) => !!input.id,
  saveAppointment: (input) => !!input.id,
  saveAdmission: (input) => !!input.id,
}

export function instantApi(remote: Api, hooks: Hooks): Instant {
  let queue: Promise<unknown> = Promise.resolve()
  let pending = 0
  let waiting = false

  /** Runs `change` on a copy of the data; throws the same readable errors the server would. */
  const preview = (name: keyof Api, args: unknown[]): { next: DB; result: Promise<unknown> } => {
    const next = structuredClone(hooks.get())
    // Stand-in numbers for new rows until the server's arrive; they must not clash with real ones.
    for (const key of Object.keys(next.seq) as (keyof DB['seq'])[]) next.seq[key] = Math.max(next.seq[key], Date.now() % 1_000_000_000)
    const local = demoApi((fn) => fn(next), hooks.me)
    const result = (local[name] as (...a: unknown[]) => Promise<unknown>)(...args)
    return { next, result }
  }

  const send = (name: keyof Api, args: unknown[]) => {
    pending++
    const sent = queue.then(() => (remote[name] as (...a: unknown[]) => Promise<unknown>)(...args))
    queue = sent.catch(() => {})
    return sent.finally(() => { pending-- })
  }

  const call = (name: keyof Api) => async (...args: unknown[]) => {
    const instant = (INSTANT[name] as ((...a: unknown[]) => boolean) | undefined)?.(...args)
    if (instant) {
      const { next, result } = preview(name, args)
      const value = await result // a rejected rule stops here, before anything is shown or sent
      hooks.show(next)
      void send(name, args).then(
        () => hooks.reload(),
        async (e) => {
          hooks.failed(`Not saved: ${e instanceof Error ? e.message : 'the server did not accept the change.'}`)
          await hooks.reload()
        },
      ).catch(() => hooks.failed('Saved, but the screen could not refresh. Reload the page.'))
      return value
    }
    if (waiting) return null // a second click while the first is still saving
    waiting = true
    try {
      const value = await send(name, args)
      await hooks.reload().catch(() => hooks.failed('Saved, but the screen could not refresh. Reload the page.'))
      return value
    } finally {
      waiting = false
    }
  }

  return {
    api: Object.fromEntries((Object.keys(remote) as (keyof Api)[]).map((name) => [name, call(name)])) as unknown as Api,
    pending: () => pending,
    settled: () => queue,
  }
}
