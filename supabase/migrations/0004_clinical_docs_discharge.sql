-- Discharge summaries reuse the prescriptions pipeline (strokes + image) via a new
-- kind, and admissions gain a mediclaim flag that prints on the summary. These are
-- additive: 0003 is left untouched, as are its index and row-level policies.

-- ─────────────────────── Prescription kind ───────────────────────
-- 0003 created the named constraint prescriptions_kind_check allowing
-- 'prescription' and 'case_sheet'. Widen it to allow 'discharge_summary'.
alter table prescriptions drop constraint if exists prescriptions_kind_check;
alter table prescriptions
  add constraint prescriptions_kind_check
  check (kind in ('prescription', 'case_sheet', 'discharge_summary'));

-- ─────────────────────── Admission mediclaim ─────────────────────
-- Purely administrative: printed as YES/NO on the discharge summary, never clinical.
alter table admissions add column if not exists mediclaim boolean not null default false;
comment on column admissions.mediclaim is 'Printed as YES/NO on the discharge summary.';
