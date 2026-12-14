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
