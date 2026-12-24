-- Vintage Villa - initial Supabase schema (migrated from Firestore).
--
-- Column names deliberately keep the camelCase field names the apps
-- already use (e.g. "checkInDate"), so rows come back from supabase-js in
-- exactly the shape the React code expects. Quote them in hand-written
-- SQL.
--
-- Primary keys are text so the existing Firestore document ids can be
-- carried over unchanged (booking references already sent to guests,
-- photo -> tag links, booking -> room links). New rows get a UUID.
--
-- Access model (replaces firestore.rules + storage.rules):
--  - Anyone may READ rooms, settings, tags, photos, unavailable_dates and
--    the PII-free booked_ranges view.
--  - Bookings are created only through the create-booking Edge Function
--    (service role), which validates the input and sends notifications.
--  - Everything else needs an admin: a signed-in user listed in
--    public.admins.

-- ---------------------------------------------------------------------
-- Admin allow-list
-- ---------------------------------------------------------------------
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

-- SECURITY DEFINER so policies can call it without the caller needing
-- read access to the admins table itself.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a where a.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- Content tables
-- ---------------------------------------------------------------------
create table public.rooms (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  description text not null default '',
  price double precision not null default 0,
  price_extra double precision not null default 0,
  image text not null default '',
  "isActive" boolean not null default true,
  "displayOrder" integer not null default 0,
  capacity integer not null default 2,
  amenities text[] not null default '{}',
  "lastUpdated" bigint
);

-- One row per settings document: 'pricing' and 'general'. The document
-- body lives in `data` so new settings fields need no schema change.
create table public.settings (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);

create table public.tags (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  count integer not null default 0,
  "createdAt" bigint
);

create table public.photos (
  id text primary key default gen_random_uuid()::text,
  "imageUrl" text not null,
  "thumbnailUrl" text,
  tags text[] not null default '{}',
  "storagePath" text,
  "thumbnailPath" text,
  size bigint not null default 0,
  "thumbnailSize" bigint not null default 0,
  "originalSize" bigint not null default 0,
  filename text,
  "originalFilename" text,
  "uploadDate" bigint,
  "displayOrder" integer not null default 0
);

-- Dates are kept as the same "yyyy-MM-dd" strings the apps already
-- read and write (some older records hold full ISO timestamps; the apps
-- only ever use the date part).
create table public.unavailable_dates (
  id text primary key default gen_random_uuid()::text,
  "startDate" text not null,
  "endDate" text not null,
  reason text not null default '',
  "createdAt" text,
  -- 'all' (or null on old records) blocks every room; otherwise a room id.
  "roomId" text,
  "roomTitle" text
);

-- ---------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------
create table public.bookings (
  id text primary key default gen_random_uuid()::text,
  "roomId" text,
  "roomTitle" text not null,
  "checkInDate" text not null,
  "checkOutDate" text not null,
  "headCount" integer not null check ("headCount" >= 1),
  "customerName" text not null
    check (char_length("customerName") between 1 and 199),
  "customerEmail" text not null default '',
  "customerPhone" text not null check (char_length("customerPhone") > 0),
  "preferredContactMethod" text not null default 'whatsapp'
    check ("preferredContactMethod" in ('email', 'whatsapp', 'both')),
  "mealOptions" jsonb not null
    default '{"breakfast": false, "lunch": false, "dinner": false}'::jsonb,
  discount double precision not null default 0,
  "totalPrice" double precision not null default 0 check ("totalPrice" >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  "createdAt" timestamptz not null default now()
);

create index bookings_created_at_idx on public.bookings ("createdAt" desc);
create index bookings_room_id_idx on public.bookings ("roomId");

-- Audit log of status emails sent to guests (was bookings/{id}/emails).
create table public.booking_emails (
  id uuid primary key default gen_random_uuid(),
  booking_id text not null references public.bookings (id) on delete cascade,
  type text not null,
  status text,
  message text,
  "sentTo" text,
  "sentAt" timestamptz not null default now()
);

create index booking_emails_booking_id_idx on public.booking_emails (booking_id);

-- Server-side error log written by the Edge Functions (was errorLogs).
create table public.error_logs (
  id uuid primary key default gen_random_uuid(),
  function text not null,
  message text,
  stack text,
  context jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Public, PII-free availability (replaces the booked_ranges collection
-- and the syncBookedRange / backfillBookedRanges Cloud Functions).
--
-- A plain view runs with its owner's rights, so it can read confirmed
-- bookings even though anon cannot read the bookings table - but it only
-- exposes room + date range, never customer details. It is always in
-- sync, so no trigger or backfill is needed.
-- ---------------------------------------------------------------------
create view public.booked_ranges as
  select
    b.id,
    b."roomId",
    b."roomTitle",
    split_part(b."checkInDate", 'T', 1) as "startDate",
    split_part(b."checkOutDate", 'T', 1) as "endDate"
  from public.bookings b
  where b.status = 'confirmed';

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.admins enable row level security;
alter table public.rooms enable row level security;
alter table public.settings enable row level security;
alter table public.tags enable row level security;
alter table public.photos enable row level security;
alter table public.unavailable_dates enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_emails enable row level security;
alter table public.error_logs enable row level security;

-- A signed-in user may check only their own admin entry (that is how the
-- admin app decides whether to show the dashboard). No client writes.
create policy "admins: read own entry" on public.admins
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Public content: readable by everyone, writable by admins.
create policy "rooms: public read" on public.rooms
  for select to anon, authenticated using (true);
create policy "rooms: admin write" on public.rooms
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "settings: public read" on public.settings
  for select to anon, authenticated using (true);
create policy "settings: admin write" on public.settings
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "tags: public read" on public.tags
  for select to anon, authenticated using (true);
create policy "tags: admin write" on public.tags
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "photos: public read" on public.photos
  for select to anon, authenticated using (true);
create policy "photos: admin write" on public.photos
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "unavailable_dates: public read" on public.unavailable_dates
  for select to anon, authenticated using (true);
create policy "unavailable_dates: admin write" on public.unavailable_dates
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Bookings hold guest PII: admins only. There is deliberately no insert
-- policy for anon - the public site books through the create-booking
-- Edge Function, which uses the service role.
create policy "bookings: admin all" on public.bookings
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "booking_emails: admin read" on public.booking_emails
  for select to authenticated using ((select public.is_admin()));

-- error_logs: no policies, so only the service role can touch it.

-- ---------------------------------------------------------------------
-- Grants. Supabase grants table privileges to anon/authenticated by
-- default; RLS above is what actually restricts rows. The view has no
-- RLS of its own, so grant it explicitly and read-only.
-- ---------------------------------------------------------------------
revoke all on public.booked_ranges from anon, authenticated;
grant select on public.booked_ranges to anon, authenticated;

-- Tag usage counter, replacing Firestore's increment(). Never drops
-- below zero.
create or replace function public.adjust_tag_count(tag_id text, delta integer)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.tags
     set count = greatest(0, count + delta)
   where id = tag_id;
$$;

revoke all on function public.adjust_tag_count(text, integer) from public, anon;
grant execute on function public.adjust_tag_count(text, integer) to authenticated;

-- ---------------------------------------------------------------------
-- Storage: public "gallery" bucket for photos/ and thumbnails/.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('gallery', 'gallery', true)
on conflict (id) do nothing;

-- Public bucket = anyone can download by URL. Only admins may list,
-- upload, replace or delete, and only under photos/ or thumbnails/.
create policy "gallery: admin select" on storage.objects
  for select to authenticated
  using (bucket_id = 'gallery' and (select public.is_admin()));

create policy "gallery: admin insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'gallery'
    and (storage.foldername(name))[1] in ('photos', 'thumbnails')
    and (select public.is_admin())
  );

create policy "gallery: admin update" on storage.objects
  for update to authenticated
  using (bucket_id = 'gallery' and (select public.is_admin()))
  with check (
    bucket_id = 'gallery'
    and (storage.foldername(name))[1] in ('photos', 'thumbnails')
    and (select public.is_admin())
  );

create policy "gallery: admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'gallery' and (select public.is_admin()));
