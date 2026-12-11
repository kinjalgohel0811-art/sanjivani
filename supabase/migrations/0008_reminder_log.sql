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
