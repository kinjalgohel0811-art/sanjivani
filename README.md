# HMS — Hospital Management System

Web app for a hospital: OPD, IPD, billing, pharmacy stock and (planned) handwritten prescriptions.
Built with React, TypeScript, Tailwind CSS, React Router and Lucide, bundled by Vite.

## Run

```powershell
npm install
npm run dev
```

`npm run build` type-checks and builds to `dist/`.

## Two modes

- **Demo (current default):** without `.env.local`, sample data is kept in this browser's `localStorage`. Single user; no backend.
- **Supabase + Render:** the store switches to a Supabase backend when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are set. The hospital SQL schema, RLS and triggers are in `supabase/migrations` — run them to enable remote mode (see [supabase/README.md](supabase/README.md)).

## Demo accounts

Use the role buttons on the sign-in screen, or:

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `demo123` | Doctor / Owner (full access) |
| `reception` | `demo123` | Receptionist |

The session is per browser tab, so two tabs can show different roles.

## Modules

| Path | Module |
| --- | --- |
| `src/modules/dashboard` | KPIs, today's appointments & OPD queue |
| `src/modules/patients` | Registration, profile, visit/admission/bill history |
| `src/modules/appointments` | Appointment booking, list & calendar |
| `src/modules/referrals` | Referring doctors (with referral cut) |
| `src/modules/opd` | Outpatient visits, tokens, vitals, diagnosis |
| `src/modules/ipd` | Wards, beds, admissions, discharge |
| `src/modules/billing` | OPD & IPD bills, charges, discount |
| `src/modules/payments` | Cash / UPI / card collections |
| `src/modules/products` | Pharmacy & store stock, stock in/out |
| `src/modules/analytics` | Revenue, occupancy and stock insights |
| `src/modules/staff` | Staff accounts and roles |
| `src/modules/settings` | Hospital profile, fees, permissions, audit |
| `src/modules/prescriptions` | Handwritten prescription: write with a pen/touch, save, export PDF |

## Layout

| Path | Contents |
| --- | --- |
| `src/modules/<name>` | One folder per screen group |
| `src/components` | Shared UI kit and app shell |
| `src/store` | Local data store, business actions, demo + Supabase APIs |
| `src/lib` | Domain calculations, formatting |
| `src/data` | Permissions and sample data |

## Notes

- The Supabase schema (tables, RLS, triggers) and the Render staff server are included; they are only used once `.env.local` is filled in.
- Prescription handwriting is stored as a base64 PNG in the row — for heavy use, move it to Supabase Storage and keep only the URL.
- Invoice, receipt and prescription PDFs are generated in the browser with jsPDF.

## Demo-mode limitations

- No backend. Data lives in the browser's `localStorage` (reset under Settings → Password).
- Sign-in and role restrictions are enforced only in the browser, and passwords are stored in plain text.
  A real deployment needs the Supabase backend before any patient data goes in.