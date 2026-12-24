// Email + WhatsApp notification helpers shared by the Edge Functions.
// Ported from the old Firebase Cloud Functions (functions/functions/index.js)
// with the same wording and layout.
//
// Secrets (set with `supabase secrets set NAME=value`):
//   ADMIN_EMAIL, ADMIN_PASSWORD          SMTP login (Gmail app password)
//   EMAIL_SMTP_HOST, EMAIL_SMTP_PORT     optional; default smtp.gmail.com:465
//   GREEN_API_ID_INSTANCE, GREEN_API_TOKEN_INSTANCE, WHATSAPP_NOTIFY_PHONE
//   SESSION_ALERT_EMAILS                 comma-separated alert recipients
//   WHATSAPP_WEBHOOK_TOKEN               shared token for the Green API webhook
//
// Supabase Edge Functions block outbound SMTP on ports 25 and 587, so use
// port 465 (implicit TLS) - which is also the Gmail default here.

import nodemailer from "npm:nodemailer@6.10.0";
import { serviceClient } from "./supabase.ts";

export const HOTEL_NAME = "Vintage Villa";
const ADMIN_DASHBOARD_URL = "https://admin.vintagevilla.lk/booking-management";

export interface Booking {
  id: string;
  roomId?: string | null;
  roomTitle: string;
  checkInDate: string;
  checkOutDate: string;
  headCount: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  preferredContactMethod?: string;
  mealOptions?: { breakfast?: boolean; lunch?: boolean; dinner?: boolean };
  discount?: number;
  totalPrice?: number;
  status: string;
}

const env = (name: string) => Deno.env.get(name) ?? "";

// Guest-supplied text goes into HTML emails, so escape it.
export const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// dd/mm/yyyy from a stored "yyyy-MM-dd" (or older full ISO) value, taking
// just the date part so the server's timezone can't shift the day.
export const formatDateDDMMYYYY = (dateInput: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateInput ?? "").trim());
  if (match) {
    const [, year, month, day] = match;
    return `${day}/${month}/${year}`;
  }
  const date = new Date(dateInput);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getFullYear()}`;
};

const mealsText = (booking: Booking) => {
  const meals: string[] = [];
  if (booking.mealOptions?.breakfast) meals.push("Breakfast");
  if (booking.mealOptions?.lunch) meals.push("Lunch");
  if (booking.mealOptions?.dinner) meals.push("Dinner");
  return meals.length > 0 ? meals.join(", ") : "None";
};

const money = (value?: number) => (value || 0).toFixed(2);

// The public site stores an empty string when the guest skips the
// optional email; older Firebase records used "Not provided".
export const customerEmailOf = (booking: Booking) =>
  booking.customerEmail && booking.customerEmail !== "Not provided"
    ? booking.customerEmail
    : null;

export const logError = async (
  functionName: string,
  error: unknown,
  context: Record<string, unknown> = {},
) => {
  const err = error instanceof Error ? error : new Error(String(error));
  console.error(`Error in ${functionName}:`, err);
  try {
    await serviceClient().from("error_logs").insert({
      function: functionName,
      message: err.message,
      stack: err.stack ?? null,
      context,
    });
  } catch (loggingError) {
    console.error("Error while logging error:", loggingError);
  }
};

// ---------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------
const getEmailTransporter = () => {
  const user = env("ADMIN_EMAIL");
  const pass = env("ADMIN_PASSWORD");
  if (!user || !pass) {
    throw new Error(
      "Missing email credentials - set the ADMIN_EMAIL and ADMIN_PASSWORD secrets",
    );
  }
  const host = env("EMAIL_SMTP_HOST") || "smtp.gmail.com";
  const port = Number(env("EMAIL_SMTP_PORT") || 465);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
};

const sendMail = async (mail: {
  fromName: string;
  to: string;
  subject: string;
  html: string;
}) => {
  const transporter = getEmailTransporter();
  await transporter.sendMail({
    from: `"${mail.fromName}" <${env("ADMIN_EMAIL")}>`,
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
  });
};

// Per-status subject, heading and opening paragraph for guest emails.
const getStatusEmailCopy = (status: string, booking: Booking) => {
  const name = escapeHtml(booking.customerName || "Guest");
  const room = booking.roomTitle;
  switch (status) {
    case "pending":
      return {
        subject: `Booking Received - ${room}`,
        heading: "Thank You For Your Booking Request!",
        intro:
          `Thank you for choosing ${HOTEL_NAME}, ${name}! We've received ` +
          "your booking request and it is currently <strong>pending " +
          "confirmation</strong>. Our team will check availability and " +
          "get back to you shortly.",
      };
    case "confirmed":
      return {
        subject: `Booking Confirmed - ${room}`,
        heading: "Your Booking Is Confirmed!",
        intro:
          `Great news, ${name} - your booking at ${HOTEL_NAME} has been ` +
          "<strong>confirmed</strong>. We look forward to welcoming you!",
      };
    case "cancelled":
      return {
        subject: `Booking Cancelled - ${room}`,
        heading: "Your Booking Has Been Cancelled",
        intro:
          `Dear ${name}, your booking at ${HOTEL_NAME} has been ` +
          "<strong>cancelled</strong>. We're sorry for any inconvenience " +
          "this may cause - please don't hesitate to reach out if you " +
          "have questions or would like to make a new reservation.",
      };
    case "completed":
      return {
        subject: "Thank You For Staying With Us!",
        heading: "Thank You For Staying With Us!",
        intro:
          `Dear ${name}, thank you for staying at ${HOTEL_NAME}! We hope ` +
          "you had a wonderful time and that everything met your " +
          "expectations.",
      };
    default:
      return {
        subject: `Booking Update - ${room}`,
        heading: "Booking Status Update",
        intro:
          `Dear ${name}, your booking status has been updated to ` +
          `<strong>${escapeHtml(String(status).toUpperCase())}</strong>.`,
      };
  }
};

// Subject + HTML for a guest-facing status email. Shared by the "just
// booked" email (status "pending") and every later status-change email.
export const buildStatusEmailContent = (
  status: string,
  booking: Booking,
  options: { customMessage?: string | null; reviewUrl?: string | null } = {},
) => {
  const { customMessage, reviewUrl } = options;
  const { subject, heading, intro } = getStatusEmailCopy(status, booking);

  const reviewBlock = status === "completed" && reviewUrl
    ? `
        <h3>How Was Your Stay?</h3>
        <p>We'd love to hear about your experience. If you have a moment,
        please consider leaving us a review:</p>
        <p><a href="${escapeHtml(reviewUrl)}">${escapeHtml(reviewUrl)}</a></p>
      `
    : "";

  const note = customMessage
    ? `<p>${escapeHtml(customMessage).replace(/\n/g, "<br>")}</p>`
    : "";

  const html = `
    <h2>${heading}</h2>
    <p>${intro}</p>
    ${note}

    <h3>Booking Details</h3>
    <p><strong>Booking Reference:</strong> ${escapeHtml(booking.id)}</p>
    <p><strong>Room:</strong> ${escapeHtml(booking.roomTitle)}</p>
    <p><strong>Check-in Date:</strong> ${formatDateDDMMYYYY(booking.checkInDate)}</p>
    <p><strong>Check-out Date:</strong> ${formatDateDDMMYYYY(booking.checkOutDate)}</p>
    <p><strong>Guests:</strong> ${booking.headCount}</p>
    <p><strong>Meals Included:</strong> ${mealsText(booking)}</p>

    <h3>Price Summary</h3>
    <p><strong>Subtotal:</strong> $${money((booking.totalPrice || 0) + (booking.discount || 0))}</p>
    <p><strong>Discount Applied:</strong> $${money(booking.discount)}</p>
    <p><strong>Total:</strong> $${money(booking.totalPrice)}</p>
    ${reviewBlock}
    <p>If you have any questions, please don't hesitate to contact us.</p>
    <p>Best regards,<br>${HOTEL_NAME}</p>
  `;

  return { subject, html };
};

export const sendStatusEmail = async (
  to: string,
  status: string,
  booking: Booking,
  options: { customMessage?: string | null; reviewUrl?: string | null } = {},
) => {
  const { subject, html } = buildStatusEmailContent(status, booking, options);
  await sendMail({ fromName: HOTEL_NAME, to, subject, html });
};

// "Booking received" emails for a new booking: one to the guest (if they
// gave an email) and one to the villa inbox. Never throws.
export const sendBookingConfirmationEmails = async (booking: Booking) => {
  const functionName = "sendBookingConfirmationEmails";
  try {
    const checkIn = formatDateDDMMYYYY(booking.checkInDate);
    const checkOut = formatDateDDMMYYYY(booking.checkOutDate);
    const customerEmail = customerEmailOf(booking);

    const adminHtml = `
      <h2>New Booking Notification</h2>
      <p>A new booking has been made and is <strong>pending
      confirmation</strong>:</p>

      <h3>Booking Details</h3>
      <p><strong>Booking Reference:</strong> ${escapeHtml(booking.id)}</p>
      <p><strong>Room:</strong> ${escapeHtml(booking.roomTitle)}</p>
      <p><strong>Check-in Date:</strong> ${checkIn}</p>
      <p><strong>Check-out Date:</strong> ${checkOut}</p>
      <p><strong>Guests:</strong> ${booking.headCount}</p>
      <p><strong>Meals:</strong> ${mealsText(booking)}</p>

      <h3>Customer Info</h3>
      <p><strong>Name:</strong> ${escapeHtml(booking.customerName)}</p>
      <p><strong>Email:</strong> ${escapeHtml(customerEmail ?? "Not provided")}</p>
      <p><strong>Phone:</strong> ${escapeHtml(booking.customerPhone)}</p>
      <p><strong>Preferred Contact:</strong> ${escapeHtml(booking.preferredContactMethod || "whatsapp")}</p>

      <h3>Price Summary</h3>
      <p><strong>Subtotal:</strong> $${money((booking.totalPrice || 0) + (booking.discount || 0))}</p>
      <p><strong>Discount:</strong> $${money(booking.discount)}</p>
      <p><strong>Total:</strong> $${money(booking.totalPrice)}</p>
      <p>${ADMIN_DASHBOARD_URL}</p>
    `;

    const sends: Promise<void>[] = [
      sendMail({
        fromName: "Booking System",
        to: env("ADMIN_EMAIL"),
        subject: `New Booking (Pending): ${booking.roomTitle} (${checkIn} - ${checkOut})`,
        html: adminHtml,
      }),
    ];
    if (customerEmail) {
      sends.push(sendStatusEmail(customerEmail, "pending", booking));
    }

    const results = await Promise.allSettled(sends);
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    if (failed.length > 0) throw failed[0].reason;

    console.log(`Booking emails sent for booking ${booking.id}`);
    return true;
  } catch (error) {
    await logError(functionName, error, { bookingId: booking.id });
    return false;
  }
};

// Emails SESSION_ALERT_EMAILS when the WhatsApp (Green API) session drops
// or comes back. Never throws.
export const sendSessionStateAlert = async (stateInstance: string) => {
  const functionName = "sendSessionStateAlert";
  const isRestored = stateInstance === "authorized";
  try {
    const recipients = env("SESSION_ALERT_EMAILS")
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
    if (recipients.length === 0) {
      throw new Error("SESSION_ALERT_EMAILS is not set or has no valid addresses");
    }

    const subject = isRestored
      ? `✅ WhatsApp notifications are back up - ${HOTEL_NAME}`
      : `⚠️ WhatsApp notifications are down - ${HOTEL_NAME}`;

    const html = isRestored
      ? `
        <h2>WhatsApp Session Restored</h2>
        <p>The WhatsApp connection used to send booking notifications is
        authorized again and back online.</p>
        <p>New booking notifications will resume going to WhatsApp as normal.</p>
      `
      : `
        <h2>WhatsApp Session Disconnected</h2>
        <p>The WhatsApp connection used to send booking notifications has
        dropped and is no longer authorized.</p>
        <p><strong>Reported state:</strong> ${escapeHtml(stateInstance)}</p>
        <p>New booking notifications will not reach WhatsApp until the
        session is reconnected. Log in to your Green API console and
        re-scan the QR code to restore the connection.</p>
        <p>Email notifications for new bookings are unaffected and will
        continue to be sent normally.</p>
      `;

    await sendMail({
      fromName: `${HOTEL_NAME} Booking System`,
      to: recipients.join(", "),
      subject,
      html,
    });
    return true;
  } catch (error) {
    await logError(functionName, error, { stateInstance });
    return false;
  }
};

// ---------------------------------------------------------------------
// WhatsApp (Green API, https://green-api.com) - message to the villa owner
// ---------------------------------------------------------------------
export const sendWhatsAppNotification = async (booking: Booking) => {
  const functionName = "sendWhatsAppNotification";
  try {
    const idInstance = env("GREEN_API_ID_INSTANCE");
    const apiToken = env("GREEN_API_TOKEN_INSTANCE");
    const notifyPhone = env("WHATSAPP_NOTIFY_PHONE");
    if (!idInstance || !apiToken || !notifyPhone) {
      throw new Error(
        "Missing Green API config - set GREEN_API_ID_INSTANCE, " +
          "GREEN_API_TOKEN_INSTANCE and WHATSAPP_NOTIFY_PHONE",
      );
    }

    const message =
      `*New Booking - ${HOTEL_NAME}*\n` +
      `Booking ID: ${booking.id}\n` +
      `Room: ${booking.roomTitle}\n` +
      `Check-in: ${formatDateDDMMYYYY(booking.checkInDate)}\n` +
      `Check-out: ${formatDateDDMMYYYY(booking.checkOutDate)}\n` +
      `Guests: ${booking.headCount}\n` +
      `Meals: ${mealsText(booking)}\n` +
      `Customer: ${booking.customerName}\n` +
      `Phone: ${booking.customerPhone}\n` +
      `Email: ${customerEmailOf(booking) ?? "Not provided"}\n` +
      `Discount: $${money(booking.discount)}\n` +
      `Total: $${money(booking.totalPrice)}\n` +
      ADMIN_DASHBOARD_URL;

    const response = await fetch(
      `https://api.green-api.com/waInstance${idInstance}/sendMessage/${apiToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: `${notifyPhone}@c.us`, message }),
      },
    );
    const responseText = await response.text();
    if (!response.ok) {
      throw new Error(
        `Green API request failed with status ${response.status}: ${responseText}`,
      );
    }
    console.log("WhatsApp notification sent:", responseText);
    return true;
  } catch (error) {
    await logError(functionName, error, { bookingId: booking.id });
    return false;
  }
};
