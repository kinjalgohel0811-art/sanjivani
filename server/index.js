// Small API for the jobs that need the Supabase secret key: creating staff logins and
// resetting passwords. All other data goes straight from the website to Supabase.
import { createServer } from 'node:http'
import { createClient } from '@supabase/supabase-js'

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
    send(404, { error: 'Not found.' })
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message })
    console.error(e.message)
    send(500, { error: 'Something went wrong on the server.' })
  }
}).listen(PORT, () => console.log(`API listening on port ${PORT}`))
