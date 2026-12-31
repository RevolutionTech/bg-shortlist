# Deployment

Production runs on Vercel. See [0008](decisions/0008-deployment.md) for why. After the one-time setup below, each push to `main` deploys when CI passes (`.github/workflows/deploy.yml`).

The Supabase project is shared with where-to-play (see [0003](decisions/0003-access-model.md)). This repo migrates only the `bg_shortlist` and `bg_shortlist_api` schemas. Its migration history is in `bg_shortlist_migrations.__drizzle_migrations`, so it does not touch the migration history of where-to-play.

## One-Time Setup

### Supabase

You need two connection strings. They are the same ones that where-to-play uses. Find them under **Connect** in the Supabase dashboard.

- **Transaction pooler** (port 6543): for the Vercel function.
- **Session pooler** (port 5432): for migrations in GitHub Actions. GitHub runners have no IPv6, so they cannot use the direct connection.

### Vercel

1. The project `bg-shortlist` exists. Keep the root directory at the repo root. `vercel.json` sets the build.
2. Under **Settings → Environment Variables**, add these for **Production**:
   - `DATABASE_URL`: the transaction pooler connection string.
   - `ORGANIZER_USER_ID`: the ID of the organizer in Supabase Auth. The server does not start without it.
   - `SUPABASE_URL`: the URL of the Supabase project. The server reads the public keys from `$SUPABASE_URL/auth/v1/.well-known/jwks.json` to check the organizer's token.
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`: the URL and the publishable key of the Supabase project. `vercel build` puts them into the client bundle, so set them before the first build.
   - `VITE_ENABLE_PASSWORD_SIGN_IN`: set it to `true` for the first deploy with Google sign-in, so that the organizer is not locked out if Google sign-in fails. Set it before that deploy, because `vercel build` puts it into the client bundle. Remove it later (see [Google sign-in](#google-sign-in)).
   - Do not set `SUPABASE_JWT_SECRET`. It is only for local Supabase. When it is set, the server checks tokens with it and ignores the public keys.
3. Create an access token under **Account Settings → Tokens**. You can use the token of where-to-play.
4. Read `orgId` and `projectId` from `.vercel/project.json`. If the file is missing, run `pnpm dlx vercel link` from the repo root. Git ignores this file.

### GitHub

In **Settings → Environments → production**, add these secrets:

- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. The token and the organization ID can be the same as in where-to-play. The project ID is different.
- `DATABASE_URL`: the session pooler connection string.

Then run the **Deploy** workflow from the Actions tab.

### Domain

1. In Vercel, open **Settings → Domains** and add the domain. Vercel shows the DNS records that it needs.
2. At the DNS provider, add them:
   - For a subdomain (`shortlist.example.com`): a `CNAME` record with the value that Vercel shows.
   - For the bare domain (`example.com`): an `A` record with the IP address that Vercel shows, or an `ALIAS` record.
3. Wait until Vercel shows the domain as valid. Vercel then issues the HTTPS certificate.

There is no health check. The daily health check of where-to-play keeps the shared Supabase project active.

## Google sign-in

The organizer signs in with Google. See [0009](decisions/0009-google-sign-in.md) for why.

Google sign-in keeps the same Supabase user, and so the same `ORGANIZER_USER_ID`, only when the Google email is the same verified email as the existing organizer account.

1. where-to-play owns the Google provider settings of the shared project. Confirm that the provider is on. If it is off, the button opens an error page of Supabase.
2. In Supabase, add `https://<production domain>/sign-in` to **Authentication → URL Configuration → Redirect URLs**. Supabase compares the full URL, so the domain alone is not enough. If the URL is not in the list, Supabase sends the user to the Site URL, which can be where-to-play. Do not change the Site URL without checking where-to-play, because both apps share it.
3. Sign in with Google in production, and confirm that the games page loads.
4. In Supabase, confirm that there is still one organizer user, now with the providers `email` and `google`. If there is a second user, set `ORGANIZER_USER_ID` to the ID of the Google user and redeploy.
5. Remove `VITE_ENABLE_PASSWORD_SIGN_IN` from production and redeploy. The email provider in Supabase can then be turned off, which removes password attacks. That setting applies to the whole project, so check where-to-play first.

## Operations

- **Deploy by hand:** run the **Deploy** workflow from the Actions tab.
- **Roll back:** in Vercel, open **Deployments**, select an earlier production deployment, and select **Promote**. A rollback does not undo migrations.
- **Logs:** in Vercel, open the project and select **Logs**.
