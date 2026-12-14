-- ================================================================
-- Hospital Management System: complete schema for a BRAND-NEW
-- empty Supabase project.
--
-- Paste this whole file into the Supabase SQL Editor and run it
-- once. It applies migrations 0001 through 0006 in order.
--
-- After it, the optional seed.sql (pharmacy catalogue) may be run.
-- Then create the first admin using the template at the bottom.
-- ================================================================

-- ========== FILE: 0001_initial_schema.sql ==========
-- Hospital Management System: schema, access helpers and row level security.
-- Run once on a new Supabase project (SQL Editor, or `supabase db push`).

-- ----------------------------- Types -----------------------------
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

-- ----------------------------- Tables ----------------------------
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
  tagline                       text not null default 'OPD | IPD | Pharmacy',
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

-- ------------------------- Access helpers ------------------------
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

-- ----------------------- Row level security ----------------------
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

-- ----------------------------- Grants ----------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
revoke insert, update, delete on audit_log, bill_events from authenticated;
grant execute on function my_role(), is_staff(), is_admin(), has_module(text), front_desk() to authenticated;

-- ========== FILE: 0002_app_functions.sql ==========
-- Hospital app functions: automatic bills, payment/stock guards, audit and staff linking.

-- Dates follow Indian time, not the server's UTC.
alter table patients      alter column registered_on set default (now() at time zone 'Asia/Kolkata')::date;
alter table appointments  alter column date          set default (now() at time zone 'Asia/Kolkata')::date;
alter table opd_visits    alter column date          set default (now() at time zone 'Asia/Kolkata')::date;
alter table bills         alter column date          set default (now() at time zone 'Asia/Kolkata')::date;
alter table payments      alter column date          set default (now() at time zone 'Asia/Kolkata')::date;
alter table prescriptions alter column date          set default (now() at time zone 'Asia/Kolkata')::date;

create function write_audit(action text, detail text) returns void
language sql security definer set search_path = public as
$$ insert into audit_log (user_id, action, detail) values (auth.uid(), action, detail) $$;

-- Inclusive calendar days from admission to discharge (or today). Freezes once discharged.
create function admission_days(a admissions) returns int
language sql stable as
$$ select greatest(1, (coalesce(a.discharged_at::date, (now() at time zone 'Asia/Kolkata')::date) - a.admitted_at::date) + 1) $$;

-- Line items + accrued room charge for an IPD stay.
create function bill_subtotal(b bills) returns numeric
language sql stable security definer set search_path = public as
$$ select coalesce((select sum(qty * rate) from bill_items where bill_id = b.id), 0)
       + case when b.source = 'IPD'
              then coalesce((select admission_days(a) * a.daily_charge from admissions a where a.id = b.source_id), 0)
              else 0 end $$;

-- Every OPD visit opens its own consultation bill.
create function create_opd_bill() returns trigger
language plpgsql security definer set search_path = public as $$
declare b text;
begin
  insert into bills (source, source_id, patient_id, date, created_by)
  values ('OPD', new.id, new.patient_id, new.date, auth.uid()) returning id into b;
  insert into bill_items (bill_id, kind, description, qty, rate)
  values (b, 'Consultation', 'Consultation fee', 1, new.consultation_fee);
  insert into bill_events (bill_id, by, note) values (b, auth.uid(), 'Bill created');
  update opd_visits set bill_id = b where id = new.id;
  return new;
end $$;
create trigger opd_bill after insert on opd_visits
  for each row execute function create_opd_bill();

-- Every admission opens an IPD bill; room charges accrue on it.
create function create_admission_bill() returns trigger
language plpgsql security definer set search_path = public as $$
declare b text;
begin
  insert into bills (source, source_id, patient_id, date, created_by)
  values ('IPD', new.id, new.patient_id, new.admitted_at::date, auth.uid()) returning id into b;
  insert into bill_events (bill_id, by, note) values (b, auth.uid(), 'Bill created');
  return new;
end $$;
create trigger admission_bill after insert on admissions
  for each row execute function create_admission_bill();

-- Keep the consultation line in step with the visit fee.
create function sync_opd_fee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.consultation_fee is distinct from old.consultation_fee and new.bill_id is not null then
    update bill_items set rate = new.consultation_fee where bill_id = new.bill_id and kind = 'Consultation';
  end if;
  return new;
end $$;
create trigger opd_fee after update of consultation_fee on opd_visits
  for each row execute function sync_opd_fee();

-- Cancelling a visit cancels the appointment it came from.
create function sync_opd_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'Cancelled' and old.status <> 'Cancelled' and new.appointment_id is not null then
    update appointments set status = 'Cancelled', cancelled = true where id = new.appointment_id;
  end if;
  return new;
end $$;
create trigger opd_cancel after update of status on opd_visits
  for each row execute function sync_opd_cancel();

-- No overpayment, even when two people collect against one bill at the same moment.
create function guard_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bills; due numeric;
begin
  select * into b from bills where id = new.bill_id for update;
  if b.id is null then raise exception 'That bill no longer exists'; end if;
  due := bill_subtotal(b) - b.discount - coalesce((select sum(amount) from payments where bill_id = b.id), 0);
  if new.amount > due then raise exception 'Payment exceeds the outstanding amount (%)', due; end if;
  new.patient_id := b.patient_id;
  if not is_admin() then new.received_by := auth.uid(); end if;
  insert into bill_events (bill_id, by, note)
  values (b.id, auth.uid(), format('%s payment %s (%s)', new.method, new.amount, new.id));
  return new;
end $$;
create trigger payments_guard before insert on payments
  for each row execute function guard_payment();

-- Discounts cannot exceed the unpaid amount, and receptionists have a percent limit.
create function guard_bill() returns trigger
language plpgsql security definer set search_path = public as $$
declare s settings; subtotal numeric; received numeric;
begin
  if (new.source, new.source_id, new.patient_id, new.date)
     is distinct from (old.source, old.source_id, old.patient_id, old.date) then
    raise exception 'Only the discount can be changed on a bill';
  end if;
  select * into s from settings where id = 1;
  subtotal := bill_subtotal(new);
  select coalesce(sum(amount), 0) into received from payments where bill_id = old.id;
  if not is_admin() then
    if not s.receptionist_can_edit_bills then raise exception 'You are not allowed to edit bills'; end if;
    if new.discount > subtotal * s.receptionist_max_discount_pct / 100 then
      raise exception 'Discount is above your limit';
    end if;
  end if;
  if new.discount > subtotal - received then raise exception 'Discount exceeds the unpaid amount'; end if;
  insert into bill_events (bill_id, by, note)
  values (old.id, auth.uid(), format('Discount changed from %s to %s', old.discount, new.discount));
  perform write_audit('Bill discount', format('%s: %s to %s', old.id, old.discount, new.discount));
  return new;
end $$;
create trigger bills_guard before update on bills
  for each row execute function guard_bill();

-- Stock in/out with a movement record. An Out can never take the stock below zero.
create function adjust_stock(p_product_id text, p_type movement_type, p_qty numeric, p_reason text, p_ref text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p products;
begin
  if not has_module('products') then raise exception 'You are not allowed to change stock'; end if;
  if p_qty <= 0 then raise exception 'Quantity must be greater than zero'; end if;
  select * into p from products where id = p_product_id for update;
  if p.id is null then raise exception 'Product not found'; end if;
  if p_type = 'Out' and p_qty > p.stock_qty then raise exception 'Only % in stock', p.stock_qty; end if;
  update products set stock_qty = stock_qty + case when p_type = 'In' then p_qty else -p_qty end where id = p_product_id;
  insert into stock_movements (product_id, type, qty, reason, ref_id, by)
  values (p_product_id, p_type, p_qty, p_reason, p_ref, auth.uid());
  perform write_audit('Stock ' || lower(p_type::text), format('%s: %s - %s', p.name, p_qty, p_reason));
end $$;

-- Links a login (created in Supabase under Authentication > Users) to a staff record.
create function add_staff(p_email text, p_name text, p_mobile text, p_username text, p_role staff_role,
                          p_qualification text, p_reg_no text)
returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if not is_admin() then raise exception 'Only an admin can add staff'; end if;
  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then
    raise exception 'No login exists for this email. Create it first in Supabase under Authentication > Users.';
  end if;
  if exists (select 1 from profiles where id = u) then raise exception 'This email is already a staff account'; end if;
  insert into profiles (id, name, mobile, email, username, role, qualification, reg_no)
  values (u, p_name, p_mobile, lower(trim(p_email)), p_username, p_role, p_qualification, p_reg_no);
  return u;
end $$;

create function audit_changes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  case tg_table_name
    when 'profiles' then
      if tg_op = 'INSERT' then
        perform write_audit('Staff added', format('%s (%s)', new.username, new.role));
      else
        if new.role <> old.role then perform write_audit('Role changed', format('%s: %s to %s', new.username, old.role, new.role)); end if;
        if new.active <> old.active then
          perform write_audit(case when new.active then 'Staff activated' else 'Staff deactivated' end, new.username);
        end if;
      end if;
    when 'settings' then
      perform write_audit('Settings changed', 'Hospital settings updated');
    when 'products' then
      if tg_op = 'INSERT' then
        perform write_audit('Product added', new.name);
      elsif new.price <> old.price then
        perform write_audit('Price changed', format('%s: %s to %s', new.name, old.price, new.price));
      end if;
    when 'referral_cuts' then
      perform write_audit('Referral cut', format('%s set to %s', new.doctor_id, new.value));
  end case;
  return new;
end $$;
create trigger profiles_audit after insert or update on profiles for each row execute function audit_changes();
create trigger settings_audit after update on settings for each row execute function audit_changes();
create trigger products_audit after insert or update on products for each row execute function audit_changes();
create trigger cuts_audit after insert or update on referral_cuts for each row execute function audit_changes();

revoke execute on function write_audit(text, text), create_opd_bill(), create_admission_bill(), sync_opd_fee(),
  sync_opd_cancel(), guard_payment(), guard_bill(), audit_changes(), admission_days(admissions), bill_subtotal(bills)
  from public, anon, authenticated;
grant execute on function add_staff(text, text, text, text, staff_role, text, text),
  adjust_stock(text, movement_type, numeric, text, text) to authenticated;

-- ========== FILE: 0003_clinical_documents.sql ==========
-- Clinical documents: reuse the prescriptions pipeline for case sheets via a kind
-- discriminator, make authoring doctor-only, and keep clinical fields out of reach
-- of non-doctors (reception still edits date/time/fee on the same OPD row).

-- ----------------------- Prescription kind -----------------------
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

-- --------------------- OPD clinical guard ------------------------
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

-- ----------------------------- Grants ----------------------------
-- New functions default to EXECUTE for PUBLIC; keep them internal only.
revoke execute on function opd_clinical_is_empty(jsonb), guard_opd_clinical()
  from public, anon, authenticated;

-- ========== FILE: 0004_clinical_docs_discharge.sql ==========
-- Discharge summaries reuse the prescriptions pipeline (strokes + image) via a new
-- kind, and admissions gain a mediclaim flag that prints on the summary. These are
-- additive: 0003 is left untouched, as are its index and row-level policies.

-- ----------------------- Prescription kind -----------------------
-- 0003 created the named constraint prescriptions_kind_check allowing
-- 'prescription' and 'case_sheet'. Widen it to allow 'discharge_summary'.
alter table prescriptions drop constraint if exists prescriptions_kind_check;
alter table prescriptions
  add constraint prescriptions_kind_check
  check (kind in ('prescription', 'case_sheet', 'discharge_summary'));

-- ----------------------- Admission mediclaim ---------------------
-- Purely administrative: printed as YES/NO on the discharge summary, never clinical.
alter table admissions add column if not exists mediclaim boolean not null default false;
comment on column admissions.mediclaim is 'Printed as YES/NO on the discharge summary.';

-- ========== FILE: 0005_certificates.sql ==========
-- Certificates: treatment and fitness certificates written by a doctor.
-- Additive; runs after 0004. Adds one enum, one sequence, one table with row
-- level security, explicit grants and an audit trigger. Existing objects are
-- not altered.
--
-- Notes:
--   * serial_no is a generated column (a copy of id); it MUST be omitted on
--     insert and update - Postgres rejects writes to generated columns.
--   * Certificates are doctor-only by design: read, add and change all require
--     is_admin(). There is deliberately no delete policy, so an issued
--     certificate can never be removed through the API.

-- ----------------------------- Types -----------------------------
create type certificate_type as enum ('treatment', 'fitness');

-- Readable IDs: CERT-10001, CERT-10002, ...
create sequence certificate_seq start 10001;

-- ----------------------------- Table -----------------------------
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

-- ----------------------- Row level security ----------------------
alter table certificates enable row level security;

-- Doctor-only (is_admin() is true only for the admin/doctor role). No delete
-- policy: issued certificates are permanent records.
create policy read   on certificates for select using (is_admin());
create policy add    on certificates for insert with check (is_admin());
create policy change on certificates for update using (is_admin()) with check (is_admin());

-- ----------------------------- Grants ----------------------------
-- 0001's blanket grants predate this table; mirror the same access here.
grant select, insert, update on certificates to authenticated;
grant usage on sequence certificate_seq to authenticated;

-- ----------------------------- Audit ----------------------------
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

-- ========== FILE: 0006_settings_stamp.sql ==========
-- Settings: an uploaded doctor's stamp, printed on non-blank certificates.
-- Additive; runs after 0005. Existing rows get an empty stamp.
alter table settings add column if not exists stamp text not null default '';

-- ---------- First admin (edit the email, then uncomment and run) ----------
-- insert into profiles (id, name, email, username, role)
-- select id, 'Dr. Owner Name', email, 'admin', 'admin'
-- from auth.users where email = 'owner@example.com';

-- ========== FILE: 0007_login_alias.sql ==========
-- Username login: staff may sign in with their username instead of the email behind it.
-- Security definer so an anonymous visitor can resolve the login email; only the
-- active account's email is returned.
create or replace function login_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select email from profiles
  where lower(username) = lower(btrim(p_username)) and active
  limit 1
$$;
grant execute on function login_email(text) to anon, authenticated;

-- ========== FILE: 0008_reminder_log.sql ==========
set search_path = public;
create table if not exists reminder_log (
  id                  bigint generated always as identity primary key,
  appointment_id      text not null references appointments (id) on delete cascade,
  patient_id          text not null references patients (id),
  channel             text not null default 'whatsapp',
  template_name       text not null,
  to_number           text not null,
  status              text not null check (status in ('pending','sent','failed','skipped','dry_run')),
  provider_message_id text,
  error               text,
  attempts            int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (appointment_id, channel)
);
create index if not exists reminder_log_status_created_idx on reminder_log (status, created_at);
alter table reminder_log enable row level security;
grant select, insert, update on reminder_log to service_role;
revoke all on reminder_log from anon, authenticated;

-- ========== FILE: 0009_print_formats.sql ==========
-- Print formats: letterhead image, extra header/footer text for printed
-- documents, and a remarks line on certificates.
-- Additive; runs after 0008. Existing rows get empty values.
alter table settings add column if not exists letterhead      text not null default '';
alter table settings add column if not exists mobile          text not null default '';
alter table settings add column if not exists header_doctor   text not null default '';
alter table settings add column if not exists emergency_line  text not null default '';
alter table settings add column if not exists departments     text not null default '';
alter table settings add column if not exists discharge_notes text not null default '';
alter table certificates add column if not exists remarks     text not null default '';

-- ========== FILE: 0010_billing_referrals.sql ==========
-- Billing fixes and referring-doctor shares: stock is taken when medicines are billed,
-- refunds and cancelled payments, room rates kept per day, and doctor payouts.
-- Runs after 0009. Existing data is kept.

alter table bill_items add column if not exists stock_taken  boolean not null default false;
alter table admissions add column if not exists past_charges jsonb not null default '[]';

-- A refund or a cancelled payment is a negative entry next to the original.
alter table payments add column if not exists note       text not null default '';
alter table payments add column if not exists reverses   text references payments (id);
alter table payments add column if not exists bill_total numeric(12,2);
alter table payments drop constraint if exists payments_amount_check;
alter table payments add constraint payments_amount_check check (amount <> 0);
create unique index if not exists payments_reverses_once on payments (reverses) where reverses is not null;

-- ----------------------- Room charges ----------------------------
-- Each day is charged at the rate that applied on it.
create or replace function bill_subtotal(b bills) returns numeric
language sql stable security definer set search_path = public as
$$ select coalesce((select sum(qty * rate) from bill_items where bill_id = b.id), 0)
       + case when b.source = 'IPD' then coalesce((
           select sum(coalesce(
                    (select (s->>'rate')::numeric from jsonb_array_elements(a.past_charges) s
                      where (s->>'until')::date > a.admitted_at::date + n
                      order by (s->>'until')::date limit 1),
                    a.daily_charge))
             from admissions a, generate_series(0, admission_days(a) - 1) n
            where a.id = b.source_id), 0)
         else 0 end $$;

create or replace function keep_past_charges() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if new.daily_charge is distinct from old.daily_charge and old.status = 'Admitted' and d > old.admitted_at::date
     and not exists (select 1 from jsonb_array_elements(old.past_charges) s where (s->>'until')::date = d) then
    new.past_charges := old.past_charges || jsonb_build_object('until', d, 'rate', old.daily_charge);
  else
    new.past_charges := old.past_charges;
  end if;
  return new;
end $$;
drop trigger if exists admissions_charges on admissions;
create trigger admissions_charges before update on admissions
  for each row execute function keep_past_charges();

-- ----------------------- Stock on billing ------------------------
create or replace function bill_cancelled(b bills) returns boolean
language sql stable security definer set search_path = public as
$$ select b.source = 'OPD' and exists (select 1 from opd_visits v where v.id = b.source_id and v.status = 'Cancelled') $$;

create or replace function take_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bills; p products;
begin
  select * into b from bills where id = new.bill_id;
  if bill_cancelled(b) then raise exception 'This visit was cancelled, so nothing can be added to its bill'; end if;
  new.stock_taken := false;
  if new.product_id is not null then
    select * into p from products where id = new.product_id for update;
    if new.qty > p.stock_qty then raise exception 'Only % % of % in stock', p.stock_qty, p.unit, p.name; end if;
    update products set stock_qty = stock_qty - new.qty where id = p.id;
    insert into stock_movements (product_id, type, qty, reason, ref_id, by)
    values (p.id, 'Out', new.qty, 'Billed on ' || new.bill_id, new.bill_id, auth.uid());
    new.stock_taken := true;
  end if;
  return new;
end $$;
drop trigger if exists bill_items_take_stock on bill_items;
create trigger bill_items_take_stock before insert on bill_items
  for each row execute function take_stock();

create or replace function return_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.stock_taken and old.product_id is not null then
    update products set stock_qty = stock_qty + old.qty where id = old.product_id;
    insert into stock_movements (product_id, type, qty, reason, ref_id, by)
    values (old.product_id, 'In', old.qty, 'Removed from ' || old.bill_id, old.bill_id, auth.uid());
  end if;
  return old;
end $$;
drop trigger if exists bill_items_return_stock on bill_items;
create trigger bill_items_return_stock after delete on bill_items
  for each row execute function return_stock();

-- ----------------------- Payments and refunds --------------------
create or replace function guard_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bills; o payments; total numeric; received numeric;
begin
  select * into b from bills where id = new.bill_id for update;
  if b.id is null then raise exception 'That bill no longer exists'; end if;
  total := case when bill_cancelled(b) then 0 else greatest(bill_subtotal(b) - b.discount, 0) end;
  select coalesce(sum(amount), 0) into received from payments where bill_id = b.id;

  if new.amount > 0 then
    if new.reverses is not null then raise exception 'A cancellation must be a negative amount'; end if;
    if new.amount > total - received then raise exception 'Payment exceeds the outstanding amount (%)', total - received; end if;
    if not is_admin() then new.received_by := auth.uid(); end if;
  else
    if not is_admin() then raise exception 'Only an admin can return money or cancel a payment'; end if;
    if new.note = '' then raise exception 'Give a reason'; end if;
    if new.reverses is null then
      if -new.amount > received - total then raise exception 'Only the overpaid amount can be refunded'; end if;
    else
      select * into o from payments where id = new.reverses;
      if o.id is null or o.bill_id <> new.bill_id or o.amount <= 0 or new.amount <> -o.amount then
        raise exception 'Only a received payment can be cancelled';
      end if;
      if received < o.amount then raise exception 'Part of this money has already been refunded'; end if;
    end if;
  end if;

  new.patient_id := b.patient_id;
  new.bill_total := total;
  insert into bill_events (bill_id, by, note)
  values (b.id, auth.uid(), case
    when new.reverses is not null then format('Cancelled %s %s (%s): %s', new.reverses, -new.amount, new.id, new.note)
    when new.amount < 0 then format('%s refund %s (%s): %s', new.method, -new.amount, new.id, new.note)
    else format('%s payment %s (%s)', new.method, new.amount, new.id) end);
  return new;
end $$;

-- ----------------------- Referring doctor share ------------------
alter table referral_cuts add column if not exists percent numeric(5,2)  not null default 0 check (percent between 0 and 100);
alter table referral_cuts add column if not exists flat    numeric(10,2) not null default 0 check (flat >= 0);
alter table referral_cuts add column if not exists past    jsonb         not null default '[]';
update referral_cuts set percent = value where type = 'percent' and percent = 0;
update referral_cuts set flat    = value where type = 'flat'    and flat = 0;
alter table referral_cuts alter column type  drop not null;
alter table referral_cuts alter column value drop not null;

-- Bills before today keep the rate that applied to them.
create or replace function keep_past_cuts() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Kolkata')::date;
begin
  new.past := old.past;
  if (new.percent, new.flat) is distinct from (old.percent, old.flat)
     and not exists (select 1 from jsonb_array_elements(old.past) s where (s->>'until')::date = d) then
    new.past := old.past || jsonb_build_object('until', d, 'percent', old.percent, 'flat', old.flat);
  end if;
  return new;
end $$;
drop trigger if exists cuts_history on referral_cuts;
create trigger cuts_history before update on referral_cuts
  for each row execute function keep_past_cuts();

create or replace function audit_cut() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform write_audit('Referral cut', format('%s: set to %s%% + %s per bill', new.doctor_id, new.percent, new.flat));
  return new;
end $$;
drop trigger if exists cuts_audit on referral_cuts;
create trigger cuts_audit after insert or update on referral_cuts
  for each row execute function audit_cut();

create table if not exists referral_payouts (
  id          text primary key default 'RP-' || substr(gen_random_uuid()::text, 1, 8),
  doctor_id   text not null references referring_doctors (id),
  amount      numeric(10,2) not null check (amount > 0),
  method      pay_method not null,
  note        text not null default '',
  date        date not null default (now() at time zone 'Asia/Kolkata')::date,
  recorded_by uuid not null references profiles (id)
);
create index if not exists referral_payouts_doctor on referral_payouts (doctor_id);
alter table referral_payouts enable row level security;
drop policy if exists read on referral_payouts;
drop policy if exists add on referral_payouts;
create policy read on referral_payouts for select using (is_admin());
create policy add  on referral_payouts for insert with check (is_admin() and recorded_by = auth.uid());
revoke all on referral_payouts from anon, authenticated;
grant select, insert on referral_payouts to authenticated;

create or replace function audit_payout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform write_audit('Referral payout', format('%s: %s given', new.doctor_id, new.amount));
  return new;
end $$;
drop trigger if exists payouts_audit on referral_payouts;
create trigger payouts_audit after insert on referral_payouts
  for each row execute function audit_payout();

revoke execute on function keep_past_charges(), bill_cancelled(bills), take_stock(), return_stock(),
  keep_past_cuts(), audit_cut(), audit_payout() from public, anon, authenticated;

-- ========== FILE: 0011_change_log.sql ==========
-- Low egress: a small list of which rows changed, so screens download only those rows
-- instead of every table again. Runs after 0010. Existing data is not touched.
set search_path = public;

create table if not exists change_log (
  seq    bigint generated always as identity primary key,
  tbl    text not null,
  row_id text not null,
  at     timestamptz not null default now()
);
alter table change_log enable row level security;
drop policy if exists read on change_log;
create policy read on change_log for select using (is_staff());
revoke all on change_log from anon, authenticated;
grant select on change_log to authenticated;

-- The trigger argument is the table's key column.
create or replace function log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare n bigint; r jsonb;
begin
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  insert into change_log (tbl, row_id) values (tg_table_name, r ->> tg_argv[0]) returning seq into n;
  -- Keep a month; a screen with an older copy reloads in full.
  if n % 500 = 0 then delete from change_log where at < now() - interval '30 days'; end if;
  return null;
end $$;
revoke execute on function log_change() from public, anon, authenticated;

do $$
declare t text; k text;
begin
  foreach t in array array[
    'profiles', 'settings', 'referring_doctors', 'referral_cuts', 'referral_payouts', 'patients', 'appointments',
    'wards', 'beds', 'admissions', 'opd_visits', 'bills', 'bill_items', 'bill_events', 'payments', 'products',
    'stock_movements', 'prescriptions', 'certificates', 'audit_log'
  ] loop
    k := case when t = 'referral_cuts' then 'doctor_id' else 'id' end;
    execute format('drop trigger if exists log_change on public.%I', t);
    execute format('create trigger log_change after insert or update or delete on public.%I for each row execute function public.log_change(%L)', t, k);
    -- Live updates now come from change_log alone, so whole rows are no longer broadcast.
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'change_log') then
    alter publication supabase_realtime add table public.change_log;
  end if;
end $$;

-- ========== FILE: 0012_follow_up.sql ==========
-- Next follow-up date on OPD visits and admissions, and a log of the WhatsApp reminders
-- sent for them. Runs after 0011. Existing data is not touched.
set search_path = public;

alter table opd_visits add column if not exists follow_up date;
alter table admissions add column if not exists follow_up date;
create index if not exists opd_visits_follow_up_idx on opd_visits (follow_up) where follow_up is not null;
create index if not exists admissions_follow_up_idx on admissions (follow_up) where follow_up is not null;

-- One row per message, so a reminder is sent once. A changed date gets a new reminder.
create table if not exists followup_log (
  id                  bigint generated always as identity primary key,
  source_id           text not null,
  follow_up           date not null,
  patient_id          text not null references patients (id),
  channel             text not null default 'whatsapp',
  template_name       text not null,
  to_number           text not null,
  status              text not null check (status in ('pending','sent','failed','skipped','dry_run')),
  provider_message_id text,
  error               text,
  attempts            int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (source_id, follow_up, channel)
);
alter table followup_log enable row level security;
revoke all on followup_log from anon, authenticated;
grant select, insert, update on followup_log to service_role;

-- ========== FILE: 0013_extra_charges.sql ==========
-- Extra charges: a price list of per-day charges that are ticked onto a bill.
-- Runs after 0012. Products and old bills are not touched.
set search_path = public;

create table if not exists charges (
  id     text primary key default 'CHG-' || substr(gen_random_uuid()::text, 1, 8),
  name   text not null,
  rate   numeric(10,2) not null check (rate >= 0),
  active boolean not null default true
);
alter table charges enable row level security;
drop policy if exists read on charges;
drop policy if exists manage on charges;
create policy read   on charges for select using (is_staff());
create policy manage on charges for all    using (has_module('products')) with check (has_module('products'));
revoke all on charges from anon, authenticated;
grant select, insert, update on charges to authenticated;
grant all on charges to service_role;

drop trigger if exists log_change on charges;
create trigger log_change after insert or update or delete on charges for each row execute function log_change('id');
