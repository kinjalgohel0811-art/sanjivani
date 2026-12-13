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
