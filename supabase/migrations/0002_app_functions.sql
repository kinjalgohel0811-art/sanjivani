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
  perform write_audit('Stock ' || lower(p_type::text), format('%s: %s — %s', p.name, p_qty, p_reason));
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