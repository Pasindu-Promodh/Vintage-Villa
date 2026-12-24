// Called by the admin dashboard to email a guest when their booking status
// changes (or to resend the current status). Admins only.
//
// Body: { bookingId: string, newStatus: string, customMessage?: string }
// Replaces the sendStatusChangeEmail callable Cloud Function.

import { corsHeaders, json } from "../_shared/http.ts";
import {
  type Booking,
  customerEmailOf,
  logError,
  sendStatusEmail,
} from "../_shared/notify.ts";
import { requireAdmin, serviceClient } from "../_shared/supabase.ts";

const STATUSES = ["pending", "confirmed", "cancelled", "completed"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = await requireAdmin(req);
  if (!auth.ok) return json({ error: auth.error }, auth.status);

  let body: { bookingId?: unknown; newStatus?: unknown; customMessage?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
  const newStatus = typeof body.newStatus === "string" ? body.newStatus : "";
  const customMessage =
    typeof body.customMessage === "string" && body.customMessage.trim()
      ? body.customMessage.trim()
      : null;
  if (!bookingId || !STATUSES.includes(newStatus)) {
    return json({ error: "bookingId and a valid newStatus are required." }, 400);
  }

  const db = serviceClient();
  try {
    const { data: booking, error } = await db
      .from("bookings")
      .select("*")
      .eq("id", bookingId)
      .maybeSingle();
    if (error) throw error;
    if (!booking) return json({ error: `Booking ${bookingId} not found.` }, 404);

    const recipient = customerEmailOf(booking as Booking);
    if (!recipient) {
      return json({ error: "This booking has no customer email on file." }, 422);
    }

    // The review link only matters for a "completed" email.
    let reviewUrl: string | null = null;
    if (newStatus === "completed") {
      const { data: settings } = await db
        .from("settings")
        .select("data")
        .eq("id", "general")
        .maybeSingle();
      reviewUrl = (settings?.data as { reviewUrl?: string } | undefined)?.reviewUrl || null;
    }

    await sendStatusEmail(recipient, newStatus, booking as Booking, {
      customMessage,
      reviewUrl,
    });

    await db.from("booking_emails").insert({
      booking_id: bookingId,
      type: "status_update",
      status: newStatus,
      message: customMessage,
      sentTo: recipient,
    });

    return json({ success: true, message: "Status update email sent successfully", bookingId });
  } catch (error) {
    await logError("send-status-email", error, { bookingId });
    return json({ error: "Failed to send email." }, 500);
  }
});
