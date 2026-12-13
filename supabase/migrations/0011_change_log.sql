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
