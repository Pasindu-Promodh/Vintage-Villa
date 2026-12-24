import { createClient } from "@supabase/supabase-js";

// Public (publishable / anon) key only. Row Level Security in
// supabase/migrations decides what this key can read; bookings are created
// through the create-booking Edge Function.
// The project URL and publishable key are public by design (they ship in
// every visitor's browser); RLS protects the data. Env vars can override
// them, e.g. to point a local build at another project.
const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://shwkpkizlrsbyioyvdel.supabase.co";
const supabaseKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  "sb_publishable_U6n73I2QPxyaZgEDM7nczg_bZA8wIMj";


export const supabase = createClient(supabaseUrl, supabaseKey, {
  // The public site never signs anyone in.
  auth: { persistSession: false, autoRefreshToken: false },
});
