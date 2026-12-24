// Public endpoint the website's booking form calls. Validates the request,
// saves a "pending" booking, then (after responding) notifies the villa
// owner on WhatsApp and emails the guest + villa inbox.
//
// Replaces the Firestore booking write + the onNewBooking Cloud Function.

import { corsHeaders, json, runInBackground } from "../_shared/http.ts";
import {
  type Booking,
  sendBookingConfirmationEmails,
  sendWhatsAppNotification,
  logError,
} from "../_shared/notify.ts";
import { serviceClient } from "../_shared/supabase.ts";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isNonNegativeNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;

// Returns the cleaned booking fields, or an error message for the guest.
const validate = (body: Record<string, unknown>) => {
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");

  const roomId = str("roomId");
  const checkInDate = str("checkInDate");
  const checkOutDate = str("checkOutDate");
  const customerName = str("customerName");
  const customerEmail = str("customerEmail");
  const customerPhone = str("customerPhone");
  const preferredContactMethod = str("preferredContactMethod") || "whatsapp";
  const headCount = body.headCount;
  const meals = (body.mealOptions ?? {}) as Record<string, unknown>;

  if (!roomId) return { error: "Missing room." };
  if (!DATE_RE.test(checkInDate) || !DATE_RE.test(checkOutDate)) {
    return { error: "Please select valid check-in and check-out dates." };
  }
  if (checkOutDate <= checkInDate) {
    return { error: "Check-out must be after check-in." };
  }
  if (!customerName || customerName.length >= 200) {
    return { error: "Please enter your name." };
  }
  if (!customerPhone || customerPhone.length > 40) {
    return { error: "Please enter a valid phone number." };
  }
  if (!["email", "whatsapp", "both"].includes(preferredContactMethod)) {
    return { error: "Please choose a contact method." };
  }
  // Email is required when it's a contact method, and must be valid
  // whenever one is given.
  const emailRequired = preferredContactMethod !== "whatsapp";
  if ((emailRequired || customerEmail) && !EMAIL_RE.test(customerEmail)) {
    return { error: "Please enter a valid email address." };
  }
  if (typeof headCount !== "number" || !Number.isInteger(headCount) || headCount < 1) {
    return { error: "Please enter the number of guests." };
  }
  if (!isNonNegativeNumber(body.totalPrice) || !isNonNegativeNumber(body.discount ?? 0)) {
    return { error: "Invalid price." };
  }

  return {
    value: {
      roomId,
      checkInDate,
      checkOutDate,
      headCount,
      customerName,
      customerEmail,
      customerPhone,
      preferredContactMethod,
      mealOptions: {
        breakfast: meals.breakfast === true,
        lunch: meals.lunch === true,
        dinner: meals.dinner === true,
      },
      discount: (body.discount as number | undefined) ?? 0,
      totalPrice: body.totalPrice as number,
    },
  };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const result = validate(body ?? {});
  if ("error" in result) return json({ error: result.error }, 400);
  const input = result.value;

  const db = serviceClient();

  try {
    // Take the room title from the database, not the browser, and refuse
    // rooms that don't exist or are switched off.
    const { data: room, error: roomError } = await db
      .from("rooms")
      .select("id, title, capacity, \"isActive\"")
      .eq("id", input.roomId)
      .maybeSingle();
    if (roomError) throw roomError;
    if (!room || !room.isActive) {
      return json({ error: "This room is not available for booking." }, 400);
    }
    if (room.capacity && input.headCount > room.capacity) {
      return json({ error: `Maximum ${room.capacity} guests for this room.` }, 400);
    }

    const { data: saved, error: insertError } = await db
      .from("bookings")
      .insert({ ...input, roomTitle: room.title, status: "pending" })
      .select("*")
      .single();
    if (insertError) throw insertError;

    const booking = saved as Booking;
    console.log(`New booking created with ID: ${booking.id}`);

    // Both run even if one fails, so a WhatsApp outage never blocks email
    // and vice versa. Failures are recorded in public.error_logs.
    await runInBackground(
      Promise.allSettled([
        sendWhatsAppNotification(booking),
        sendBookingConfirmationEmails(booking),
      ]),
    );

    return json({ id: booking.id });
  } catch (error) {
    await logError("create-booking", error, { roomId: input.roomId });
    return json({ error: "Could not save your booking. Please try again." }, 500);
  }
});
