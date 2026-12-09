-- Tables created through migrations are not automatically readable by the
-- service role on this project, so the Edge Functions got
-- "permission denied" (42501). Grant access to service_role ONLY.
-- anon / authenticated get nothing: the public API stays closed (RLS on, no policies).

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- Cover tables added by future migrations too.
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
