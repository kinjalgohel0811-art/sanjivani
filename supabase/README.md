# Supabase setup

When `.env.local` holds the Supabase keys, the app signs in with Supabase Auth and reads and writes the database.
Without it, the app runs on sample data in the browser.

## 1. Create the project

Create a project at supabase.com. For patient data, pick the region closest to the hospital.

## 2. Create the database

In the SQL Editor, run these files in order:

1. `migrations/0001_initial_schema.sql` (once, on an empty project)
2. `migrations/0002_app_functions.sql` (once)
3. `migrations/0003_clinical_documents.sql` (once)
4. `migrations/0004_clinical_docs_discharge.sql` (once)
5. `migrations/0005_certificates.sql` (once)
6. `migrations/0006_settings_stamp.sql` (once)
7. `migrations/0007_login_alias.sql` (once)
8. `migrations/0008_reminder_log.sql` (once)
9. `migrations/0009_print_formats.sql` (once)
10. `migrations/0010_billing_referrals.sql` (once)
11. `migrations/0011_change_log.sql` (once)
12. `migrations/0012_follow_up.sql` (once)
13. `migrations/0013_extra_charges.sql` (once)
14. `seed.sql` (optional pharmacy catalogue)

## 3. Create the first admin

1. Authentication > Users > Add user. Enter the owner/doctor's email and a strong password.
2. Run this in the SQL Editor with that email:

```sql
insert into profiles (id, name, email, username, role)
select id, 'Dr. Owner Name', email, 'admin', 'admin' from auth.users where email = 'owner@example.com';
```

Then turn off public sign-ups (Authentication > Sign In / Providers), so only the owner can create accounts.

## 4. Add the keys

Copy `.env.example` to `.env.local` and fill in the Project URL and the anon (publishable) key.
`.env.local` is ignored by git.

## What the database enforces

- Staff must be signed in and active. Access follows the per-role module permissions in Settings.
- Every OPD visit and every admission gets exactly one bill, created automatically.
- Consultation and product lines are charged from the visit/product; only discounts can be edited.
- Payments cannot exceed the outstanding amount, and cannot be edited or deleted.
- Receptionist discounts stay within the configured percent limit.
- Stock `Out` can never take a product below zero; every movement is recorded.
- Certificates are doctor-only (read, add and change) and issued certificates cannot be deleted;
  every issue and update is audited.
- Sensitive changes are written to an audit log that staff cannot edit.

## Adding staff

1. Supabase > Authentication > Users > Add user (email and password).
2. In the app: Staff > Add staff, with the same email.

Passwords are reset in Supabase. Staff can change their own from the profile menu.

## Limits

- Other people's changes appear within about 30 seconds, or when the window is focused.
- The app loads all records the user may see. This is fine for one hospital at first;
  after several thousand visits, load by date range instead.
- Prescription handwriting is stored as a base64 PNG in the row. For heavy use, move it to Supabase Storage and keep only the URL.