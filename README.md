# Cokorda Photography

My photography portfolio, built with React and Vite. You can browse the galleries and scroll through each collection horizontally. There's also an admin page for uploading photographs and managing galleries.

The site uses Tailwind CSS for styling, Framer Motion for animations, and Supabase for login, gallery data, and image storage.

## Running it locally

You'll need Node.js 22.12 or newer, npm, and a Supabase project.

```bash
npm ci
cp .env.example .env.local
```

Fill in `.env.local` with your own settings:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
VITE_ADMIN_USERNAME=your-username
VITE_ADMIN_EMAIL=owner@example.com
```

Use the Supabase project URL without `/rest/v1/` at the end. The admin username is an alias for an existing Supabase email/password account, so the password is still checked by Supabase. There's no signup page on the website.

These `VITE_` values are visible in the browser, including the email used for the alias. Use a publishable or anon key here, never a secret/service-role key or a password. `.env.local` stays out of Git.

Then start the site:

```bash
npm run dev
```

The address is usually `http://localhost:5173`. Restart Vite if you change the environment settings.

## What's working

The homepage loads separately from gallery and admin code. The gallery grid shares published cover summaries with the menu. Project pages request the selected collection and load menu entries on demand. Images have loading placeholders and failure states, and later photos load lazily.

In the admin dashboard, you can:

- Create a gallery as a draft, with just a name to start.
- Upload multiple photos when creating a gallery, add captions, and arrange their order before saving.
- Add multiple photos to an existing gallery, with optional captions.
- Reorder saved photos by dragging or using the arrow buttons, then choose Save order. This needs `supabase/migrations/20261212_reorder_gallery_photos.sql` after both Trash migrations.
- Edit a saved photograph’s caption or move it to Trash. Restore it later, or permanently delete its record with a separate confirmation. Trash requires the photo-Trash migration; stored image files are retained. Replace or remove a photo’s gallery cover before moving it to Trash.
- Rename, publish, unpublish, or move a gallery to Trash. Restore it with its original publication status, or permanently delete it after confirmation.
- Upload a separate cover, replace or remove it, or use one of the gallery's photos as the cover.
- Adjust cover framing by dragging or using position sliders (requires the cover-position migration).

Uploads accept JPEG and PNG files up to 20 MiB each. They're converted to WebP in the browser, keeping their proportions. Photos are resized to a maximum 2400px longest edge; covers use 900px.

Separate photo names, descriptions and alt text still need to be connected. Caption editing uses the existing caption field; it does not require a database migration. Trash requires the photo migration (`supabase/migrations/20261014_photo_trash.sql`), then the gallery migration (`supabase/migrations/20261015_gallery_trash.sql`). Review and apply them separately before using Trash. Galleries and photos stay until you restore or permanently delete them. Moving a gallery to Trash preserves its collection; permanently deleting it removes all its photo records, including individually trashed photos.

### Google Drive draft imports

Once configured, put a folder named `/beach` directly inside the private Drive inbox to create a **Beach** draft. The slash is part of the folder name. Folders without it and folders nested deeper are skipped. Open **Admin → Google Drive Drafts → Scan now** to check immediately, or wait for the daily production scan.

Preview photos, pick up to 200 JPEGs or PNGs, add captions, and select a cover before clicking **Upload & Publish**. Files stay in Drive until you approve the upload; the public gallery appears after the optimized copies are uploaded. A published Drive folder is not imported again.

To enable imports:

1. Apply [`20261211_drive_gallery_drafts.sql`](supabase/migrations/20261211_drive_gallery_drafts.sql) after the existing Supabase migrations.
2. Enable the Google Drive API in a Google Cloud project and create a dedicated service account. Share the inbox folder with the service account's email as **Viewer**. Keep the folder private and set the folder ID (the part after `/folders/` in the link), account email, and private key in Vercel using the `DRIVE_` variables in [`.env.example`](.env.example).
3. In the same Vercel environment, set `DRIVE_IMPORT_ADMIN_ID` to the owner's UUID from **Supabase → Authentication → Users**, `SUPABASE_SERVICE_ROLE_KEY` to the server-only service-role key, and `CRON_SECRET` to a random secret. None of these variables should use the `VITE_` prefix.
4. To test locally, link the existing Vercel project and run `npx vercel env run -e development -- npx vercel dev` to pass the Development settings to the API. Open the printed URL and use **Scan now**. You can also test **Scan now** in a controlled Vercel Preview. Vercel runs the scheduled scan only on production; `npm run dev` alone does not run the importer API.

## A few things still to finish

The admin login works, but owner-only permissions still need to be verified and enforced on the backend. The policies in `supabase/schema.sql` allow every authenticated account to manage content. The username alias and React route guard don't replace database and Storage permissions.

The bucket is public, so marking a gallery as a draft or unpublishing it doesn't make its image URLs private. When creating a published gallery manually, the app saves a draft, inserts the photographs, then publishes. These are separate requests. If a save is interrupted, refresh and check for a draft or published gallery before trying again.

Old covers and uploaded files are kept when a cover is replaced or a gallery is deleted. This avoids accidentally removing a photograph used elsewhere, but file cleanup is still pending. Keep the original files in `public/images/` until they're backed up and any migration has been checked.

## Supabase

Cover framing needs the additive migration in `supabase/migrations/20261013_gallery_cover_position.sql`. Review it against your live schema before applying it. Existing galleries default to centered framing, and public reads fall back to the old schema until the columns are added. This migration does not change image files, buckets, or authorization policies.

The schema reference is in `supabase/schema.sql`. It describes the `galleries` and `photos` tables, their policies, and the `portfolio-images` bucket.

Check your existing Supabase setup before running that file. It isn't a migration history, and rerunning its policy statements can fail. The SQL in this repo also doesn't tell you which policies are currently deployed.

## Pages

| URL | Page |
|---|---|
| `/` | Homepage |
| `/gallery` | Published galleries |
| `/project/:slug` | Photos in a gallery |
| `/admin/login` | Admin sign-in |
| `/admin` | Admin dashboard |

Selecting a gallery in the dashboard adds `?gallery=<id>` to the admin URL. A direct link preserves the selection through session restoration or sign-in. The old `/project-N` routes depend on `src/data/portfolio.js`, which is currently empty.

## Checks and build

```bash
npm run lint
node --test tests/*.test.mjs  # when the local regression suite is available
npm run build
```

The build goes into `dist/`. To look at it locally:

```bash
npm run preview
```

Set the frontend environment variables on your hosting platform before building. Changes to those variables need a rebuild. `vercel.json` rewrites React Router page URLs to `index.html` and leaves requests for JavaScript, assets, and `/api/` alone. When adding a page that needs to support direct links, add its rewrite here. For the Drive importer, run `npx vercel dev` locally or deploy the repository on Vercel so its API is included; serving `dist/` alone only serves the frontend. Vercel schedules the daily scan in production.

## Finding your way around

- `src/pages/` — public pages and the admin dashboard
- `src/components/` — navigation, horizontal galleries, forms, and loading placeholders
- `src/components/admin/` — admin cards, sidebar, dialogs, and cover controls
- `src/lib/` — Supabase calls, login helpers, and image processing
- `public/images/` — original local photographs, including the homepage image
- `tests/` — regression tests using mocked requests
- `docs/` — project notes and the audit

