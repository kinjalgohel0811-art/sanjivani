-- Dummy data for trying out the app: 5 referring doctors, 3 wards with 8 beds, 12 patients,
-- 4 OPD visits, 8 appointments, 2 admissions with bills and payments, certificates and a
-- stock movement. Run once in the SQL Editor (or with psql).
-- Every dummy patient has a mobile number starting 90000001; remove_sample_data.sql deletes them.
set search_path = public;

do $sample$
declare
  boss uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
  v record; p_id text; o_id text; b_id text; adm_id text; due numeric;
begin
  select id into boss from profiles where role = 'admin' and active limit 1;
  if boss is null then raise exception 'Make your login an admin first, then run this again.'; end if;
  if exists (select 1 from patients where mobile like '90000001%') then
    raise exception 'Sample data is already there.';
  end if;
  -- Act as the admin, so the normal billing rules, clinical guard and audit log apply.
  perform set_config('request.jwt.claims', json_build_object('sub', boss)::text, true),
          set_config('request.jwt.claim.sub', boss::text, true);

  insert into referring_doctors (id, name, speciality, mobile, clinic, address) values
    ('D-sample1', 'Dr. Anil Kapadia', 'Neurologist',       '9000000201', 'Kapadia Neuro Clinic',   'Adajan, Surat'),
    ('D-sample2', 'Dr. Meera Nair',   'General Physician', '9000000202', 'Nair Healthcare',        'Vesu, Surat'),
    ('D-sample3', 'Dr. Yusuf Memon',  'General Surgeon',   '9000000203', 'City Surgical Hospital', 'Rander, Surat'),
    ('D-sample4', 'Dr. Hardik Vyas',  'Pulmonologist',     '9000000204', 'Breathe Chest Centre',   'City Light, Surat'),
    ('D-sample5', 'Dr. Ritu Agarwal', 'Orthopaedic',       '9000000205', 'Agarwal Bone & Joint',   'Udhna, Surat')
  on conflict (id) do nothing;

  insert into wards (id, name, type, floor) values
    ('WRD-sample1', 'General Ward',   'General', 'Ground'),
    ('WRD-sample2', 'Private Rooms',  'Private', 'First'),
    ('WRD-sample3', 'Intensive Care', 'ICU',     'First')
  on conflict (id) do nothing;

  insert into beds (id, ward_id, code, daily_charge) values
    ('BED-sample1', 'WRD-sample1', 'GEN-01', 800),
    ('BED-sample2', 'WRD-sample1', 'GEN-02', 800),
    ('BED-sample3', 'WRD-sample1', 'GEN-03', 800),
    ('BED-sample4', 'WRD-sample1', 'GEN-04', 800),
    ('BED-sample5', 'WRD-sample2', 'PVT-01', 1800),
    ('BED-sample6', 'WRD-sample2', 'PVT-02', 1800),
    ('BED-sample7', 'WRD-sample3', 'ICU-01', 4000),
    ('BED-sample8', 'WRD-sample3', 'ICU-02', 4000)
  on conflict (id) do nothing;

  create temp table sample_patients (n int primary key, id text) on commit drop;
  for v in select * from (values
    (1,  'Ramesh Patel',  54, 'Male',   'D-sample1', 'B+',  -40),
    (2,  'Sunita Sharma', 38, 'Female', 'D-sample2', 'O+',  -35),
    (3,  'Imran Shaikh',  29, 'Male',   'D-sample3', 'A+',  -28),
    (4,  'Kavita Desai',  61, 'Female', 'D-sample1', 'AB+', -21),
    (5,  'Mahesh Joshi',  47, 'Male',   'D-sample4', 'B-',  -14),
    (6,  'Priya Mehta',   25, 'Female', 'D-sample2', 'O-',  -9),
    (7,  'Arjun Solanki',  8, 'Male',   null,        'A-',  -6),
    (8,  'Farida Vohra',  52, 'Female', 'D-sample3', 'A+',  -4),
    (9,  'Dinesh Chauhan',66, 'Male',   'D-sample4', 'O+',  -2),
    (10, 'Neha Rana',     33, 'Female', 'D-sample1', 'B+',  -1),
    (11, 'Vikram Gohil',  41, 'Male',   null,        'AB-',  0),
    (12, 'Heena Parmar',  45, 'Female', 'D-sample5', 'O+',   0)
  ) t(n, name, age, gender, ref, blood, ago)
  loop
    insert into patients (name, age, gender, mobile, address, blood_group, referring_doctor_id, registered_on)
    values (v.name, v.age, v.gender, '90000001' || lpad(v.n::text, 2, '0'), 'Surat', v.blood, v.ref, today + v.ago)
    returning id into p_id;
    insert into sample_patients values (v.n, p_id);
  end loop;

  -- OPD visits. The opd_bill trigger creates the bill and its consultation line automatically.
  for v in select * from (values
    (1,   0, time '09:15', 1, 'Completed',      'Fever with cough for 3 days', 'Acute viral pharyngitis', 300),
    (2,   0, time '10:05', 2, 'In Consultation','Recurrent headache',          '',                        300),
    (4,   0, time '10:40', 3, 'Waiting',        'Joint pain in both knees',    '',                        400),
    (7,  -5, time '11:20', 1, 'Completed',      'Loose motions',               'Acute gastroenteritis',   300)
  ) t(n, ago, tm, token, status, complaint, diag, fee)
  loop
    select id into p_id from sample_patients where n = v.n;
    insert into opd_visits (patient_id, doctor_id, date, time, token, status, chief_complaint, diagnosis, consultation_fee)
    values (p_id, boss, today + v.ago, v.tm, v.token, v.status::opd_status, v.complaint, v.diag, v.fee)
    returning id into o_id;
    select id into b_id from bills where source = 'OPD' and source_id = o_id;
    if v.status = 'Completed' then
      insert into payments (bill_id, patient_id, amount, method, reference, date, received_by)
      values (b_id, p_id, v.fee,
              case when v.ago < 0 then 'UPI' else 'Cash' end::pay_method,
              case when v.ago < 0 then 'UPI2049182736' else '' end,
              today + greatest(v.ago, 0), boss);
    end if;
  end loop;

  for v in select * from (values
    (1,   0, time '09:15', 'Completed',       'Fever and cough'),
    (2,   0, time '10:05', 'In Consultation', 'Recurrent headache'),
    (4,   0, time '10:40', 'Arrived',         'Knee pain'),
    (5,   0, time '14:00', 'Booked',          'Breathlessness on exertion'),
    (6,   0, time '15:30', 'Booked',          'Routine check-up'),
    (8,   1, time '10:00', 'Booked',          'Follow-up review'),
    (9,   2, time '11:30', 'Booked',          'Diabetes follow-up'),
    (10, -3, time '12:00', 'Cancelled',       'Not available')
  ) t(n, ago, tm, status, reason)
  loop
    select id into p_id from sample_patients where n = v.n;
    insert into appointments (patient_id, date, time, doctor_id, referring_doctor_id, reason, status, cancelled)
    select p_id, today + v.ago, v.tm, boss, referring_doctor_id, v.reason,
           v.status::appointment_status, v.status = 'Cancelled'
    from patients where id = p_id;
  end loop;

  -- One patient still admitted, one already discharged. The admission_bill trigger creates an
  -- IPD bill; bill_subtotal() adds the room charge from the stay itself.
  for v in select * from (values
    (1, 'BED-sample1', -3, null::int, 'Community acquired pneumonia',          false),
    (9, 'BED-sample5', -6, -4,        'Uncontrolled diabetes with cellulitis', true)
  ) t(n, bed, in_off, out_off, diag, claim)
  loop
    select id into p_id from sample_patients where n = v.n;
    insert into admissions (patient_id, bed_id, doctor_id, admitted_at, discharged_at, diagnosis,
                            daily_charge, status, mediclaim, created_by)
    select p_id, v.bed, boss,
           ((today + v.in_off) + time '10:30') at time zone 'Asia/Kolkata',
           case when v.out_off is null then null
                else ((today + v.out_off) + time '11:00') at time zone 'Asia/Kolkata' end,
           v.diag, b.daily_charge,
           case when v.out_off is null then 'Admitted' else 'Discharged' end::admission_status,
           v.claim, boss
    from beds b where b.id = v.bed
    returning id into adm_id;

    select id into b_id from bills where source = 'IPD' and source_id = adm_id;
    select bill_subtotal(x) into due from bills x where x.id = b_id;
    if due > 0 then
      insert into payments (bill_id, patient_id, amount, method, reference, date, received_by)
      values (b_id, p_id, due, 'Cash', '', today, boss);
    end if;
  end loop;

  insert into certificates (type, patient_id, doctor_id, date, diagnosis, since_days, rest_for)
  select 'treatment', id, boss, today, 'Acute viral pharyngitis', '3 days', '2 days'
  from sample_patients where n = 1;

  insert into certificates (type, patient_id, doctor_id, date, fit_from)
  select 'fitness', id, boss, today, today + 2
  from sample_patients where n = 2;

  insert into prescriptions (source, source_id, patient_id, doctor_id, date, notes, kind)
  select 'OPD', o.id, o.patient_id, boss, o.date, 'Sample prescription for demonstration.', 'prescription'
  from opd_visits o join sample_patients s on s.id = o.patient_id
  where s.n = 1;

  insert into stock_movements (product_id, type, qty, reason, ref_id, at, by)
  select p.id, 'In', 100, 'Opening stock', 'SAMPLE', now() - interval '10 days', boss
  from products p where p.name = 'Paracetamol 500mg' limit 1;
end
$sample$;

select (select count(*) from patients)        as patients,
       (select count(*) from appointments)    as appointments,
       (select count(*) from opd_visits)      as opd_visits,
       (select count(*) from admissions)      as admissions,
       (select count(*) from bills)           as bills,
       (select count(*) from payments)        as payments;
