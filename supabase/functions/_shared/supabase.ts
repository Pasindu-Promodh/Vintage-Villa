import {
  createClient,
  type SupabaseClient,
} from "npm:@supabase/supabase-js@2";

// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically
// to every Edge Function by the Supabase platform.
let client: SupabaseClient | null = null;

// Service-role client: bypasses Row Level Security. Server-side only.
export const serviceClient = () => {
  if (!client) {
    client = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return client;
};

// Resolves the signed-in user behind a request's "Authorization: Bearer
// <access token>" header and checks they are on the admin allow-list.
export const requireAdmin = async (req: Request) => {
  const token = (req.headers.get("Authorization") ?? "").replace(
    /^Bearer\s+/i,
    "",
  );
  if (!token) return { ok: false as const, status: 401, error: "You must be signed in." };

  const db = serviceClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false as const, status: 401, error: "You must be signed in." };
  }

  const { data: admin } = await db
    .from("admins")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!admin) {
    return { ok: false as const, status: 403, error: "Admin access required." };
  }
  return { ok: true as const, user: data.user };
};
