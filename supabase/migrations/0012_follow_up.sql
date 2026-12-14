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
