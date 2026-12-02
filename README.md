# Cinewave

Cinewave is a static HTML/CSS/JavaScript client that uses a Supabase project you own for authentication and PostgreSQL data. The browser only uses the project's public anon key; row-level security in `schema.sql` protects private data and admin actions.

## Set up your own backend

1. Create a free project at [supabase.com](https://supabase.com/) and wait for its database to finish provisioning.
2. In the Supabase dashboard, open **SQL Editor**, paste all of `schema.sql`, and run it once. It creates the tables, starter catalog, sign-up profile trigger, and row-level security policies.
3. Open **Project Settings → API**. Copy the Project URL and the `anon`/publishable key into `supabase-config.js`.
   - These two values are intended to be public in a browser app.
   - Never put a `service_role` or secret key in this project or in frontend code.
4. In **Authentication → URL Configuration**, set the Site URL to `https://adarshraj4971-dev.github.io/cinewave/` and add it, plus your local development URL, to the redirect URL allow list.
5. In **Authentication → Sign In / Providers → Email**, enable email confirmations. Cinewave sends the confirmation link back to the page URL where sign-up started.
6. To enable Google sign-in:
   - In Google Cloud Console, create a **Web application** OAuth client and add the Supabase callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI.
   - In Supabase **Authentication → Sign In / Providers → Google**, enable the provider and enter the Google client ID and client secret. Keep the client secret in Supabase; do not put it in this website.
   - Add the Cinewave URL to Supabase's allowed redirect URLs. A user's first Google sign-in creates their Supabase account; Google handles email verification, so no separate Cinewave confirmation email is sent for Google sign-in.
7. Create your email/password account through Cinewave's **Sign in → Create an account** form and click the confirmation link in your inbox.
8. To make your account an administrator, run this in the Supabase SQL Editor, replacing the email:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = (
     select id from auth.users where email = 'YOUR_EMAIL@example.com'
   );
   ```

   Do not add a public admin sign-up or expose the service-role key. Admin permissions are checked again by database RLS policies.

## Run locally

Because browser modules and authentication need an HTTP origin, do not open `index.html` directly as a `file://` URL. From this folder, run:

```powershell
npx.cmd --yes http-server . -p 8080
```

Then open `http://localhost:8080`. If you already have Node.js, `npx` can run the server without adding project dependencies.

## Publish with GitHub Pages

The public Cinewave site is published from the `main` branch on GitHub Pages. Commit and push site changes to `main`; GitHub Pages automatically rebuilds the site.

1. Create a **public** GitHub repository and add the site files.
2. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, then select `main` and the repository root (`/`).
3. Open **Actions** and wait for the Pages deployment to finish. GitHub shows the public URL in **Settings → Pages**.
4. In Supabase **Authentication → URL Configuration**, set the Site URL to the Pages URL and add it as an allowed redirect URL.

The free plans have storage, bandwidth, request, and inactivity limits. This version manages a catalog and user watchlists; it does not host or stream movie files. Only use artwork and video content you have permission to publish.
