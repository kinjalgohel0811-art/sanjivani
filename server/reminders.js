// WhatsApp appointment reminders. Once per day, for every appointment dated
// tomorrow in Asia/Kolkata that is not cancelled, send the patient one Meta
// WhatsApp Cloud API template message. Each attempt is claimed in reminder_log
// so a message is sent at most once, and every outcome is recorded for audit.
import { createClient } from '@supabase/supabase-js'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Today's date in Asia/Kolkata as YYYY-MM-DD. */
export function istanbulToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

/** The date exactly one calendar day after today in Asia/Kolkata (YYYY-MM-DD). */
export function tomorrowTarget() {
  const today = istanbulToday()
  const [year, month, day] = today.split('-').map(Number)
  // Do the arithmetic in UTC so the server's own timezone can never shift the date.
  const next = new Date(Date.UTC(year, month - 1, day + 1))
  return next.toISOString().slice(0, 10)
}

/**
 * Normalise a patient mobile to 91XXXXXXXXXX (12 digits) or null.
 * Strips spaces, dashes, plus signs, leading 0091/0, and accepts a 10-digit
 * number starting 6-9 or a 12-digit number already starting 91.
 */
export function normaliseMobile(raw) {
  if (typeof raw !== 'string') return null
  let digits = raw.replace(/[+\s\-()]/g, '')
  if (digits.startsWith('0091')) {
    digits = digits.slice(4)
  } else if (digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '')
  }
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`
  if (/^91[6-9]\d{9}$/.test(digits)) return digits
  return null
}

/** Format a YYYY-MM-DD date as e.g. "Sat, 13 Dec 2026". */
export function formatDateIST(ymd) {
  if (!DATE_RE.test(String(ymd ?? ''))) return ''
  const [year, month, day] = String(ymd).split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

/** Format a HH:MM[:SS] time as e.g. "10:30 AM". */
export function formatTimeIST(hms) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hms ?? ''))
  if (!match) return ''
  let hour = Number(match[1])
  const minute = match[2]
  const meridiem = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12
  if (hour === 0) hour = 12
  return `${hour}:${minute} ${meridiem}`
}

/** Hide all but the country code and last four digits, e.g. 91******3210. */
function maskNumber(value) {
  const digits = String(value ?? '')
  if (digits.length <= 5) return '*'.repeat(digits.length)
  return `${digits.slice(0, 2)}${'*'.repeat(digits.length - 6)}${digits.slice(-4)}`
}

/** Send one template message via the Meta WhatsApp Cloud API. Throws on any non-2xx. */
async function sendTemplate(to, params) {
  const base = process.env.WHATSAPP_API_BASE || 'https://graph.facebook.com'
  const version = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0'
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID
  const token = process.env.WHATSAPP_ACCESS_TOKEN
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'appointment_reminder'
  const language = process.env.WHATSAPP_TEMPLATE_LANG || 'en'

  const url = `${base}/${version}/${phoneNumberId}/messages`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: language },
        components: [
          {
            type: 'body',
            parameters: params.map((text) => ({ type: 'text', text: String(text ?? '') })),
          },
        ],
      },
    }),
    signal: AbortSignal.timeout(10000),
  })

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const detail = data?.error?.message || `WhatsApp API responded with status ${response.status}`
    throw new Error(detail)
  }
  return data
}

/**
 * Run the reminder job.
 *
 * @returns {Promise<{ date: string, scanned: number, sent: number, skipped: number, failed: number, dryRun: boolean }>}
 */
export async function runReminders({ dryRun, date, appointmentId } = {}) {
  const target = date ?? tomorrowTarget()
  // Date.parse rolls impossible days over (2026-02-30 -> 2026-03-02), so round-trip in UTC as well.
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(target))
  const dt = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null
  const exact = dt !== null && !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === String(target)
  if (!exact) throw new Error('Invalid date. Use YYYY-MM-DD.')

  const hasCredentials = Boolean(process.env.WHATSAPP_ACCESS_TOKEN) && Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID)
  // Never call the network without credentials, and honour REMINDER_DRY_RUN when not overridden.
  const effectiveDryRun = (dryRun ?? process.env.REMINDER_DRY_RUN === 'true') || !hasCredentials
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'appointment_reminder'
  const channel = effectiveDryRun ? 'whatsapp-dry' : 'whatsapp'

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // appointments has no FK to settings, so read the hospital details separately.
  const { data: settings } = await supabase.from('settings').select('hospital_name, phone').eq('id', 1).maybeSingle()
  const hospitalName = settings?.hospital_name ?? ''
  const hospitalPhone = settings?.phone ?? ''

  let query = supabase
    .from('appointments')
    .select('id, date, time, patient_id, patients(name, mobile)')
    .eq('date', target)
    .eq('cancelled', false)
    .neq('status', 'Cancelled')
  if (appointmentId) query = query.eq('id', appointmentId)

  const { data: appointments, error } = await query
  if (error) throw new Error(error.message)

  const list = appointments ?? []
  let sent = 0
  let skipped = 0
  let failed = 0

  for (const appointment of list) {
    try {
      const patient = Array.isArray(appointment.patients) ? appointment.patients[0] : appointment.patients
      const to = normaliseMobile(patient?.mobile)
      if (!to) {
        skipped += 1
        console.log(`[reminders] ${appointment.id} skipped: invalid mobile number`)
        continue
      }

      // Claim the send first. A conflict means this appointment was already handled
      // for this channel, so we never send twice.
      const { data: claimed, error: claimError } = await supabase
        .from('reminder_log')
        .upsert(
          {
            appointment_id: appointment.id,
            patient_id: appointment.patient_id,
            channel,
            template_name: templateName,
            to_number: to,
            status: 'pending',
          },
          { onConflict: 'appointment_id,channel', ignoreDuplicates: true },
        )
        .select()
        .maybeSingle()
      if (claimError) throw new Error(claimError.message)
      if (!claimed) {
        skipped += 1
        console.log(`[reminders] ${appointment.id} skipped: already handled (${maskNumber(to)})`)
        continue
      }

      const params = [
        patient?.name ?? '',
        hospitalName,
        formatDateIST(appointment.date),
        formatTimeIST(appointment.time),
        hospitalPhone,
      ]

      let status = 'failed'
      let providerMessageId = null
      let errorText = null

      if (effectiveDryRun) {
        status = 'dry_run'
        console.log(`[reminders] ${appointment.id} dry_run (${maskNumber(to)})`)
      } else {
        try {
          const result = await sendTemplate(to, params)
          status = 'sent'
          providerMessageId = result?.messages?.[0]?.id ?? null
          console.log(`[reminders] ${appointment.id} sent (${maskNumber(to)})`)
        } catch (sendError) {
          status = 'failed'
          errorText = String(sendError?.message ?? sendError)
          console.error(`[reminders] ${appointment.id} failed (${maskNumber(to)}): ${errorText}`)
        }
      }

      const { error: updateError } = await supabase
        .from('reminder_log')
        .update({
          status,
          provider_message_id: providerMessageId,
          error: errorText,
          attempts: (claimed.attempts ?? 0) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', claimed.id)
      if (updateError) throw new Error(updateError.message)

      if (status === 'failed') failed += 1
      else sent += 1
    } catch (rowError) {
      // Isolate each appointment: one bad row must not stop the batch.
      failed += 1
      console.error(`[reminders] ${appointment.id} crashed: ${rowError?.message ?? rowError}`)
    }
  }

  return { date: target, scanned: list.length, sent, skipped, failed, dryRun: effectiveDryRun }
}
