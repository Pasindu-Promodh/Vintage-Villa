import { createClient } from "@supabase/supabase-js";

// Public (publishable / anon) key only. Row Level Security in
// supabase/migrations decides what this key can read; bookings are created
// through the create-booking Edge Function.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY - see .env.example"
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  // The public site never signs anyone in.
  auth: { persistSession: false, autoRefreshToken: false },
});
