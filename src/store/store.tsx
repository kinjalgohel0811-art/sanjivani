import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DB, ModuleKey, User } from '../types'
import { DB_VERSION } from '../types'
import { seed } from '../data/seed'
import { canClinicalRole } from '../data/permissions'
import { supabase } from '../lib/supabase'
import type { Api } from './api'
import { demoApi } from './demoApi'
import { emptyDB, loadRemote, remoteApi } from './remote'

const DB_KEY = 'hms.db.v1'
const REMOTE_CACHE_PREFIX = 'hms.remote.v1:'
const SESSION_KEY = 'hms.session'
const REFRESH_MS = 300_000 // 5 min fallback; Realtime handles instant cross-device sync

function readRemoteCache(uid: string): DB | null {
  try {
    const raw = localStorage.getItem(`${REMOTE_CACHE_PREFIX}${uid}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DB
    return parsed?.version === DB_VERSION ? parsed : null
  } catch {
    return null
  }
}

function writeRemoteCache(uid: string | null, next: DB) {
  if (!uid) return
  try {
    localStorage.setItem(`${REMOTE_CACHE_PREFIX}${uid}`, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
}

function clearRemoteCache(uid: string | null) {
  if (!uid) return
  try {
    localStorage.removeItem(`${REMOTE_CACHE_PREFIX}${uid}`)
  } catch {
    // ignore
  }
}

/** True when Supabase keys are present; otherwise the app runs on sample data in this browser. */
export const isRemote = supabase !== null

const loadDemo = (): DB => {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DB
      if (parsed.version === DB_VERSION) return parsed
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
   * or another change is still being saved.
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
  const busy = useRef(false)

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

  const api = useMemo(() => {
    const me = () => userRef.current ?? ''
    return isRemote ? remoteApi(me) : demoApi(commit, me)
  }, [commit])

  const refresh = useCallback(async () => {
    const next = await loadRemote()
    show(next)
    writeRemoteCache(userRef.current, next)
  }, [show])

  /** Load the data for a signed-in Supabase user, if they are active staff. */
  const enter = useCallback(async (id: string): Promise<string> => {
    const cached = readRemoteCache(id)
    if (cached && cached.users.some((u) => u.id === id && u.active)) {
      show(cached)
      userRef.current = id
      setUserId(id)
      return ''
    }
    try {
      const next = await loadRemote()
      if (!next.users.some((u) => u.id === id && u.active)) {
        await supabase!.auth.signOut()
        return 'This login has no active staff account. Contact the administrator.'
      }
      show(next)
      writeRemoteCache(id, next)
      userRef.current = id
      setUserId(id)
      return ''
    } catch (e) {
      await supabase!.auth.signOut()
      return e instanceof Error ? e.message : 'Could not load data.'
    }
  }, [show])

  const leave = useCallback(() => {
    clearRemoteCache(userRef.current)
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

  // Supabase: listen for real-time DB changes (0 egress when idle) + 5-min fallback.
  useEffect(() => {
    if (!isRemote || !userId || !supabase) return
    const update = () => {
      if (document.visibilityState === 'visible' && !busy.current) refresh().catch(() => {})
    }
    const timer = setInterval(update, REFRESH_MS)
    const channel = supabase
      .channel('hms-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        if (!busy.current) refresh().catch(() => {})
      })
      .subscribe()
    return () => {
      clearInterval(timer)
      void supabase!.removeChannel(channel)
    }
  }, [userId, refresh])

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
      if (busy.current) return null
      busy.current = true
      try {
        const result = await change(api)
        // The change is saved at this point, so a failed re-read is not a failed save.
        if (isRemote) await refresh().catch(() => toast('Saved, but the screen could not refresh. Reload the page.', 'error'))
        return result
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Could not save.', 'error')
        return null
      } finally {
        busy.current = false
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
        void supabase.auth.signOut()
        leave()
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
