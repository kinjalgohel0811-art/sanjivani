-- Settings: an uploaded doctor's stamp, printed on non-blank certificates.
-- Additive; runs after 0005. Existing rows get an empty stamp.
alter table settings add column if not exists stamp text not null default '';