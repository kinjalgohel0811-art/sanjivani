// Small API for the jobs that need the Supabase secret key: creating staff logins and
// resetting passwords. All other data goes straight from the website to Supabase.
import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { runReminders } from './reminders.js'

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, ALLOWED_ORIGINS = '', PORT = 3001 } = process.env

for (const name of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) {
  if (!process.env[name]) {
    console.error(`Missing environment variable ${name}`)
    process.exit(1)
  }
}

const options = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, options)
const origins = ALLOWED_ORIGINS.split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean)
const ROLES = ['admin', 'receptionist']

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const text = (value) => (typeof value === 'string' ? value.trim() : '')

async function readJson(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 10_000) throw new HttpError(413, 'Request is too large.')
  }
  try {
    return JSON.parse(body || '{}') ?? {}
  } catch {
    throw new HttpError(400, 'Request is not valid JSON.')
  }
}

/** Only a signed-in, active admin may use these endpoints. */
async function requireAdmin(req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
  if (!token) throw new HttpError(401, 'Sign in first.')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Your session has expired. Sign in again.')
  const { data: me } = await admin.from('profiles').select('role, active').eq('id', data.user.id).maybeSingle()
  if (!me?.active || me.role !== 'admin') throw new HttpError(403, 'Only an admin can do this.')
  return { id: data.user.id, token }
}

/** Constant-time comparison of the reminder secret. Missing values never match. */
function secretsMatch(given, expected) {
  if (typeof given !== 'string' || !given || !expected) return false
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

/** The cron caller must present the shared reminder secret. */
function requireCronSecret(req) {
  const expected = process.env.REMINDER_CRON_SECRET
  if (!expected) throw new HttpError(503, 'Reminder secret is not configured.')
  const given = req.headers['x-reminder-secret']
  if (!secretsMatch(given, expected)) throw new HttpError(401, 'Invalid reminder secret.')
}

async function checkPassword(password) {
  const { data } = await admin.from('settings').select('password_min_length, password_require_number').eq('id', 1).maybeSingle()
  const min = data?.password_min_length ?? 8
  if (typeof password !== 'string' || password.length < min) throw new HttpError(400, `Password must be at least ${min} characters.`)
  if ((data?.password_require_number ?? true) && !/\d/.test(password)) throw new HttpError(400, 'Password must include a number.')
}

async function createStaff(req) {
  const caller = await requireAdmin(req)
  const body = await readJson(req)
  const email = text(body.email).toLowerCase()
  const name = text(body.name)
  const username = text(body.username)
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.')
  if (!name || !username) throw new HttpError(400, 'Name and username are required.')
  if (!ROLES.includes(body.role)) throw new HttpError(400, 'Choose a valid role.')
  await checkPassword(body.password)

  const { data, error } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true })
  if (error) {
    const exists = error.code === 'email_exists' || /already/i.test(error.message)
    throw new HttpError(400, exists ? 'A login with this email already exists. Leave the password empty to link it.' : error.message)
  }

  // Added with the caller's own session, so the database checks the role and records who did it.
  const asCaller = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    ...options,
    global: { headers: { Authorization: `Bearer ${caller.token}` } },
  })
  const added = await asCaller.rpc('add_staff', {
    p_email: email,
    p_name: name,
    p_mobile: text(body.mobile),
    p_username: username,
    p_role: body.role,
    p_qualification: text(body.qualification) || null,
    p_reg_no: text(body.regNo) || null,
  })
  if (added.error) {
    await admin.auth.admin.deleteUser(data.user.id) // do not leave a login without a staff record
    throw new HttpError(400, added.error.code === '23505' ? 'That username is already taken.' : added.error.message)
  }
  return { id: data.user.id }
}

async function resetPassword(req, staffId) {
  const caller = await requireAdmin(req)
  const { password } = await readJson(req)
  await checkPassword(password)
  const { data: member } = await admin.from('profiles').select('username').eq('id', staffId).maybeSingle()
  if (!member) throw new HttpError(404, 'Staff account not found.')
  const { error } = await admin.auth.admin.updateUserById(staffId, { password })
  if (error) throw new HttpError(400, error.message)
  await admin.from('audit_log').insert({ user_id: caller.id, action: 'Password reset', detail: member.username })
  return { ok: true }
}

// Backup in-process timer. An external cron hitting /reminders/run is the primary
// mechanism; this only helps if the service happens to stay awake. It can never crash.
function scheduleDailyIST() {
  try {
    const parsedHour = Number(process.env.REMINDER_SEND_HOUR_IST ?? 9)
    const sendHour = Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : 9
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000 // India has no daylight saving time.
    const wallMs = Date.now() + IST_OFFSET_MS // UTC parts of this Date read as IST wall clock.
    const wall = new Date(wallMs)
    let nextWallMs = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), sendHour, 0, 0)
    let delay = nextWallMs - wallMs
    if (delay <= 0) delay += 24 * 60 * 60 * 1000

    const timer = setTimeout(() => {
      try {
        runReminders({}).catch((e) => console.error('Scheduled reminder run failed:', e?.message ?? e))
      } catch (e) {
        console.error('Scheduled reminder run failed:', e?.message ?? e)
      }
      scheduleDailyIST()
    }, delay)
    if (typeof timer.unref === 'function') timer.unref()
    console.log(
      `Reminder timer scheduled for ${String(sendHour).padStart(2, '0')}:00 IST (in ~${Math.round(delay / 60000)} min); external cron is the primary mechanism.`,
    )
  } catch (e) {
    console.error('Could not schedule reminder timer:', e?.message ?? e)
  }
}

createServer(async (req, res) => {
  const origin = req.headers.origin
  if (origin && origins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Vary', 'Origin')
  }
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'OPTIONS') return res.writeHead(204).end()

  try {
    const path = req.url.split('?')[0]
    if (req.method === 'GET' && path === '/health') return send(200, { ok: true })
    if (req.method === 'POST' && path === '/staff') return send(201, await createStaff(req))
    const reset = /^\/staff\/([0-9a-f-]{36})\/password$/.exec(path)
    if (req.method === 'POST' && reset) return send(200, await resetPassword(req, reset[1]))
    if ((req.method === 'POST' || req.method === 'GET') && path === '/reminders/run') {
      requireCronSecret(req)
      const params = new URLSearchParams(req.url.split('?')[1] ?? '')
      const dry = params.get('dry')
      const dryRun = dry === '1' || dry === 'true' ? true : undefined
      const date = params.get('date') ?? undefined
      if (date !== undefined) {
        // Date.parse rolls impossible days over (2026-02-30 -> 2026-03-02), so round-trip in UTC as well.
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
        const dt = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
        const exact = dt !== null && !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === date
        if (!exact) throw new HttpError(400, 'Invalid date. Use YYYY-MM-DD.')
      }
      return send(200, await runReminders({ dryRun, date }))
    }
    const forceSend = /^\/reminders\/([^/]+)\/send$/.exec(path)
    if (req.method === 'POST' && forceSend) {
      await requireAdmin(req)
      return send(200, await runReminders({ appointmentId: decodeURIComponent(forceSend[1]) }))
    }
    send(404, { error: 'Not found.' })
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message })
    console.error(e.message)
    send(500, { error: 'Something went wrong on the server.' })
  }
}).listen(PORT, () => console.log(`API listening on port ${PORT}`))
scheduleDailyIST()
