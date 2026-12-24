// Copies Vintage Villa's data from Firebase into Supabase.
//
//   Firestore  rooms, settings, tags, photos, unavailable_dates, bookings
//              (+ bookings/{id}/emails), admins
//   Storage    every photo/thumbnail referenced by photos and rooms, into
//              the public "gallery" bucket at the same path
//   Auth       one Supabase user per Firebase admin (same email, no
//              password - they set one with "Forgot password?" or sign in
//              with Google), added to public.admins
//
// Safe to re-run: rows are upserted by their Firestore id and files are
// overwritten, so run it again right before switching over to pick up any
// bookings made in the meantime.
//
// Usage (see README.md in this folder):
//   node --env-file=.env migrate.mjs --dry-run     read + validate only
//   node --env-file=.env migrate.mjs               copy everything
//   node --env-file=.env migrate.mjs --skip-storage   data only, keep old image URLs
//   node --env-file=.env migrate.mjs --skip-photos    no gallery photos at all (to re-upload them)

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import admin from "firebase-admin";
import { createClient } from "@supabase/supabase-js";

const DRY_RUN = process.argv.includes("--dry-run");
const SKIP_PHOTOS = process.argv.includes("--skip-photos");
// Skipping photos implies not copying any files either.
const SKIP_STORAGE = SKIP_PHOTOS || process.argv.includes("--skip-storage");
const GALLERY_BUCKET = "gallery";

const required = (name) => {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name} - see README.md`);
    process.exit(1);
  }
  return value;
};

const serviceAccountPath = required("GOOGLE_APPLICATION_CREDENTIALS");
const firebaseBucket =
  process.env.FIREBASE_STORAGE_BUCKET || "vintagevilla-c5a56.firebasestorage.app";
const supabaseUrl = DRY_RUN ? process.env.SUPABASE_URL : required("SUPABASE_URL");
const serviceRoleKey = DRY_RUN
  ? process.env.SUPABASE_SERVICE_ROLE_KEY
  : required("SUPABASE_SERVICE_ROLE_KEY");

admin.initializeApp({
  credential: admin.credential.cert(
    JSON.parse(readFileSync(serviceAccountPath, "utf8")),
  ),
  storageBucket: firebaseBucket,
});
const firestore = admin.firestore();
const bucket = admin.storage().bucket();

const supabase =
  supabaseUrl && serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

const warnings = [];
const warn = (msg) => {
  warnings.push(msg);
  console.warn(`  ! ${msg}`);
};

// ---------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------
const isTimestamp = (v) => v && typeof v.toDate === "function";
const toIso = (v) => (isTimestamp(v) ? v.toDate().toISOString() : v ?? null);
const toMillis = (v) =>
  isTimestamp(v) ? v.toMillis() : typeof v === "number" ? v : v ? Date.parse(v) || null : null;
const toNumber = (v, fallback = 0) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const toText = (v, fallback = "") =>
  v === undefined || v === null ? fallback : isTimestamp(v) ? v.toDate().toISOString() : String(v);
// Stored dates are "yyyy-MM-dd" strings (older ones full ISO strings);
// a Timestamp becomes its UTC date.
const toDateText = (v) =>
  isTimestamp(v) ? v.toDate().toISOString().slice(0, 10) : toText(v);

const readCollection = async (name) => {
  const snap = await firestore.collection(name).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

// ---------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------
const migratedFiles = new Map(); // firebase path -> supabase public URL

// "https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<path>?alt=media..."
const firebasePathFromUrl = (url) => {
  const m = /firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?]+)/.exec(url || "");
  return m ? decodeURIComponent(m[1]) : null;
};

const publicUrl = (path) =>
  supabase
    ? supabase.storage.from(GALLERY_BUCKET).getPublicUrl(path).data.publicUrl
    : `<supabase>/${GALLERY_BUCKET}/${path}`;

// Copies one Firebase Storage object to the same path in the gallery
// bucket. Returns the new public URL, or null if it couldn't be copied.
const copyFile = async (path) => {
  if (!path) return null;
  if (migratedFiles.has(path)) return migratedFiles.get(path);
  if (SKIP_STORAGE) return null;

  const file = bucket.file(path);
  try {
    const [[buffer], [metadata]] = await Promise.all([file.download(), file.getMetadata()]);
    if (!DRY_RUN) {
      const { error } = await supabase.storage.from(GALLERY_BUCKET).upload(path, buffer, {
        contentType: metadata.contentType || "application/octet-stream",
        cacheControl: "31536000",
        upsert: true,
      });
      if (error) throw error;
    }
    const url = publicUrl(path);
    migratedFiles.set(path, url);
    return url;
  } catch (error) {
    warn(`could not copy file ${path}: ${error.message}`);
    return null;
  }
};

// Rewrites a Firebase Storage download URL to the copied Supabase URL.
// Leaves the URL unchanged if it isn't a Firebase one or the copy failed.
const rewriteUrl = async (url) => {
  const path = firebasePathFromUrl(url);
  if (!path) return url;
  return (await copyFile(path)) ?? url;
};

// ---------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------
const upsert = async (table, rows) => {
  if (rows.length === 0) return;
  if (DRY_RUN) return;
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from(table).upsert(rows.slice(i, i + 200));
    if (error) throw new Error(`${table}: ${error.message}`);
  }
};

const STATUSES = ["pending", "confirmed", "cancelled", "completed"];
const METHODS = ["email", "whatsapp", "both"];

const main = async () => {
  console.log(DRY_RUN ? "DRY RUN - nothing will be written\n" : "Migrating...\n");

  // Tags
  const tags = (await readCollection("tags")).map((t) => ({
    id: t.id,
    name: toText(t.name, "Untitled"),
    // Counts restart at 0 when photos are being re-uploaded instead.
    count: SKIP_PHOTOS ? 0 : Math.max(0, Math.round(toNumber(t.count))),
    createdAt: toMillis(t.createdAt),
  }));
  await upsert("tags", tags);
  console.log(`tags: ${tags.length}`);

  // Rooms
  const rooms = [];
  for (const r of await readCollection("rooms")) {
    rooms.push({
      id: r.id,
      title: toText(r.title, "Untitled room"),
      description: toText(r.description),
      price: toNumber(r.price),
      price_extra: toNumber(r.price_extra),
      image: await rewriteUrl(toText(r.image)),
      isActive: r.isActive !== false,
      displayOrder: Math.round(toNumber(r.displayOrder)),
      capacity: Math.max(1, Math.round(toNumber(r.capacity, 2))),
      amenities: Array.isArray(r.amenities) ? r.amenities.map(String) : [],
      lastUpdated: toMillis(r.lastUpdated),
    });
  }
  await upsert("rooms", rooms);
  console.log(`rooms: ${rooms.length}`);

  // Settings (pricing, general)
  const settings = (await readCollection("settings")).map(({ id, ...data }) => ({
    id,
    data: JSON.parse(JSON.stringify(data, (_k, v) => (isTimestamp(v) ? v.toMillis() : v))),
  }));
  await upsert("settings", settings);
  console.log(`settings: ${settings.map((s) => s.id).join(", ")}`);

  // Photos + their files
  const photos = [];
  for (const p of SKIP_PHOTOS ? [] : await readCollection("photos")) {
    const storagePath = p.storagePath || firebasePathFromUrl(p.imageUrl);
    const thumbnailPath = p.thumbnailPath || firebasePathFromUrl(p.thumbnailUrl);
    const imageUrl = (await copyFile(storagePath)) ?? toText(p.imageUrl);
    const thumbnailUrl = thumbnailPath
      ? (await copyFile(thumbnailPath)) ?? toText(p.thumbnailUrl)
      : p.thumbnailUrl ?? null;
    photos.push({
      id: p.id,
      imageUrl,
      thumbnailUrl,
      tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
      storagePath: storagePath ?? null,
      thumbnailPath: thumbnailPath ?? null,
      size: Math.round(toNumber(p.size)),
      thumbnailSize: Math.round(toNumber(p.thumbnailSize)),
      originalSize: Math.round(toNumber(p.originalSize)),
      filename: p.filename ?? null,
      originalFilename: p.originalFilename ?? null,
      uploadDate: toMillis(p.uploadDate),
      displayOrder: Math.round(toNumber(p.displayOrder)),
    });
  }
  await upsert("photos", photos);
  console.log(`photos: ${photos.length} (${migratedFiles.size} files copied)`);

  // Unavailable dates
  const unavailable = (await readCollection("unavailable_dates")).map((d) => ({
    id: d.id,
    startDate: toDateText(d.startDate),
    endDate: toDateText(d.endDate),
    reason: toText(d.reason),
    createdAt: toIso(d.createdAt),
    roomId: d.roomId ?? null,
    roomTitle: d.roomTitle ?? null,
  }));
  await upsert("unavailable_dates", unavailable);
  console.log(`unavailable_dates: ${unavailable.length}`);

  // Bookings (+ email audit log)
  const bookingDocs = await readCollection("bookings");
  const bookings = bookingDocs.map((b) => {
    let status = toText(b.status, "pending");
    if (!STATUSES.includes(status)) {
      warn(`booking ${b.id}: unknown status "${status}", saved as pending`);
      status = "pending";
    }
    let method = toText(b.preferredContactMethod, "whatsapp");
    if (!METHODS.includes(method)) method = "whatsapp";
    let name = toText(b.customerName).trim() || "Guest";
    if (name.length >= 200) name = name.slice(0, 199);
    const phone = toText(b.customerPhone).trim() || "Not provided";
    const meals = b.mealOptions || {};
    return {
      id: b.id,
      roomId: b.roomId ?? null,
      roomTitle: toText(b.roomTitle, "Unknown room"),
      checkInDate: toDateText(b.checkInDate),
      checkOutDate: toDateText(b.checkOutDate),
      headCount: Math.max(1, Math.round(toNumber(b.headCount, 1))),
      customerName: name,
      customerEmail: toText(b.customerEmail),
      customerPhone: phone,
      preferredContactMethod: method,
      mealOptions: {
        breakfast: !!meals.breakfast,
        lunch: !!meals.lunch,
        dinner: !!meals.dinner,
      },
      discount: toNumber(b.discount),
      totalPrice: Math.max(0, toNumber(b.totalPrice)),
      status,
      createdAt: toIso(b.createdAt) ?? new Date(0).toISOString(),
    };
  });
  await upsert("bookings", bookings);
  console.log(`bookings: ${bookings.length}`);

  const emails = [];
  for (const b of bookingDocs) {
    const snap = await firestore.collection("bookings").doc(b.id).collection("emails").get();
    for (const e of snap.docs) {
      const d = e.data();
      emails.push({
        // Deterministic id so re-runs don't duplicate the log.
        id: uuidFromString(`${b.id}/${e.id}`),
        booking_id: b.id,
        type: toText(d.type, "status_update"),
        status: d.status ?? null,
        message: d.message ?? null,
        sentTo: d.sentTo ?? null,
        sentAt: toIso(d.sentAt) ?? new Date().toISOString(),
      });
    }
  }
  await upsert("booking_emails", emails);
  console.log(`booking_emails: ${emails.length}`);

  // Admins
  const adminDocs = await readCollection("admins");
  let adminCount = 0;
  for (const a of adminDocs) {
    let email;
    try {
      email = (await admin.auth().getUser(a.id)).email;
    } catch (error) {
      warn(`admin ${a.id}: not found in Firebase Auth (${error.message})`);
      continue;
    }
    if (!email) {
      warn(`admin ${a.id}: has no email address, skipped`);
      continue;
    }
    adminCount++;
    if (DRY_RUN) {
      console.log(`  admin: ${email}`);
      continue;
    }
    const userId = await ensureSupabaseUser(email);
    const { error } = await supabase
      .from("admins")
      .upsert({ user_id: userId, email });
    if (error) throw new Error(`admins: ${error.message}`);
    console.log(`  admin: ${email}`);
  }
  console.log(`admins: ${adminCount}`);

  console.log(
    `\nDone${DRY_RUN ? " (dry run)" : ""}. ${warnings.length} warning(s).`,
  );
  if (warnings.length) process.exitCode = 2;
};

// Finds the Supabase auth user with this email, or creates one with no
// password (email already confirmed).
const ensureSupabaseUser = async (email) => {
  const wanted = email.toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const found = data.users.find((u) => (u.email || "").toLowerCase() === wanted);
    if (found) return found.id;
    if (data.users.length < 1000) break;
  }
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user.id;
};

// RFC 4122-shaped UUID derived from a string (stable across runs).
function uuidFromString(value) {
  const h = createHash("sha256").update(value).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

main().catch((error) => {
  console.error("\nMigration failed:", error.message);
  process.exit(1);
});
