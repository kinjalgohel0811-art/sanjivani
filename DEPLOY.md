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
