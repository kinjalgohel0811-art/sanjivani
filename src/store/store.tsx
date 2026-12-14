import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DB, ModuleKey, User } from '../types'
import { DB_VERSION } from '../types'
import { seed } from '../data/seed'
import { canClinicalRole } from '../data/permissions'
import { supabase } from '../lib/supabase'
import type { Api } from './api'
import { demoApi } from './demoApi'
import { emptyDB, remoteApi, toDB } from './remote'
import { cachedRows, clearRows, currentRows, isNews, syncRows } from './sync'
import { instantApi } from './optimistic'

const DB_KEY = 'hms.db.v1'
const SESSION_KEY = 'hms.session'
const REFRESH_MS = 300_000 // fallback check; Realtime reports changes at once

/** True when Supabase keys are present; otherwise the app runs on sample data in this browser. */
export const isRemote = supabase !== null

const loadDemo = (): DB => {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      // Sample data saved before extra charges existed gets the sample charges.
      if (parsed.version === DB_VERSION) return { ...parsed, charges: parsed.charges ?? seed().charges }
    }
  } catch {
    // corrupt or unavailable storage: fall back to fresh demo data
  }
  return seed()
}

export interface Toast { id: number; message: string; tone: 'success' | 'error' }

interface Store {
  db: DB
  user: User | null
  /** Still checking the session or reading the database. */
  loading: boolean
  /**
   * Make a change. Resolves to the result, or null if it failed (the error is already shown)
   * or an earlier new record is still being saved. Edits resolve at once and save in the background.
   */
  act: <T>(change: (api: Api) => Promise<T>) => Promise<T | null>
  /** Resolves to an error message, or '' when signed in. */
  login: (id: string, password: string) => Promise<string>
  logout: () => void
  can: (m: ModuleKey) => boolean
  /** Doctor-only: may author prescriptions and case sheets. */
  canClinical: boolean
  resetDemo: () => void
  toasts: Toast[]
  toast: (message: string, tone?: Toast['tone']) => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => (isRemote ? emptyDB() : loadDemo()))
  const ref = useRef(db)
  // Demo sessions are per browser tab, so different roles can be shown side by side.
  const [userId, setUserId] = useState(() => (isRemote ? null : sessionStorage.getItem(SESSION_KEY)))
  const userRef = useRef(userId)
  userRef.current = userId
  const [loading, setLoading] = useState(isRemote)
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3500)
  }, [])

  const show = useCallback((next: DB) => {
    ref.current = next
    setDb(next)
  }, [])

  const save = useCallback((next: DB) => {
    show(next)
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(next))
    } catch {
      toast('Could not save data in this browser (storage full or blocked).', 'error')
    }
  }, [show, toast])

  const commit = useCallback(<T,>(fn: (draft: DB) => T): T => {
    const draft = structuredClone(ref.current)
    const result = fn(draft)
    save(draft)
    return result
  }, [save])

  const instant = useRef<ReturnType<typeof instantApi> | null>(null)

  /**
   * Download what changed since the last time (nothing, usually) and show it. While changes are
   * still being sent the screen is left alone, or they would flicker away. `force` also redraws
   * when nothing changed, which undoes a change the server rejected.
   */
  const refresh = useCallback(async (force = false) => {
    const uid = userRef.current
    if (!uid) return
    const changed = await syncRows(uid)
    const rows = changed ?? (force ? currentRows() : null)
    if (rows && userRef.current === uid && !instant.current?.pending()) show(toDB(rows))
  }, [show])

  const api = useMemo(() => {
    const me = () => userRef.current ?? ''
    if (!isRemote) return demoApi(commit, me)
    instant.current = instantApi(remoteApi(me), {
      get: () => ref.current,
      show,
      me,
      reload: () => refresh(true),
      failed: (message) => toast(message, 'error'),
    })
    return instant.current.api
  }, [commit, show, refresh, toast])

  // Warn before closing the tab while something is still being saved.
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (instant.current?.pending()) e.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [])

  /** Load the data for a signed-in Supabase user, if they are active staff. */
  const enter = useCallback(async (id: string): Promise<string> => {
    const signedIn = (next: DB) => {
      show(next)
      userRef.current = id
      setUserId(id)
      return ''
    }
    const active = (next: DB) => next.users.some((u) => u.id === id && u.active)
    try {
      const saved = await cachedRows(id)
      if (saved && active(toDB(saved))) {
        signedIn(toDB(saved))
        void refresh().catch(() => {}) // catch up on changes made while the app was closed
        return ''
      }
      const next = toDB((await syncRows(id, true))!)
      if (!active(next)) {
        await clearRows()
        await supabase!.auth.signOut()
        return 'This login has no active staff account. Contact the administrator.'
      }
      return signedIn(next)
    } catch (e) {
      await supabase!.auth.signOut()
      return e instanceof Error ? e.message : 'Could not load data.'
    }
  }, [show, refresh])

  const leave = useCallback(() => {
    void clearRows()
    userRef.current = null
    setUserId(null)
    show(emptyDB())
  }, [show])

  // Supabase: restore the session, and react to sign-out in another tab or an expired login.
  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    void supabase.auth.getSession().then(async ({ data }) => {
      if (data.session && !cancelled) {
        const problem = await enter(data.session.user.id)
        if (problem) toast(problem, 'error')
      }
      if (!cancelled) setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') leave()
    })
    return () => {
      cancelled = true
      data.subscription.unsubscribe()
    }
  }, [enter, leave, toast])

  // Supabase: Realtime only says that something changed (tiny messages); then fetch those rows.
  useEffect(() => {
    if (!isRemote || !userId || !supabase) return
    let pending: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      clearTimeout(pending)
      // One save writes several rows: a very short wait fetches them together.
      pending = setTimeout(() => {
        if (document.visibilityState === 'visible') refresh().catch(() => {})
      }, 30)
    }
    const timer = setInterval(update, REFRESH_MS)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('online', update)
    const channel = supabase
      .channel('hms-db-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'change_log' }, (message) => {
        if (isNews(Number((message.new as { seq?: number }).seq))) update()
      })
      // Also after a dropped connection comes back: fetch whatever was missed.
      .subscribe((status) => { if (status === 'SUBSCRIBED') update() })
    return () => {
      clearTimeout(pending)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('online', update)
      void supabase!.removeChannel(channel)
    }
  }, [userId, refresh])

  // Remove the copy that earlier versions kept in localStorage.
  useEffect(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('hms.remote.')) localStorage.removeItem(key)
  }, [])

  // Demo: keep tabs in step with each other.
  useEffect(() => {
    if (isRemote) return
    try {
      if (!localStorage.getItem(DB_KEY)) localStorage.setItem(DB_KEY, JSON.stringify(ref.current))
    } catch {
      // storage unavailable: the app still works in memory
    }
    const sync = (e: StorageEvent) => {
      if (e.key === DB_KEY) show(loadDemo())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [show])

  const user = useMemo(() => db.users.find((u) => u.id === userId && u.active) ?? null, [db.users, userId])

  const value: Store = {
    db,
    user,
    loading,
    toasts,
    toast,
    act: async (change) => {
      try {
        return await change(api)
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Could not save.', 'error')
        return null
      }
    },
    login: async (id, password) => {
      if (supabase) {
        let email = id.trim()
        if (email && !email.includes('@')) {
          const { data: lookup } = await supabase.rpc('login_email', { p_username: email })
          if (!lookup) return 'Incorrect username or password.'
          email = String(lookup)
        }
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) return error.message === 'Invalid login credentials' ? 'Incorrect username or password.' : error.message
        return enter(data.user.id)
      }
      const u = ref.current.users.find((x) => x.username.toLowerCase() === id.trim().toLowerCase())
      if (!u || u.password !== password) return 'Incorrect username or password.'
      if (!u.active) return 'This account is deactivated. Contact the administrator.'
      sessionStorage.setItem(SESSION_KEY, u.id)
      setUserId(u.id)
      return ''
    },
    logout: () => {
      if (supabase) {
        // Finish sending before the session ends.
        void (instant.current?.settled() ?? Promise.resolve()).then(() => supabase!.auth.signOut()).then(leave)
      } else {
        sessionStorage.removeItem(SESSION_KEY)
        setUserId(null)
      }
    },
    can: (m) => !!user && (user.role === 'admin' || db.settings.permissions[user.role].includes(m)),
    canClinical: canClinicalRole(user?.role),
    resetDemo: () => {
      if (!isRemote) save(seed())
    },
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useStore = () => {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside StoreProvider')
  return s
}

/** The signed-in user, for screens behind the login guard. */
export const useUser = () => useStore().user as User
