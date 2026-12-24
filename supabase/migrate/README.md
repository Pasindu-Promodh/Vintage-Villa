# Firebase → Supabase migration

Everything the website and admin dashboard need from the backend lives in `../` (this repo's `supabase/` folder):

- `migrations/` sets up the database tables, security rules (RLS) and the public `gallery` storage bucket.
- `functions/` holds the Edge Functions: `create-booking`, `send-status-email` and `whatsapp-session-webhook`.
- `migrate/` (this folder) is a one-off script that copies the existing Firebase data across.

## 1. Create the Supabase project

On the Supabase dashboard, create a new project. A region close to Sri Lanka, such as Singapore or Mumbai, works well. Then link it and push the schema:

```sh
cd Vintage-Villa
supabase link --project-ref <project-ref>
supabase db push
```

## 2. Secrets and functions

These are the same values the Firebase functions used.

```sh
supabase secrets set ADMIN_EMAIL=... ADMIN_PASSWORD=<gmail app password> \
  GREEN_API_ID_INSTANCE=... GREEN_API_TOKEN_INSTANCE=... WHATSAPP_NOTIFY_PHONE=... \
  SESSION_ALERT_EMAILS=a@x.com,b@y.com WHATSAPP_WEBHOOK_TOKEN=<long random string>
# Optional: only if ADMIN_EMAIL isn't Gmail. Port 465 only; 25 and 587 are blocked.
# supabase secrets set EMAIL_SMTP_HOST=smtp.zoho.com EMAIL_SMTP_PORT=465

supabase functions deploy
```

Then go to Green API → instance settings and set the webhook URL to:
`https://<project-ref>.supabase.co/functions/v1/whatsapp-session-webhook?token=<WHATSAPP_WEBHOOK_TOKEN>`

## 3. Auth settings (dashboard → Authentication)

- **Sign In / Providers:** turn off "Allow new users to sign up". Admins are created by the script below.
- **URL Configuration:** set the Site URL to `https://admin.vintagevilla.lk`, and add `http://localhost:5173` to the redirect URLs.
- **Emails → SMTP Settings:** turn on custom SMTP using the same Gmail address and app password (host `smtp.gmail.com`, port `465`). Without it, Supabase only sends "Forgot password?" emails to members of your Supabase team.

## 4. Copy the data

1. Go to Firebase console → Project settings → Service accounts → **Generate new private key**. Save the file in this folder; `*.json` files here are ignored by git.
2. Create `.env` in this folder:

   ```
   GOOGLE_APPLICATION_CREDENTIALS=./<downloaded-key>.json
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service_role / secret key>
   ```

3. Run it:

   ```sh
   npm install
   node --env-file=.env migrate.mjs --dry-run   # read + check only
   node --env-file=.env migrate.mjs
   ```

Photos can't be copied while Firebase billing is off, because Firebase Storage returns HTTP 402. Either turn billing back on just long enough to run the script, or run with `--skip-storage` and upload the photos again from the admin dashboard.

The script is safe to re-run. Run it once more just before switching over, so it picks up any bookings made in the meantime.

## 5. Point the sites at Supabase

In both Netlify sites (site + admin), set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable/anon key), then deploy the `supabase-migration` branch.

Admins sign in with email + password. Firebase passwords can't be copied, so each admin sets a new password once, either with **Forgot password?** or set for them in the Supabase dashboard (Authentication → Users).
