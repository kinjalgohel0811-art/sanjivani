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
