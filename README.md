# Sitio Verde POS — Netlify + Supabase edition

Static front end (no build framework) on **Netlify**, database/auth/file storage on **Supabase**, code on **GitHub**.
Converted from the Flask app: all business rules (split payments, tiered buffet pricing, discount approval, inventory
deduction/void restock, tabs/merge/transfer, reservation lifecycle, shifts, refunds) now live in Postgres functions in
`supabase/schema.sql`, so they are enforced server-side, not just in the browser.

## Deploy (about 10 minutes)

1. **Supabase** → new project → *SQL Editor* → paste all of `supabase/schema.sql` → Run.
2. **Supabase → Authentication → Users → Add user** (tick *Auto Confirm*). **The first user created becomes the admin.**
   Optionally turn off public sign-ups: *Authentication → Providers → Email → disable "Allow new users to sign up"*.
3. **GitHub** → push this folder to a repo.
4. **Netlify** → *Add new site → Import from Git* → pick the repo (settings are read from `netlify.toml`).
   Add environment variables (Site configuration → Environment variables):
   | Name | Value (Supabase → Project Settings → API) |
   |---|---|
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_ANON_KEY` | `anon` public key |
   | `SUPABASE_SERVICE_ROLE_KEY` | `service_role` key — **secret**, used only by the staff-account function |
5. Deploy, open the site, sign in with the admin user. Add staff under **Staff**.

Local test: put your URL/anon key in `public/js/config.js` and serve `public/` (e.g. `npx serve public`).
The staff-account function needs `netlify dev`.

## Payment QR codes
`public/img/qr-gcash.jpg` and `public/img/qr-psbank.jpg` are shown in the POS when a payment line is set to **GCash** or **Bank Transfer**.
To use a different QR for a branch, replace those two files (same names) before deploying that branch.
GCash and Bank Transfer payments require a reference number and a proof-of-payment upload.

## Data & Reset (admin → Data & Reset)
Download everything as one JSON file, or any table as CSV. Reset has two levels (both require typing RESET, and both also delete uploaded proof files):
- **Clear sales & reservations** — keeps menu, prices, customers, stock quantities, staff and settings.
- **Full reset** — also wipes customers, menu, inventory and suppliers back to the sample defaults.
Staff accounts and settings are never deleted.

## Deleting and downloading in the POS
- **Sales History → Download (CSV)** exports the sales (with their payments); **Data & Reset** has every table plus a full JSON file.
- **Open any sale → Delete** (admin) permanently removes that one sale and returns its stock. Use **Void** if you want to keep a record.

## Updating an existing database
Prefer the migration file above for an existing project. `schema.sql` is also safe to re-run on an existing project.

## What changed vs. the Flask version
- Login is by **email + password** (Supabase Auth) instead of username. Lockout/brute-force protection is Supabase's built-in rate limiting.
- Receipts print from the browser (80 mm layout, *Print → Save as PDF*). Reports export **CSV** and print to PDF; the Excel/PDF server exports were dropped.
- Proof-of-payment files go to a **private** Supabase Storage bucket (`proofs`), opened via 5-minute signed links.
- Tables, Kitchen and Shift screens were removed; the app is now POS, reservations, customers, sales history and admin tools.
- Backup button exports JSON; use Supabase's own backups for real disaster recovery.

## Repairs made while converting
- Netlify can't run Flask/gunicorn, and SQLite/uploaded files vanish on serverless — replaced with Postgres + Storage.
- Removed the duplicate `sitio_verde_fixed/` copy (identical code) and the unused imports flagged by pyflakes.
- Queue numbers reset per Manila day (was server-timezone dependent); stock check, deduction and sale insert are now one atomic transaction (no more race that could oversell stock).
- Row Level Security on every table; staff can't write sales/payments/inventory directly, only through the functions.
- **Privacy:** the original zip contained two uploaded payment-proof images committed in `app/static/uploads/` (publicly served). They are NOT included; delete them from your old GitHub repo history if it is public.
- Not carried over: VAT is still 0 and this is not a BIR-accredited POS (same caveat as the original README).

## Tested / not tested
- `schema.sql` was run against a real Postgres 16 (Supabase auth/storage stubbed): checkout, stock rejection, approval, void/restock, refunds, tabs, reservations + final billing, shifts, dashboard/report functions.
- Front-end JS passes syntax and undefined-variable linting, but **I could not click through it in a browser** here. Expect to report small UI bugs on first run.

## v3 revisions (2026-12-04): guest categories, categorized billing, staff names, customer counts

**Upgrading an existing Supabase project (keeps all data):** open *SQL Editor*, paste `supabase/migrations/2026-12-04_guest_categories.sql`, Run.
It only adds columns/tables/price rows and replaces functions; it is safe to run twice. Do **not** reset the database.
New projects can still use `supabase/schema.sql` (it contains the same changes). Then redeploy the site on Netlify.

- **Categories everywhere:** Adult, Senior Citizen, PWD, Kids, Kids PWD, Birthday Celebrant, Free. Rates: 599.00 / 479.20 / 479.20 / 449.00 / 359.20 / 0 / 0
  (`buffet_tiers`; Kids PWD was added at 80% of each package's Kids price - editable under Menu / Products. Birthday and Free are always 0.)
- **Assigned staff:** the reservation form lists active accounts plus names added with *+ Add new staff name*. Admins rename / hide / delete names on the Staff page. No login needed.
- **Check-in:** records the 7 categories; total actual pax is calculated. `pax` (reserved) and `actual_pax` are stored separately.
- **Billing:** `final_billing()` calculates the bill on the server from the check-in breakdown, deducts *verified* down payments, and applies the admin-approval rule to the categorized bill.
  `checkout()` (POS) does the same and accepts zero-total sales. The browser only previews the numbers.
- **Old records:** reservations checked in before this update have no breakdown and nothing is invented. Open the reservation -> *Record guest breakdown* before billing. They count in the dashboard total as "no breakdown".
- **Dashboard "Today's Customers":** walk-in POS guests (not voided) + checked-in reservations (counted once, at check-in, by arrival time). Un-arrived bookings and the later billing of a reservation do not add guests. Philippine time (Asia/Manila). Reservation status chart is kept and labelled as bookings.
- **Sales history / receipts / reports / CSV:** each sale line stores its guest counts and the unit prices used (`sale_items.buffet_prices`). Reports show customers entered vs guests on paid sales and a daily customers-vs-sales table. Voided sales are excluded from sales totals; sales are labelled Paid / Awaiting approval / Voided.

### Tested (v3)
Real Postgres 16 + PostgREST + headless Chromium: legacy database upgraded by the migration (all rows preserved), 9 reserved / 7 actual example = 2,964.60, down-payment deduction, Kids PWD pricing, zero-cost POS sale, void handling, duplicate-count checks, staff-name add/hide, CSV exports, receipts, desktop (1366px) and phone (390px) layouts. Netlify deployment itself was not performed.
