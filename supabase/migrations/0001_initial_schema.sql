-- Hospital Management System: schema, access helpers and row level security.
-- Run once on a new Supabase project (SQL Editor, or `supabase db push`).

-- ───────────────────────────── Types ─────────────────────────────
create type staff_role         as enum ('admin', 'receptionist');
create type appointment_status as enum ('Booked', 'Arrived', 'In Consultation', 'Completed', 'Cancelled');
create type ward_type          as enum ('General', 'Private', 'Semi-Private', 'ICU');
create type admission_status   as enum ('Admitted', 'Discharged');
create type opd_status         as enum ('Waiting', 'In Consultation', 'Completed', 'Cancelled');
create type bill_source        as enum ('OPD', 'IPD');
create type bill_item_kind     as enum ('Consultation', 'Room', 'Pharmacy', 'Procedure', 'Other');
create type pay_method         as enum ('Cash', 'UPI', 'Card');
create type product_category   as enum ('Medicine', 'Consumable', 'Surgical', 'Other');
create type movement_type      as enum ('In', 'Out');

-- Readable IDs: PT-1001, AP-2001, OP-3001, IPD-4001, BILL-5001 ...
create sequence patient_seq      start 1001;
create sequence appointment_seq  start 2001;
create sequence opd_seq          start 3001;
create sequence admission_seq    start 4001;
create sequence bill_seq         start 5001;
create sequence payment_seq      start 6001;
create sequence prescription_seq start 7001;
create sequence product_seq      start 8001;
create sequence movement_seq     start 9001;

-- ───────────────────────────── Tables ────────────────────────────
-- Login credentials live in Supabase Auth. No passwords are stored here.
create table profiles (
  id            uuid primary key references auth.users (id) on delete restrict,
  name          text not null,
  mobile        text not null default '',
  email         text not null default '',
  username      text not null unique,
  role          staff_role not null,
  active        boolean not null default true,
  qualification text,
  reg_no        text
);

create table settings (
  id                            int primary key default 1 check (id = 1),
  hospital_name                 text not null default 'City Hospital',
  tagline                       text not null default 'OPD · IPD · Pharmacy',
  logo                          text not null default '',
  address                       text not null default '',
  phone                         text not null default '',
  email                         text not null default '',
  reg_no                        text not null default '',
  invoice_terms                 text not null default '',
  invoice_footer                text not null default '',
  receipt_footer                text not null default '',
  prescription_footer           text not null default '',
  show_signature_line           boolean not null default true,
  registration_fee              numeric(10,2) not null default 0 check (registration_fee >= 0),
  default_consultation_fee      numeric(10,2) not null default 0 check (default_consultation_fee >= 0),
  permissions                   jsonb not null default '{
    "receptionist": ["dashboard","patients","appointments","opd","ipd","referrals","billing","payments","products"]
  }',
  receptionist_can_edit_bills   boolean not null default true,
  receptionist_max_discount_pct numeric(5,2) not null default 10 check (receptionist_max_discount_pct between 0 and 100),
  password_min_length           int not null default 8 check (password_min_length between 6 and 32),
  password_require_number       boolean not null default true
);
insert into settings default values;

create table referring_doctors (
  id         text primary key default 'D-' || substr(gen_random_uuid()::text, 1, 8),
  name       text not null,
  speciality text not null,
  mobile     text not null default '',
  clinic     text not null default '',
  address    text not null default '',
  active     boolean not null default true
);

-- Separate table so only admins can read or change referral cuts.
create table referral_cuts (
  doctor_id   text primary key references referring_doctors (id) on delete cascade,
  type        text not null check (type in ('percent', 'flat')),
  value       numeric(10,2) not null check (value >= 0 and (type <> 'percent' or value <= 100)),
  approved_by uuid not null references profiles (id),
  approved_at timestamptz not null default now()
);

create table patients (
  id                  text primary key default 'PT-' || nextval('patient_seq'),
  name                text not null,
  age                 int not null check (age between 0 and 120),
  dob                 date,
  gender              text not null check (gender in ('Male', 'Female', 'Other')),
  mobile              text not null check (mobile ~ '^[0-9]{10}$'),
  address             text not null default '',
  blood_group         text check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  allergies           text not null default '',
  emergency_contact   text not null default '',
  referring_doctor_id text references referring_doctors (id),
  registered_on       date not null default current_date
);
create index on patients (mobile);

create table appointments (
  id                  text primary key default 'AP-' || nextval('appointment_seq'),
  patient_id          text not null references patients (id),
  date                date not null,
  time                time not null,
  doctor_id           uuid not null references profiles (id),
  referring_doctor_id text references referring_doctors (id),
  reason              text not null default '',
  notes               text not null default '',
  status              appointment_status not null default 'Booked',
  cancelled           boolean not null default false
);
create index on appointments (date);
create index on appointments (patient_id);

create table wards (
  id     text primary key default 'WRD-' || substr(gen_random_uuid()::text, 1, 8),
  name   text not null,
  type   ward_type not null,
  floor  text not null default '',
  active boolean not null default true
);

create table beds (
  id           text primary key default 'BED-' || substr(gen_random_uuid()::text, 1, 8),
  ward_id      text not null references wards (id) on delete cascade,
  code         text not null,
  daily_charge numeric(10,2) not null check (daily_charge >= 0),
  active       boolean not null default true
);
create index on beds (ward_id);

create table admissions (
  id            text primary key default 'IPD-' || nextval('admission_seq'),
  patient_id    text not null references patients (id),
  bed_id        text not null references beds (id),
  doctor_id     uuid not null references profiles (id),
  admitted_at   timestamptz not null default now(),
  discharged_at timestamptz,
  diagnosis     text not null default '',
  notes         text not null default '',
  daily_charge  numeric(10,2) not null check (daily_charge >= 0),
  status        admission_status not null default 'Admitted',
  created_by    uuid references profiles (id)
);
create index on admissions (patient_id);
create index on admissions (bed_id);

create table opd_visits (
  id               text primary key default 'OP-' || nextval('opd_seq'),
  patient_id       text not null references patients (id),
  doctor_id        uuid not null references profiles (id),
  appointment_id   text references appointments (id),
  date             date not null default current_date,
  time             time not null default '09:00',
  token            int not null check (token > 0),
  status           opd_status not null default 'Waiting',
  chief_complaint  text not null default '',
  vitals           jsonb not null default '{"bp":"","pulse":null,"temperature":null,"weight":null,"height":null,"spo2":null}',
  diagnosis        text not null default '',
  notes            text not null default '',
  consultation_fee numeric(10,2) not null default 0 check (consultation_fee >= 0),
  bill_id          text
);
create index on opd_visits (date);
create index on opd_visits (patient_id);

create table bills (
  id              text primary key default 'BILL-' || nextval('bill_seq'),
  source          bill_source not null,
  source_id       text not null,
  patient_id      text not null references patients (id),
  date            date not null default current_date,
  discount        numeric(10,2) not null default 0 check (discount >= 0),
  discount_reason text not null default '',
  created_by      uuid references profiles (id),
  unique (source, source_id),
  check (discount = 0 or discount_reason <> '')
);
create index on bills (patient_id);

create table bill_items (
  id          uuid primary key default gen_random_uuid(),
  bill_id     text not null references bills (id) on delete cascade,
  kind        bill_item_kind not null default 'Other',
  description text not null,
  qty         numeric(10,2) not null check (qty > 0),
  rate        numeric(10,2) not null check (rate >= 0),
  product_id  text
);
create index on bill_items (bill_id);

create table bill_events (
  id      bigint generated always as identity primary key,
  bill_id text not null references bills (id) on delete cascade,
  at      timestamptz not null default now(),
  by      uuid references profiles (id),
  note    text not null
);

create table payments (
  id          text primary key default 'PAY-' || nextval('payment_seq'),
  bill_id     text not null references bills (id),
  patient_id  text not null references patients (id),
  amount      numeric(10,2) not null check (amount > 0),
  method      pay_method not null,
  reference   text not null default '',
  date        date not null default current_date,
  received_by uuid not null references profiles (id),
  check (method <> 'UPI' or reference <> '')
);
create index on payments (date);
create index on payments (bill_id);

create table products (
  id             text primary key default 'PRD-' || nextval('product_seq'),
  name           text not null unique,
  category       product_category not null default 'Other',
  unit           text not null default 'Piece',
  price          numeric(10,2) not null default 0 check (price >= 0),
  cost           numeric(10,2) not null default 0 check (cost >= 0),
  stock_qty      numeric(10,2) not null default 0 check (stock_qty >= 0),
  reorder_level  numeric(10,2) not null default 0 check (reorder_level >= 0),
  active         boolean not null default true
);

alter table bill_items add constraint bill_items_product_fk
  foreign key (product_id) references products (id);

create table stock_movements (
  id         text primary key default 'MV-' || nextval('movement_seq'),
  product_id text not null references products (id),
  type       movement_type not null,
  qty        numeric(10,2) not null check (qty > 0),
  reason     text not null default '',
  ref_id     text,
  at         timestamptz not null default now(),
  by         uuid references profiles (id)
);
create index on stock_movements (product_id);

create table prescriptions (
  id          text primary key default 'RX-' || nextval('prescription_seq'),
  source      bill_source not null,
  source_id   text not null,
  patient_id  text not null references patients (id),
  doctor_id   uuid not null references profiles (id),
  date        date not null default current_date,
  strokes     jsonb not null default '[]',
  image       text not null default '',
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on prescriptions (patient_id);

create table audit_log (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  user_id uuid,
  action  text not null,
  detail  text not null
);

-- ───────────────────────── Access helpers ────────────────────────
create function my_role() returns staff_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and active $$;

create function is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select my_role() is not null $$;

create function is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(my_role() = 'admin', false) $$;

create function has_module(m text) returns boolean
language sql stable security definer set search_path = public as
$$ select is_admin() or coalesce(
     (select s.permissions -> my_role()::text ? m from settings s where s.id = 1), false) $$;

create function front_desk() returns boolean
language sql stable security definer set search_path = public as
$$ select has_module('patients') or has_module('appointments') or has_module('opd') or has_module('ipd')
       or has_module('billing') or has_module('payments') or has_module('analytics') or has_module('products') $$;

-- ─────────────────────── Row level security ──────────────────────
alter table profiles         enable row level security;
alter table settings         enable row level security;
alter table referring_doctors enable row level security;
alter table referral_cuts    enable row level security;
alter table patients         enable row level security;
alter table appointments     enable row level security;
alter table wards            enable row level security;
alter table beds             enable row level security;
alter table admissions       enable row level security;
alter table opd_visits       enable row level security;
alter table bills            enable row level security;
alter table bill_items       enable row level security;
alter table bill_events      enable row level security;
alter table payments         enable row level security;
alter table products         enable row level security;
alter table stock_movements  enable row level security;
alter table prescriptions    enable row level security;
alter table audit_log        enable row level security;

create policy read   on profiles for select using (is_staff() or id = auth.uid());
create policy manage on profiles for all    using (is_admin()) with check (is_admin());

create policy read   on settings for select using (is_staff());
create policy change on settings for update using (is_admin()) with check (is_admin());

create policy read   on referring_doctors for select using (is_staff());
create policy manage on referring_doctors for all    using (has_module('referrals')) with check (has_module('referrals'));

create policy manage on referral_cuts for all using (is_admin()) with check (is_admin() and approved_by = auth.uid());

create policy read   on patients for select using (is_staff());
create policy add    on patients for insert with check (has_module('patients') or has_module('appointments') or has_module('opd') or has_module('ipd'));
create policy change on patients for update using (has_module('patients') or has_module('appointments') or has_module('opd') or has_module('ipd'));

create policy read   on appointments for select using (is_staff());
create policy add    on appointments for insert with check (has_module('appointments'));
create policy change on appointments for update using (has_module('appointments'));

create policy read   on wards for select using (is_staff());
create policy manage on wards for all    using (has_module('ipd')) with check (has_module('ipd'));
create policy read   on beds for select using (is_staff());
create policy manage on beds for all     using (has_module('ipd')) with check (has_module('ipd'));

create policy read   on admissions for select using (is_staff());
create policy add    on admissions for insert with check (has_module('ipd'));
create policy change on admissions for update using (has_module('ipd'));

create policy read   on opd_visits for select using (is_staff());
create policy add    on opd_visits for insert with check (has_module('opd'));
create policy change on opd_visits for update using (has_module('opd'));

create policy read   on bills for select using (front_desk());
create policy change on bills for update using (has_module('billing'));

create policy read   on bill_items for select using (front_desk());
create policy add    on bill_items for insert with check (has_module('billing'));
create policy remove on bill_items for delete using (has_module('billing'));

create policy read   on bill_events for select using (front_desk());

create policy read on payments for select using (front_desk());
create policy add  on payments for insert with check (has_module('payments'));

create policy read   on products for select using (is_staff());
create policy manage on products for all    using (has_module('products')) with check (has_module('products'));

create policy read on stock_movements for select using (is_staff());
create policy add  on stock_movements for insert with check (has_module('products'));

create policy read   on prescriptions for select using (is_staff());
create policy add    on prescriptions for insert with check (has_module('opd') or has_module('ipd'));
create policy change on prescriptions for update using (has_module('opd') or has_module('ipd'));

create policy read on audit_log for select using (is_admin());

-- ───────────────────────────── Grants ────────────────────────────
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
revoke insert, update, delete on audit_log, bill_events from authenticated;
grant execute on function my_role(), is_staff(), is_admin(), has_module(text), front_desk() to authenticated;