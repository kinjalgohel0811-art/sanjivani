# Going live

| Part | Where | What it does |
| --- | --- | --- |
| Website | Vercel | The screens |
| Server (`server/`) | Render | Creates staff logins and resets passwords |
| Database and sign-in | Supabase | All hospital data |

Set up Supabase first: see [supabase/README.md](supabase/README.md).

Enter keys directly into Render and Vercel. Do not commit them or send them in chat.

## 1. Server on Render

1. Render > New > Blueprint, and choose this GitHub repository (`render.yaml` is read automatically).
2. Fill in the values it asks for:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key |
| `SUPABASE_SECRET_KEY` | Secret key. It goes here and nowhere else |
| `ALLOWED_ORIGINS` | The Vercel address from step 2, e.g. `https://hms.vercel.app` |

3. After it deploys, `https://<your-service>.onrender.com/health` shows `{"ok":true}`.

You do not have the Vercel address yet. Enter any placeholder and correct it after step 2.

## 2. Website on Vercel

1. Vercel > Add New > Project, and import this repository (framework: Vite).
2. Add these environment variables before deploying:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | Publishable key |
| `VITE_API_URL` | The Render address |

Never put the secret key in Vercel: every `VITE_` value is visible to website visitors.

3. Deploy, then put the website address into `ALLOWED_ORIGINS` on Render (no trailing slash).
4. In Supabase > Authentication > URL Configuration, set the Site URL to the website address.

## Plans

- Render's free plan sleeps when idle, so the first staff change after a quiet period can take about a minute.
- Vercel's free Hobby plan is for non-commercial use. A working hospital needs a paid plan.

## WhatsApp reminders

The day before an appointment, the server can send the patient a WhatsApp
Utility message through the Meta WhatsApp Cloud API.

### Meta template

In Meta Business Manager > WhatsApp Manager > Message templates, create a
Utility template:

| Field | Value |
| --- | --- |
| Name | `appointment_reminder` |
| Category | Utility |
| Language | `en` |

Body (exactly):

```text
Hello {{1}}, this is a reminder from {{2}} that your appointment is tomorrow, {{3}} at {{4}}. Please arrive 10 minutes early. To reschedule, call {{5}}.
```

The five body parameters are passed in this order:

| Param | Value |
| --- | --- |
| `{{1}}` | Patient name |
| `{{2}}` | Hospital name |
| `{{3}}` | Appointment date |
| `{{4}}` | Appointment time |
| `{{5}}` | Hospital phone |

Wait for Meta to approve the template (status `Active`) before enabling real sends.

### Environment variables (Render)

| Name | Value |
| --- | --- |
| `WHATSAPP_GRAPH_VERSION` | Graph API version. Default `v21.0` |
| `WHATSAPP_PHONE_NUMBER_ID` | The phone number ID from the Meta app |
| `WHATSAPP_ACCESS_TOKEN` | A permanent system-user access token |
| `WHATSAPP_TEMPLATE_NAME` | Default `appointment_reminder` |
| `WHATSAPP_TEMPLATE_LANG` | Default `en` |
| `REMINDER_CRON_SECRET` | Shared secret the cron must present. Required, or the endpoint returns `503` |
| `REMINDER_DRY_RUN` | `true` means log only; never calls Meta |
| `REMINDER_SEND_HOUR_IST` | Hour (0-23) for the in-process timer. Default `9` |

Without `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`, the endpoint
automatically dry-runs.

### External cron (primary trigger)

Render's free plan sleeps when idle, so the in-process timer is only a backup.
Point a cron service (for example cron-job.org, or a Render Cron Job) at:

```bash
curl -X POST "https://<service>.onrender.com/reminders/run" \
  -H "x-reminder-secret: <REMINDER_CRON_SECRET>"
```

- `GET` is accepted as well as `POST`.
- `?dry=1` forces a dry run (`?dry=true` also works).
- `?date=YYYY-MM-DD` targets a specific date instead of tomorrow.
- If `REMINDER_CRON_SECRET` is unset the endpoint returns `503`.
- A wrong or missing `x-reminder-secret` header returns `401`.

### Behaviour

- Sends one message per non-cancelled appointment dated tomorrow in
  Asia/Kolkata.
- Sends at most once: `reminder_log` is unique on `(appointment_id, channel)`,
  so a second run claims nothing and skips.
- Dry-run rows are stored with channel `whatsapp-dry`, which is distinct from
  the real `whatsapp` channel, so a later real send is never blocked.
- Without WhatsApp credentials the endpoint automatically dry-runs.

### Admin force-send

An admin can resend a single appointment on demand:

```bash
curl -X POST "https://<service>.onrender.com/reminders/<appointmentId>/send" \
  -H "Authorization: Bearer <admin token>"
```

This endpoint requires an active admin session (not the cron secret).
