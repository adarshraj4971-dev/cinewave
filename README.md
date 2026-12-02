# Cinewave

Cinewave is a static HTML/CSS/JavaScript client that uses a Supabase project you own for authentication and PostgreSQL data. The browser only uses the project's public anon key; row-level security in `schema.sql` protects private data and admin actions.

## Set up your own backend

1. Create a free project at [supabase.com](https://supabase.com/) and wait for its database to finish provisioning.
2. In the Supabase dashboard, open **SQL Editor**, paste all of `schema.sql`, and run it once. It creates the tables, starter catalog, sign-up profile trigger, and row-level security policies.
3. Open **Project Settings → API**. Copy the Project URL and the `anon`/publishable key into `supabase-config.js`.
   - These two values are intended to be public in a browser app.
   - Never put a `service_role` or secret key in this project or in frontend code.
4. In **Authentication → URL Configuration**, set the local URL and your eventual deployed domain as allowed redirect URLs. Set the site URL to your local development URL while testing.
5. Create your account through Cinewave's **Sign in → Create an account** form. Confirm the email if Supabase requests it.
6. To make your account an administrator, run this in the Supabase SQL Editor, replacing the email:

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

The workflow in `.github/workflows/pages.yml` publishes the static site to GitHub Pages whenever a commit is pushed to `main`. It copies only the four browser files into the published artifact; the database schema and project notes are not part of the deployed site.

1. Create a **public** GitHub repository and add the site files plus `.github/workflows/pages.yml`.
2. In the repository, open **Settings → Pages** and choose **GitHub Actions** as the build and deployment source.
3. Open **Actions** and wait for “Deploy Cinewave to GitHub Pages” to finish. GitHub shows the public URL in **Settings → Pages**.
4. In Supabase **Authentication → URL Configuration**, set the Site URL to the Pages URL and add that URL as an allowed redirect URL.
5. For future changes, commit and push to `main`; the workflow will redeploy automatically.

The free plans have storage, bandwidth, request, and inactivity limits. This version manages a catalog and user watchlists; it does not host or stream movie files. Only use artwork and video content you have permission to publish.
