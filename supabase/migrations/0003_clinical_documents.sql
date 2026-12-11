-- Clinical documents: reuse the prescriptions pipeline for case sheets via a kind
-- discriminator, make authoring doctor-only, and keep clinical fields out of reach
-- of non-doctors (reception still edits date/time/fee on the same OPD row).

-- ─────────────────────── Prescription kind ───────────────────────
-- Existing rows backfill to 'prescription' automatically.
alter table prescriptions
  add column kind text not null default 'prescription'
  constraint prescriptions_kind_check check (kind in ('prescription', 'case_sheet'));

-- A visit may legitimately own one of each kind; this is only a lookup index.
create index on prescriptions (source, source_id, kind);

-- Authoring prescriptions and case sheets is doctor-only.
-- Read stays open to all staff; switching it to is_admin() would make clinical
-- documents doctor-only on read as well.
drop policy if exists add on prescriptions;
drop policy if exists change on prescriptions;

create policy add on prescriptions for insert with check (is_admin());
create policy change on prescriptions for update using (is_admin()) with check (is_admin());

-- ───────────────────── OPD clinical guard ────────────────────────
-- True when vitals are SQL null, '{}', or the app's blank object
-- ({bp:'', pulse/temperature/weight/height/spo2:null}).
create function opd_clinical_is_empty(v jsonb) returns boolean
language sql immutable set search_path = public as $$
  select v is null
     or v = '{}'::jsonb
     or (
          coalesce(v ->> 'bp', '') = ''
          and coalesce(v ->> 'pulse', '') = ''
          and coalesce(v ->> 'temperature', '') = ''
          and coalesce(v ->> 'weight', '') = ''
          and coalesce(v ->> 'height', '') = ''
          and coalesce(v ->> 'spo2', '') = ''
        ) $$;

-- Only doctors may write clinical columns. Reception can still create the visit
-- (with empty clinical fields) and later update date/time/fee on the same row.
create function guard_opd_clinical() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.chief_complaint, '') <> ''
       or coalesce(new.diagnosis, '') <> ''
       or coalesce(new.notes, '') <> ''
       or not opd_clinical_is_empty(new.vitals) then
      raise exception 'Only a doctor can record clinical details';
    end if;
    return new;
  end if;

  -- UPDATE: clinical columns must be left exactly as they were.
  if new.chief_complaint is distinct from old.chief_complaint
     or new.diagnosis is distinct from old.diagnosis
     or new.notes is distinct from old.notes
     or new.vitals is distinct from old.vitals then
    raise exception 'Only a doctor can change clinical details';
  end if;

  return new;
end $$;

-- Note: the existing create_opd_bill() after-insert trigger updates bill_id on the
-- same row. That update passes this guard because it never touches clinical columns.
create trigger opd_clinical_guard before insert or update on opd_visits
  for each row execute function guard_opd_clinical();

-- ───────────────────────────── Grants ────────────────────────────
-- New functions default to EXECUTE for PUBLIC; keep them internal only.
revoke execute on function opd_clinical_is_empty(jsonb), guard_opd_clinical()
  from public, anon, authenticated;