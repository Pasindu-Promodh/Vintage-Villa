// Webhook for Green API to call when the WhatsApp session's connection
// state changes. Emails SESSION_ALERT_EMAILS when it drops and when it is
// restored.
//
// Set the Green API instance's webhook URL to:
//   https://<project-ref>.supabase.co/functions/v1/whatsapp-session-webhook?token=<WHATSAPP_WEBHOOK_TOKEN>
// with "stateInstanceChanged" notifications enabled.
//
// Replaces the whatsappSessionWebhook Cloud Function.

import { logError, sendSessionStateAlert } from "../_shared/notify.ts";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// Constant-time comparison so the token can't be guessed by timing.
const safeEqual = (a: string, b: string) => {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
};

Deno.serve(async (req) => {
  const expected = Deno.env.get("WHATSAPP_WEBHOOK_TOKEN") ?? "";
  const provided =
    new URL(req.url).searchParams.get("token") ??
    req.headers.get("x-webhook-token") ??
    "";
  if (!expected || !safeEqual(provided, expected)) {
    return reply({ received: false, error: "Forbidden" }, 403);
  }

  let body: { typeWebhook?: string; stateInstance?: string } = {};
  try {
    body = await req.json();
    console.log("Green API webhook received:", body.typeWebhook, body.stateInstance);
    if (body.typeWebhook === "stateInstanceChanged" && body.stateInstance) {
      await sendSessionStateAlert(body.stateInstance);
    }
  } catch (error) {
    await logError("whatsapp-session-webhook", error, { body });
  }

  // Always acknowledge so Green API doesn't keep retrying.
  return reply({ received: true });
});
