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

Importing never overwrites. Records MechLab already holds are skipped, and only new ones are added,
so several people can import their latest copy of the same file. A record counts as the same when:

- equipment / write-off: same lab and stock code (or the same name, when the row had no code);
- teaching materials: same lab, item name and quantity;
- faulty reports: same lab, code or name, problem and reported date.

If a file lists the same record twice, both copies are kept. *Replace all data* (admin only) still
clears everything first.

## Editing an original asset workbook

Use **More → Edit asset stocklist** to open an `.xlsx` workbook in the browser and:

- edit cells (values and formulas);
- **+ Column**: add a column after the last used one. Its heading goes on the selected row, or on the
  detected heading row, and copies the neighbouring heading's style;
- **+ Tab**: add a *Teaching Materials*, *Asset Write Off*, *Equipment List* or blank tab. Module tabs can be
  pre-filled with MechLab's records for the labs in the file, or for all labs;
- **Save as new file**: download the result under a new name. The original file is never changed;
- **Add to MechLab**: import the edited workbook, including its new tabs, with the duplicate check above.

The workbook stays in the browser until one of these actions. Existing sheets, layout, styles, formulas,
images and comments are kept, and nothing is moved or renumbered. Excel recalculates formulas when the
file is opened. Shared-formula anchor cells must remain formulas; replace them with another formula
starting with `=`, rather than a fixed value.

## Faulty report form

A faulty record holds every field of the *Report on Faulty Equipment* form (TAR/FOET/LAB/01).

- **Signatures**: the technician signs in the *Reported by (Lab Staff)* box right above **Submit report**
  (a new report without a signature asks first). Once submitted, the report shows the other three boxes
  (Verified by before repair, Verified by after repair, Approved by) for the lab officer / academic staff
  and the Associate Dean. Each signature is drawn with a finger, mouse or pen, with the signer's name.
  Signatures are saved with the record and stored in the `signatures` table (migration `0003`), not in the
  shared data download.
- **Repair status**: the paper form has no status box, so the form has none either. A report is
  *Pending Repair* until someone signs *Verified by (after repair)* or *Approved by*, then *Repaired*.
- **PDF**: saving a new faulty report makes the two-page landscape form as a PDF straight away (generated in
  the browser with jsPDF, `public/vendor/jspdf.umd.min.js`) and downloads it. Open and Share are offered too.
  An existing report gets the same PDF from **PDF** on its edit screen, or after saving changes.
- The extra form fields are stored in `items.details` (migration `0002`) and are included in the Excel
  export and import.
