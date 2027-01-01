# Clinica Medica 101 — Clinic Operating System

Patient acquisition and retention system for Clinica Medica 101 Center for Integrative Medicine
(Centuria Medical Makati): inquiries → booking → consultation → treatment → follow-up → measurement.

Mobile-first web app. One doctor/owner today, with roles ready for staff (Owner, Doctor, Front desk).

## Status

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Plan: data model, screens, Meta/Google setup | Done |
| 1 | Login + roles + 2FA, leads pipeline, saved Taglish scripts, booking calendar, Google Calendar sync | **Done** |
| 2 | Messenger webhook: auto-replies, quick replies, booking flow, human takeover, reminders | **Done** |
| 3 | Patient intake + pre-consult form, assessment notes, treatment plan + consent, session log | **Done** |
| 4 | Follow-up/recall, progress tracking, feedback, payments, receivables, receipts | **Done** |
| 5 | Weekly dashboard, Monday email, CSV export, audit log screen (AI assistant: awaiting owner decision) | **Done** |
| 6 | PostgreSQL, deployment (VPS + HTTPS), backup/restore, privacy tools, Taglish SOPs | **Done** |
| 7 | Sales funnel: public landing page (`/start`) with inquiry form into Leads, ad tracking links, page visits in the dashboard funnel | **In review** |
| 8 | Public clinic website (`/clinic` English, `/clinic/tl` Taglish): services, approach, doctor, fees, location, links to booking | **In review** |

## Inventory

**Inventory** (`/inventory`, desktop menu and More) tracks medicines, treatment supplies and products for sale. Stock on hand
is the sum of stock movements, never typed over: **Receive delivery** (quantity, total cost, supplier, invoice/OR, lot, expiry),
**Use or write off** (used in the clinic, expired/damaged), **Stock count** (records the difference as an adjustment), and
sales. The menu badge counts items at or below their reorder level; the **Alerts** tab also lists lots already expired or
expiring within 60 days (stock that expires first is assumed used first). **Purchases** shows deliveries per month by type.

- **Selling to a patient:** Patients → a patient → Billing → **Sell product / medicine** creates a normal charge (category
  *Product / medicine*) and takes the stock out in one step. Voiding that charge puts the stock back.
- **Roles:** everyone sees stock and can record use and sales; only Owner and Doctor see costs, add or edit items, receive
  deliveries, count stock and void entries (`inventory:read`, `inventory:write`, `inventory:manage`).
- **Accounting:** `purchasesTotal(from, to)` in `src/lib/inventory.ts` gives the stock purchases (whole pesos, both dates
  inclusive, voided skipped, split by medicine/supply/product). Product sales reach accounting through Charge and Payment.

## Business card & flyer

More → **Business card & flyer** (`/card`, also "Card & flyer" in the desktop menu; clinic staff only, needs login) shows
Dr. Irene Lim's business card (front and services back, tap to flip) and the trifold flyer (Taglish or English, outside or
inside), with downloads of the pictures and print PDFs. The files are in `assets/materials/` (not `public/`) and are served
only to logged-in users by `/api/materials/[file]`.

## Patient chart

Patients → a patient → **Chart** (Owner/Doctor only). After each consultation Doc uploads the chart's sections, **Patient Info Sheet** (pictures always become one PDF), **SOAP**,
**Lab results**, **Treatment** and **Prescription** (the reseta), as JPG, PNG or PDF (photos or scans), so a returning patient's history is in one place, newest first. Also from an appointment
("Upload sa chart"). Files are encrypted on disk, audit-logged, and included in privacy export and erasure.

- **Per date:** the Chart tab lists visit dates; opening one shows every upload for that day, from every section, even
  if uploaded at different times. "📖 Tingnan lahat ng file sa araw na ito" opens the day view: all pictures and every
  PDF page shown full size on one page (PDFs drawn in the browser with pdf.js), with buttons to the previous and next
  visit, so Doc scrolls instead of opening files one by one.
- **Never leaves the chart:** tapping a file opens it inside the app, over the chart; "← Bumalik sa chart" (or the phone's
  Back button) returns to the same date in the chart. No new tabs. Saving, editing and the day view also return to that date.
- **Online konsulta:** a patient who only consulted online gets a chart too. The patient record is made from the
  konsulta the first time Doc answers (or with "📁 Gumawa ng chart" on an older konsulta), and every answered konsulta
  shows in the chart's **Online konsulta** section on the day Doc answered: Doc's answer, the e-reseta and the patient's
  and Doc's files (`src/lib/consult/chart.ts`). Screenshots of a konsulta outside the app can be uploaded to that section.
- **Camera:** each section has "📷 Kunan ng picture" (phone camera). Pictures are shrunk on the phone, shown as pages,
  and saved as one PDF per section (`src/lib/chart-pdf.ts`, pdf-lib).
- **Add patient chart** (Patients → "+ Add patient chart", or "+ Add sa chart" on a patient): Doctor and staff can add a
  patient by hand (walk-in or old paper chart, with a duplicate-name check) and upload to the chart. Front desk can add
  files but can't open the chart (permission `chart:add`).
- **Search:** section tabs (Lahat, SOAP, Lab results, Treatment) and a search box find files by date, label, file name and,
  when **AI search** is on (owner, on the Chart tab, with a privacy confirmation; off by default), the words written in
  the file. The AI (same Anthropic key as Messenger) transcribes each new file in the background and in the reminders
  cron; the text is encrypted and used for search only (`src/lib/chart-ai.ts`).
- A wrong file, a whole entry, or the patient's whole chart can be erased (typed "BURAHIN" for entries and whole charts).
- **Auto-delete:** the reminders cron deletes a patient's chart after 5 years with no visit (chart entry, assessment,
  treatment session, online konsulta, or attended/upcoming appointment). Only the chart is deleted; the patient record stays
  (`src/lib/chart-retention.ts`).

## Online konsulta (AI assistant of the doctor)

`/konsulta` is a public, phone-first page where patients consult the doctor's AI assistant. Off until the owner turns it
on under More → Online konsulta settings (with the doctor's consent confirmed). Uses the same Anthropic key as the Messenger AI.

- Before the chat the patient consents (Data Privacy Act, AI processing by Anthropic, not for emergencies) and is told
  plainly that the assistant is an AI, not the doctor. Each konsulta is linked to a lead (or the Messenger lead it came from).
- The AI takes the history in the doctor's style. Code-level filters throw away any patient-facing reply that names a
  medicine, gives a dose, guesses a diagnosis, promises results or contains a link (`src/lib/consult/ai.ts`).
- Emergencies (regex, or the model's own flag) stop the AI: the patient sees ER / 911 / NCMH 1553 instructions and the
  doctor gets an email right away.
- "Ipadala kay Doc" creates an AI summary and suggested plan for the doctor only (**Konsulta → Para kay Doc**). The doctor
  edits the AI's draft reply, adds an e-reseta (generic names, PRC license and PTR from settings; dangerous drugs refused),
  and approves. Only then does the patient get a text/email/Messenger link to read it. The doctor can also ask the patient
  a follow-up question or close the konsulta without a reply.
- The patient's link only opens in the browser that started it, or after typing the same mobile number.
- **Turuan si Doc AI** (`/consults/train`): chat to teach the AI the doctor's style, questions, diagnostic reasoning (used for her questions and her private summary and draft, never told to the patient by the AI) and general advice; lessons
  are saved only on "Tandaan" and never include medicines or doses. After sending an edited reply the doctor can teach
  the AI from the difference between its draft and her final message.
- Messenger: when the konsulta is open, the menu gets "Online konsulta" and health questions get a button to it.
- **Konsulta inside Messenger** (default on, Settings → Online konsulta): "online" in the chat starts it there. The patient picks chat or
  video (and a video time from Doc's open slots), gives name, mobile, concern and consent, and pays in GCash (screenshot or reference no.)
  before it starts. Then their messages go to Doc's konsulta queue, and Doc's questions, the payment confirmation and her answer with the
  e-reseta link come back in the chat (`src/lib/consult/messenger-flow.ts`, `src/lib/consult/messenger.ts`). Through Botcake the app can't
  message first, so these show on the patient's next message (and a text/email tells them to reply in the chat).
- Chats, summaries, replies, e-reseta and uploads are encrypted, audit-logged, and included in privacy export and erasure.
  Daily AI cap in settings. SOP: [docs/sops/09-online-konsulta.md](docs/sops/09-online-konsulta.md).

## Run it locally

Requires Node.js 20+ and Docker (for the local PostgreSQL database).

```bash
npm install
cp .env.example .env      # then fill AUTH_SECRET, ENCRYPTION_KEY, CRON_SECRET (see comments in the file)
docker compose up -d db   # local PostgreSQL on 127.0.0.1:5432
npm run db:reset          # apply migrations + load FAKE demo data (wipes the local database)
npm run dev               # http://localhost:3000
```

Schema changes: edit `prisma/schema.prisma`, then `npm run db:migrate:new -- --name what_changed` and commit the
new folder in `prisma/migrations/`. Production applies them with `npm run db:migrate` during `deploy/update.sh`.

Demo logins (fake data only): `owner@example.com` and `frontdesk@example.com`, password `ChangeMe-Clinic-2026`
(override with `SEED_OWNER_PASSWORD`). The owner is asked to set up 2FA with an authenticator app on first login.

```bash
npm test                  # unit tests
npm run typecheck
```

## Tech

Next.js 15 (App Router) + TypeScript, Tailwind CSS, Prisma + PostgreSQL (migrations),
Auth.js credentials + TOTP 2FA, bcrypt. Timezone Asia/Manila, currency PHP.

## Privacy and security (Data Privacy Act, RA 10173)

- Health information (e.g. a lead's health concern) is encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`).
- Roles: Front desk can manage inquiries and bookings but never sees health information.
- Owner must use 2FA. Accounts lock for 15 minutes after 5 failed logins.
- Audit log records logins, views and edits of lead and appointment records (no health data in log details).
- Google Calendar receives only first name + last initial, time, and consultation type.
- All secrets live in environment variables. Never commit `.env`. Seed data is fake.

## Google Calendar sync

Set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (OAuth client, redirect URI `{APP_URL}/api/google/callback`),
then Settings → Google Calendar → Connect. Bookings push to Google immediately. Your own Google events
block those times from booking, and clinic events moved/deleted in Google update the appointment.
In production, call `GET /api/cron/google-sync` with header `Authorization: Bearer $CRON_SECRET` every 10–15 minutes.

## Messenger automation (Phase 2)

- Webhook: `{APP_URL}/api/webhooks/messenger` (verify token = `META_VERIFY_TOKEN`; every POST is checked against
  `X-Hub-Signature-256` with `META_APP_SECRET`). Subscribe the Page to `messages`, `messaging_postbacks`,
  `messaging_referrals`, `message_echoes`.
- New conversations create a lead automatically. `m.me/<page>?ref=<tracking code>` links tag the lead's campaign.
- Quick-reply menu: Paano ang consult?, Magkano ang fee?, Available schedule, Location, Mag-book, Kausapin ang doktor
  (Messenger caps button titles at 20 characters).
- Booking flow: privacy consent → consultation type → open slot → full name → mobile → booked + confirmation.
- Anything that looks medical or that the bot doesn't understand is never answered: the patient gets a safe hand-off
  reply, the conversation goes to **Inbox → Needs doctor reply**, and the doctor gets an email (no patient details).
- Human takeover: replying from the clinic inbox, or from the Facebook Page inbox, pauses the bot for that conversation.
- Reminders (`GET /api/cron/reminders` every 15 min with the cron secret): confirmation, day before, day of, plus
  automatic no-show detection and a re-booking message. Channel order: Messenger within 24h → Messenger utility
  template → email (clinic Gmail) → SMS (Semaphore, when `SEMAPHORE_API_KEY` is set). No messages between 8pm and 8am.
- Meta retired the CONFIRMED_EVENT_UPDATE tag on Feb 10, 2026. Reminders outside 24h use a UTILITY template
  (Settings → Messenger → "Create template on Meta"; needs the `page_utility_messaging` permission).
- Message text is encrypted at rest. Front desk cannot open Messenger conversations (they may contain health details).

## Consultation & treatment (Phase 3)

- **Convert lead → patient** from the lead page (no re-typing); patients get numbers like `CM-0001`.
- **Pre-consult form**: "Send intake form" creates a one-time link (valid 7 days) at `/intake/<token>`, optionally sent
  via Messenger. It collects demographics, chief complaint, history, medications, allergies, lifestyle, prior
  treatments and goals, and requires Data Privacy Act consent. Answers are encrypted; only the doctor/owner see them.
- **Assessments**: chief complaint (pre-filled from the form), symptoms, exam findings, investigations, results,
  findings explained, plus result uploads (PDF/images, 10 MB each), encrypted on disk in `UPLOAD_DIR`.
- **Treatment plans**: modalities × sessions × price with a live total, schedule, benefits, risks, alternatives.
  Status flow Draft → Proposed → Accepted → Started → Completed (or Declined/Cancelled). A plan **cannot be Started
  without a recorded informed consent** (date, explained by, acknowledgement, optional signed-form upload).
  Accepted plans are locked; changes mean a new plan.
- **Session log** per visit with progress notes.
- **Printable plan + cost estimate** for the patient at `/print/plans/<id>` (browser Print → Save as PDF). It never
  includes assessment notes.
- Front desk sees patient demographics and appointments only; clinical tabs, files and print pages are blocked.

## Follow-up & billing (Phase 4)

**Follow-up** (`/followups`, and the Follow-up tab on each patient)
- Follow-up schedule per patient: next session, reassessment, or check-in, with a due date. Logging a session can set the next date in the same form.
- Automatic reminders (run by the same `/api/cron/reminders` job, 9 AM–6 PM only): the day before or on the due date, then weekly while overdue, up to 3 times. Patients with a booking are skipped. A visit (attended appointment or logged session) closes follow-ups due up to a week later.
- **Missed sessions**: a started plan with no session for 14 days and nothing booked gets one reminder per gap.
- **Recall list**: patients with no visit for 90 days and nothing booked; "Send recall" sends the `recall_inactive` script and creates a check-in follow-up.
- Channel order for these: Messenger (within 24h) → email → SMS. Meta utility templates are used only for appointment reminders.
- All timings are in More → Follow-up & billing settings.

**Progress** (Progress tab, clinical roles only): a 0–10 rating of the main complaint per visit, entered on its own or when logging a session, shown as a trend chart plus a table.

**Feedback**: after an attended consultation the patient gets a one-time link (`/feedback/<token>`, 14 days) with a 1–5 rating, comment, and an optional testimonial consent with how they want to be named. Comments are encrypted and only Owner/Doctor can read them. The owner can stop using any testimonial.

**Billing** (Billing tab on each patient, and `/billing`)
- Charges per visit (one click from an attended appointment, or per session from the session log), and prepaid **packages** whose sessions are used up from the session log.
- Payments: Cash, GCash, Maya, Credit card (reference number required for non-cash), optional BIR official receipt number. Partial payments and advance payments work; payments are applied to the oldest unpaid charge first.
- Printable **acknowledgement receipt** (AR-YYYY-00001), with amount in words. It is not a BIR official receipt.
- Reports: daily collections (front desk can see), receivables per patient with 0-30 / 31-60 / 61-90 / 90+ aging, and a monthly report compared with the previous month (Owner/Doctor).
- Only the Owner can void a payment or charge, with a reason; voids stay visible.
- Amounts are whole pesos.

## Dashboard, reports & audit (Phase 5)

**Weekly dashboard** (home screen, Owner/Doctor): pick a week or month, compared with the previous one.
- New inquiries, consultations booked (reschedules not double-counted), patients who attended + no-show rate, patients who started treatment, patients who returned for follow-up, amount collected, outstanding receivables at period end.
- Last-8-weeks trend of inquiries vs attended.
- Funnel by source and by campaign: of the inquiries that came in during the period, how many booked, attended, started treatment, and how much they have paid so far, with the conversion % between each stage.
- Reach (views/likes) is typed in per campaign per week under More → Campaigns and shown in its own box, apart from outcomes.

**Monday email**: the reminders cron sends last week's summary once on Monday from 7 AM to the clinic Gmail (or the address set in More → Reports & exports). Numbers only, no patient names. "Send now" button for testing.

**CSV exports** (`/api/export/<kind>`): dashboard (Owner/Doctor), and leads, appointments, payments, receivables, follow-ups (Owner only). No health information in any export. Excel opens them directly; for Google Sheets use File → Import → Upload. Every export is written to the audit log.

**Audit log** (More → Audit log, Owner): filter by date, user, action and record type; click a record id to see its full history; export to CSV.

## Deployment & operations (Phase 6)

- **Guide (Taglish):** [docs/DEPLOY.md](docs/DEPLOY.md). DigitalOcean Singapore 2 GB droplet, Ubuntu 24.04, GoDaddy A
  record `app` → server IP, served at `https://app.clinicamedica101.org`.
- `deploy/setup-server.sh <domain>`: one-time server setup (Node 22, PostgreSQL, Caddy with automatic HTTPS, systemd
  service, timers for reminders/Google sync/daily backup, firewall, fail2ban, automatic security updates). Generates
  all secrets into `/etc/clinic/clinic.env` (never in git). Safe to re-run.
- `deploy/update.sh`: backup, pull `main`, migrate, build, restart, health check.
- `deploy/backup.sh` / `deploy/restore.sh`: encrypted database + uploads backup (30 days kept, optional rclone off-site copy).
- The app refuses to start in production if a required secret is missing or weak. `GET /api/health` checks the database.
- **Privacy tools:** More → Privacy & data (access export, erasure with receipts kept anonymously, retention review,
  breach checklist). Full breach steps: [docs/BREACH-RESPONSE.md](docs/BREACH-RESPONSE.md).
- **SOPs (Taglish):** [docs/sops/](docs/sops/README.md), one per module.

## Sales funnel (landing page)

`/start` is a public, mobile-first landing page for ads. Edit its text under More → Landing page.

- The inquiry form creates a **New inquiry** lead (source Website). The health concern is encrypted like any other lead;
  a repeat inquiry from the same mobile number updates the open lead instead of creating a duplicate.
- Tracking: `/start?c=<campaign tracking code>` (or `utm_campaign=<code>`) tags the lead to that campaign.
  Create codes under More → Campaigns & tracking links.
- Page visits are counted anonymously per day and campaign (no cookies, no IP stored) and shown as "Page visits"
  in the dashboard funnel, the CSV export and the Monday email.
- After submitting, people land on `/start/salamat`, which ad platforms can use as the "Lead" conversion URL.
- The clinic gets an email (count and link only, at most every 15 minutes) when new web inquiries arrive.
- Dedicated funnels with their own Taglish and English copy (`src/lib/landing-content.ts`):
  `/start/vector-scan`, `/start/vector-scan/en`, `/start/consultation`, `/start/consultation/en`.
  Prices, doctor and fee notes come from settings and consultation types. Visits and inquiries are counted per page
  (More → Landing page) and each lead records which page it came from.
- Online booking: the form lists open times for the first active consultation type (next 14 days, from the schedule,
  blocked dates, existing appointments and Google Calendar). Picking a time books it immediately (channel WEBSITE,
  lead moves to Booked, pushed to Google Calendar); the slot is re-checked on submit. "Call me instead" stays available.
- Testimonials shown are only feedback with the patient's testimonial consent, 4–5 stars, and not hidden.
