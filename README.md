# MechLab: Mechanical Lab Inventory

A web app (installable as a phone app) for managing lab equipment, teaching material orders,
faulty/repair reports and asset write-offs across lab locations. Every staff member sees the
same data, stored in a Cloudflare D1 database.

```
public/              the website (HTML, CSS, JS, icons, service worker)
functions/api/       the backend API (Cloudflare Pages Functions)
migrations/          database schema for D1
scripts/             helper scripts (icon generator)
wrangler.toml        Cloudflare configuration
```

## Sign-in

- **Team password** (`APP_PASSWORD`): staff sign in with their name and this password.
  Their name is written in the activity log for every change.
- **Admin password** (`ADMIN_PASSWORD`, optional): admins can also delete a lab location and
  replace all data with an imported file. If it is not set, everyone is an admin.
- Changing a password signs out everyone who used the old one.

## First-time deploy to Cloudflare

You need a Cloudflare account and Node.js. Run these in this folder:

```powershell
npm install
npx wrangler login                       # opens the browser to sign in to Cloudflare
npx wrangler d1 create mechlab-db        # prints a database_id
```

1. Put the printed `database_id` into `wrangler.toml`.
2. Create the tables: `npx wrangler d1 migrations apply mechlab-db --remote`
3. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, pick this
   repository. Framework preset: *None*. Build command: *(empty)*. Build output directory: `public`.
4. In the new Pages project: **Settings → Variables and Secrets**, add as *Secret* (Production):
   - `APP_PASSWORD`: the staff password
   - `ADMIN_PASSWORD`: the admin password
   - `SESSION_SECRET`: a long random string (for example the output of
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
5. **Deployments → Retry deployment** so the secrets take effect.

The D1 binding (`DB`) comes from `wrangler.toml`. After this, every push to `main` deploys automatically.

## Local development

```powershell
npm install
copy .dev.vars.example .dev.vars          # then edit the passwords
npm run db:migrate:local
npm run dev                               # http://localhost:8788
```

## Changing the app

- Bump `VERSION` in `public/sw.js` with every release, so installed apps pick up the new files.
- Bump `APP_VERSION` in `public/app.js` to show the new version under More → About.
- Schema changes: add a new numbered file in `migrations/`, then run
  `npm run db:migrate:remote`. Never edit a migration that has already been applied.

## Import formats

More → Import accepts `.xlsx`, `.xls` and `.csv`:

- Files exported by this app (sheets *Equipment List*, *Teaching Materials*, *Faulty Report*, *Asset Write Off*).
- TAR UMT asset stock lists: one sheet per room code (e.g. `N101A`), with a
  *Description of Stock Items* header row.
- CSV rows: `location, category, code, name, extra`.

## Editing an original asset workbook

Use **More → Data Management → Edit Asset Stocklist (.xlsx)** to edit cells in an existing
workbook and download a separate copy. The editor runs in the browser; it does not upload the
workbook to the API or save it in D1. It edits values only within each worksheet's existing range,
so rows and columns are not inserted or removed. The original worksheet layout, styles, formulas,
images and comments are retained. Excel recalculates formulas when the downloaded workbook is
opened. Shared-formula anchor cells must remain formulas; replace them with another formula
starting with `=`, rather than a fixed value.
