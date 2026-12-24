-- Explicit table privileges for the API roles.
--
-- Newer Supabase projects no longer grant table access to anon /
-- authenticated / service_role automatically, so without these the Data
-- API refuses every request ("permission denied for table ..."). These
-- grants only say which operations a role may attempt; the Row Level
-- Security policies in the initial schema still decide which rows.

grant usage on schema public to anon, authenticated, service_role;

-- Server-side (Edge Functions, migration script): full access. Bypasses RLS.
grant all on all tables in schema public to service_role;

-- Public website content: readable by everyone, edited by admins.
grant select on
  public.rooms, public.settings, public.tags, public.photos, public.unavailable_dates
  to anon, authenticated;
grant insert, update, delete on
  public.rooms, public.settings, public.tags, public.photos, public.unavailable_dates
  to authenticated;

-- PII-free availability view.
grant select on public.booked_ranges to anon, authenticated;

-- Admin-only data (RLS limits these to rows an admin may see).
grant select, insert, update, delete on public.bookings to authenticated;
grant select on public.booking_emails to authenticated;
grant select on public.admins to authenticated;

-- error_logs: service_role only (granted above).
