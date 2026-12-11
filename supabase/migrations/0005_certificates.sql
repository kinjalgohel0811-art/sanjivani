-- Certificates: treatment and fitness certificates written by a doctor.
-- Additive; runs after 0004. Adds one enum, one sequence, one table with row
-- level security, explicit grants and an audit trigger. Existing objects are
-- not altered.
--
-- Notes:
--   * serial_no is a generated column (a copy of id); it MUST be omitted on
--     insert and update — Postgres rejects writes to generated columns.
--   * Certificates are doctor-only by design: read, add and change all require
--     is_admin(). There is deliberately no delete policy, so an issued
--     certificate can never be removed through the API.

-- ───────────────────────────── Types ─────────────────────────────
create type certificate_type as enum ('treatment', 'fitness');

-- Readable IDs: CERT-10001, CERT-10002, ...
create sequence certificate_seq start 10001;

-- ───────────────────────────── Table ─────────────────────────────
create table certificates (
  id             text primary key default 'CERT-' || nextval('certificate_seq'),
  type           certificate_type not null,
  patient_id     text not null references patients (id),
  doctor_id      uuid not null references profiles (id),
  date           date not null default (now() at time zone 'Asia/Kolkata')::date,
  serial_no      text generated always as (id) stored,
  diagnosis      text not null default '',
  since_days     text not null default '',
  treatment_from date,
  treatment_to   date,
  rest_for       text not null default '',
  fit_from       date,
  admitted_on    date,
  discharged_on  date,
  created_at     timestamptz not null default now()
);
create index on certificates (patient_id);
create index on certificates (date);
create index on certificates (created_at desc);

-- ─────────────────────── Row level security ──────────────────────
alter table certificates enable row level security;

-- Doctor-only (is_admin() is true only for the admin/doctor role). No delete
-- policy: issued certificates are permanent records.
create policy read   on certificates for select using (is_admin());
create policy add    on certificates for insert with check (is_admin());
create policy change on certificates for update using (is_admin()) with check (is_admin());

-- ───────────────────────────── Grants ────────────────────────────
-- 0001's blanket grants predate this table; mirror the same access here.
grant select, insert, update on certificates to authenticated;
grant usage on sequence certificate_seq to authenticated;

-- ───────────────────────────── Audit ────────────────────────────
create function audit_certificate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform write_audit('Certificate issued',
      format('%s (%s) for %s', new.id, new.type, new.patient_id));
  else
    perform write_audit('Certificate updated',
      format('%s (%s) for %s', new.id, new.type, new.patient_id));
  end if;
  return new;
end $$;

create trigger certificates_audit after insert or update on certificates
  for each row execute function audit_certificate();

-- New functions default to EXECUTE for PUBLIC; keep this one internal only.
revoke execute on function audit_certificate() from public, anon, authenticated;
