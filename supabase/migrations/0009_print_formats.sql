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
