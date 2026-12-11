-- Deletes the dummy records made by sample_data.sql (patients with mobile 90000001xx).
-- Real patients are not touched. This cannot be undone.
set search_path = public;

do $remove$
declare ids text[];
begin
  select coalesce(array_agg(id), '{}') into ids from patients where mobile like '90000001%';
  delete from payments        where patient_id = any (ids);
  delete from bill_events     where bill_id in (select id from bills where patient_id = any (ids));
  delete from bill_items      where bill_id in (select id from bills where patient_id = any (ids));
  delete from bills           where patient_id = any (ids);
  delete from prescriptions   where patient_id = any (ids);
  delete from certificates    where patient_id = any (ids);
  delete from admissions      where patient_id = any (ids);
  delete from opd_visits      where patient_id = any (ids);
  delete from appointments    where patient_id = any (ids);
  delete from patients        where id = any (ids);
  delete from stock_movements where ref_id = 'SAMPLE';
  delete from beds   where id like 'BED-sample%';
  delete from wards  where id like 'WRD-sample%';
  delete from referring_doctors d where d.id like 'D-sample%'
    and not exists (select 1 from patients p where p.referring_doctor_id = d.id)
    and not exists (select 1 from appointments a where a.referring_doctor_id = d.id);
end
$remove$;
