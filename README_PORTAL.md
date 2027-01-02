# Worker portal — setup for Marek

The worker portal lives at `/portal` on the same website as www.msworkforce.au. Workers log in with a 6-digit code sent to their email. You (Marek) are the only admin. The full go-live list, including every setting and every Notion column, is in `docs/go-live.md`.

You can try the whole portal on your computer with no accounts. Real emails, Notion and photo storage stay switched off until you follow the steps below.

The public name stays **MS Workforce**. Do not add a company suffix on the website or in the portal.

Do not ask workers for a tax file number, bank details or super. Those stay in Xero. Pay is weekly, on Thursday. Each pay week starts on a Thursday and ends the next Wednesday. Pay day is the Thursday after that. The default first Thursday is 5 November 2026. To use another Thursday, set `PORTAL_PAY_ANCHOR` in `.env.local` (see `.env.example`). Signed hours export from Admin → Hours as a Xero CSV.

## Try it first (no accounts)

1. Open a terminal in this project folder.
2. Run `npm install`.
3. Run `npm test`. You should see the compliance tests pass.
4. Run `npm run dev`.
5. On your phone, or in a narrow browser window, open `http://localhost:3000/portal/login`.

Leave `PORTAL_MODE` unset, or set it to `mock` in `.env.local`. Demo mode never calls Notion, Twilio or email, even if those keys are sitting in the file.

A Vercel preview of this branch is also demo mode. It does not need Neon, Twilio, Notion or Blob. It switches to the real accounts only when `PORTAL_MODE` is set to exactly `live`. If that setting is blank, or set to any other word, the portal stays in demo mode even when the database and Notion keys are present.

Demo logins are on the login screen. Use the email. The screen shows the demo code. No real email is sent.

- **Sam Lee**, `sam.lee@example.com` — a ready worker with an open shift offer and a signed timesheet.
- **Marek**, `hello@msworkforce.au` — admin. After the email code, the screen shows a second demo authenticator code.
- **Alex Chen**, `alex.chen@example.com` — builder contact for Example Build Co. Open `/portal/builder/login`.
- **Jordan Hale**, `jordan.hale@example.com` — builder contact for Harbour Homes. Open `/portal/builder/login`.

Other demo people:

- Alex Nguyen `0400 333 444` — answered No to the white card. The portal will not let this person accept a shift.
- Priya Shah `0400 555 666` — answered No to asbestos Class B. Ordinary labour is still allowed.
- Jordan Blake `0400 777 888` — answered No to heights. Can still accept a normal labour shift.
- Casey Morgan `0400 999 000` — new applicant.

## What you need before it goes live

Create these accounts yourself. Put the keys in Vercel (Project → Settings → Environment Variables), not in the code. Copy the names from `.env.example`.

Set `PORTAL_MODE` to exactly `live` only after every item below is filled in, and only on production. Anything else, including a blank value, keeps the portal in demo mode even if the database and Notion keys are already set. Missing login secrets are rejected only in live mode. Demo mode uses stand-in secrets so a preview can open with no environment variables.

### 1. Neon (the login database)

Notion stays the record of each worker. Neon only keeps logins, a short cache, and a queue of updates so we do not hammer Notion (it allows about 3 requests a second; the portal stays under 2).

1. Go to [neon.tech](https://neon.tech) and create a free project. Name it something like `ms-workforce-portal`.
2. Copy the connection string. It starts with `postgres://`.
3. In Vercel, add `DATABASE_URL` with that string.
4. The table `portal_records` is created on the first live request, and also when the readiness check runs. To create it yourself: `DATABASE_URL='postgresql://…' npm run portal:migrate`. Neon's SQL editor can run `drizzle/0001_portal_records.sql` instead. The first live request also creates your admin login from `ADMIN_EMAIL`.

### 2. Email (Resend) — this is the login

1. Go to [resend.com](https://resend.com) and create an account.
2. Add the domain `msworkforce.au` and turn on the DNS records they show you. Whoever manages the domain adds those records. Do not change DNS from this repository.
3. Create an API key → `RESEND_API_KEY`. It starts with `re_`.
4. Set `EMAIL_FROM` to `MS Workforce <portal@msworkforce.au>`.

Workers, and you, enter an email. The portal sends a 6-digit code. The code lasts 10 minutes. Five wrong codes lock that email for 15 minutes. An email can ask for 3 codes in 15 minutes.

The same account sends login links, shift messages and ticket reminders. Office alerts go to `hello@msworkforce.au` (`ADMIN_EMAIL`).

Text-message login is optional and comes later. Leave `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` blank. The portal does not mention texts, and it does not error, while they are blank. Set all three later if you want a **Text me a code instead** button. One or two on their own is not enough.

### 3. Twilio (only when you want texts)

1. Go to [twilio.com](https://www.twilio.com) and create an account.
2. Buy an Australian mobile number that can send SMS.
3. From the Twilio console, copy:
   - Account SID → `TWILIO_ACCOUNT_SID` (`AC` plus 32 hex characters)
   - Auth token → `TWILIO_AUTH_TOKEN` (32 hex characters)
   - The new number, in the form `+61…` → `TWILIO_FROM`

You do not need this for go-live.

### 4. Notion (the source of truth)

Use a **test copy** of your HQ workspace first. Do not point the portal at the live Workers database until you have tried a full apply, ticket upload, shift offer and timesheet on the test copy.

1. In Notion, duplicate the HQ page into a page called something like `HQ – TEST`.
2. Go to [www.notion.so/my-integrations](https://www.notion.so/my-integrations) and create an internal integration named `MS Workforce portal`.
3. On the TEST page, open the `…` menu → Connections → add that integration.
4. Copy the integration secret → `NOTION_TOKEN`.
5. Open each TEST database as a full page. The id is the long code in the URL. Set:
   - `NOTION_WORKERS_DB`
   - `NOTION_PLACEMENTS_DB`
   - `NOTION_TIMESHEETS_DB`
   - `NOTION_INDUCTION_DB`
   - `NOTION_SITE_CONFIRMATIONS_DB`
6. Set `PORTAL_NOTION_ENV` to `test`.

Workers are matched by mobile number. A second apply with the same mobile updates the same person. It does not create a second Notion row.

The Workers database has a text field called **Site inductions**. When a worker has any, the portal sends one line, for example `Harbour St (2026-10-02); Brookvale frame (2026-10-09)`. A name with no date is sent as the name only. An empty list sends nothing. That column already exists on the HQ Workers database. A TEST copy needs the same column. If it is missing, the sync skips that field and still saves the rest of the worker.

Passport numbers and ticket photos never go to Notion. Visa and VEVO notes stay in the admin screen only.

Book labour requests (`/portal/book-labour`) add a new row in the Placements database (`NOTION_PLACEMENTS_DB`). They do not update an old row. The columns must already be named Placement, Client, Site contact, Site phone, Site email, Site address, Site suburb, Roles requested, Labour request details, Workers needed, Start, Open ended, End, Shift, Heard about us, Status and Request source. Status is saved as Enquiry. Request source is saved as Website form. Heard about us uses Google, Referral / word of mouth, LinkedIn, Facebook / Instagram, Saw a worker or ute on site, or Other. The portal does not create these columns. If a column name is missing, that answer is skipped and the rest still saves. If a dropdown choice is missing, the whole row waits and tries again.

**Shift offers** is a new database. It does not exist yet. The plan is in `lib/portal/notion/shift-offers.mjs`. To print that plan without changing Notion:

```bash
npm run portal:shift-offers
```

To create it, only inside the TEST workspace, after you have read the printout:

```bash
PORTAL_NOTION_ENV=test CONFIRM_CREATE_SHIFT_OFFERS=yes \
NOTION_TOKEN=your-test-token \
NOTION_PARENT_PAGE_ID=the-test-page-id \
NOTION_WORKERS_DB=the-test-workers-id \
NOTION_PLACEMENTS_DB=the-test-placements-id \
npm run portal:shift-offers -- --apply
```

The script refuses the live database ids. Do not run `--apply` against production. After it creates the database, copy the new id into `NOTION_SHIFT_OFFERS_DB`.

Before go-live, check that the dropdown names in TEST match the live Notion options (status, tickets, visa, right to work). If a name does not match, the portal stops that write instead of inventing a new option.

### 5. Private photo store (Vercel Blob)

Ticket photos are private. A link lasts at most 5 minutes.

1. In the Vercel project, open Storage → Blob → Create. Choose a **private** store.
2. Copy the read-write token → `BLOB_READ_WRITE_TOKEN`.

If this token is missing while the portal is live, photos are kept in the database instead. Add the token before real workers upload ticket photos. HEIC files are stored as taken. JPG and PNG are reduced on the phone first.

When a worker answers **Yes, I have it**, they must add a photo of the front and a photo of the back before they can continue. They can use the phone camera or the gallery. JPG, PNG and HEIC are accepted, and large photos are reduced before they are sent. Workers cannot open the photos again. Only you can, from the worker’s admin page, and each link lasts 5 minutes.

On that page the two photos sit side by side. You type the number and the expiry date you can see on the card, then choose **Mark checked**. That records your name and the time. If the card has no expiry date, tick **No expiry date on this card**.

Both photos are deleted 7 days after you mark that card checked. The number, the expiry, who checked it and when stay on file. **Delete images now** removes them sooner and writes the same audit note.

### 6. Your admin login (second code)

Sign in with `ADMIN_EMAIL` (default `hello@msworkforce.au`). The portal emails a code, then asks for a second code from an authenticator app (Google Authenticator or similar).

1. In the authenticator app, add a new key manually.
2. Use a base32 secret: letters A–Z and digits 2–7, 32 characters is a good length. The app or a password manager can make one.
3. Put that secret in `ADMIN_TOTP_SECRET`.
4. Leave `ADMIN_EMAIL` as `hello@msworkforce.au` unless you want alerts somewhere else.

Your admin session lasts 12 hours. A worker’s session lasts 30 days. `ADMIN_MOBILE` is only used if you turn on Twilio later. Set it to your real mobile before the first live request if you want that number stored.

### 7. Four secret strings

In Vercel, add a long random value for each of these. At least 32 characters. Use a different value for each. This prints one:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

- `PORTAL_SESSION_SECRET` — signs the login cookie. The string is the HMAC key. It is not decoded.
- `PORTAL_ENCRYPTION_KEY` — a passphrase. The portal turns it into a key with scrypt (salt `msw-portal`) and uses that to lock a passport number until you record the VEVO result, or for 14 days, whichever comes first. Do not paste a raw 32-byte key and expect it to be used as-is.
- `PORTAL_SIGNING_SECRET` — signs the short photo links. Same kind of string as the session secret.
- `CRON_SECRET` — so only Vercel can run the daily jobs, and so you can open the readiness check. Vercel sends it as `Authorization: Bearer`.

Also set `NEXT_PUBLIC_SITE_URL` to `https://www.msworkforce.au`.

### 8. Daily jobs

These addresses do the quiet work. Call them with header `Authorization: Bearer` plus your `CRON_SECRET`.

- `/api/portal/cron/outbox` — sends queued Notion updates.
- `/api/portal/cron/reminders` — emails workers when a ticket is inside the warning window (60 days for asbestos A/B and first aid, 30 days for other tickets), then again at 14 days, 7 days and on the day. A text is sent as well only when Twilio is set. On Mondays it also emails you a list of anyone who is not clear to book.
- `/api/portal/cron/purge` — deletes ticket photos 7 days after that card was marked checked, and passport numbers older than 14 days. The number, expiry and check record stay. Each deletion is written to the audit log. `CRON_SECRET` must be set or the live job is refused.

All three jobs are in `vercel.json`, once a day: Notion sync at 07:15 UTC, the photo purge at 16:15 UTC, and reminders at 21:15 UTC. Preview links do not run them. On Vercel’s free plan each job can run only once a day, and it may start any time during that hour. A job every few minutes is not allowed on the free plan, so it was not added. Notion updates wait for the daily sync. A paid plan can run the sync more often. Do not change the plan from here.

In mock mode these addresses are open and they do not call Notion.

## Email on file

Join and apply ask for the email twice. The two answers must match after trimming, and capital letters do not matter. If they differ, the form shows "Emails don't match." and does not send. A badly formed address, or two empty boxes, shows "That email does not look right." Only one address is saved. Onboarding does not ask for an email again. Login uses that address.

## Is it ready?

`docs/go-live.md` lists every setting and every Notion column. After the values are in Vercel, check them without printing the secrets:

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" https://www.msworkforce.au/api/portal/ready
```

That address works while the portal still says opening soon. After you can sign in, the same list is at `/portal/admin/ready`.

## Licence and ticket questions

Each of these questions has the same three answers: **Yes, I have it**, **No**, **Booked in for the course**.

- White card
- Work at heights
- Asbestos Class A
- Asbestos Class B
- Confined space
- First aid
- Driver licence
- Other ticket

The worker does not type a card number, expiry, issue date, issuing state, lost-card reason, driver licence class, or whether they have done construction work in the last 2 years. You enter the number and expiry when you check the photos. When White card is No or Booked in for the course, the form keeps the TAFE NSW course link and the SafeWork NSW white card link. The tickets page still links to the training provider list.

Forklift, EWP and the other listed licences work the same way. If the worker says they hold one, they add the front and the back before they can continue.

Tally and Notion selects for those eight questions should use the same three answers. Drop the old choices (Held, Not held, Expired, Booked in / training now, Not completed, Lost – replacement needed, and the driver licence classes).

## How booking rules work

- A white card is required. **No**, **Booked in for the course**, or a blank answer means **DO NOT BOOK**.
- Only **Yes, I have it** counts as holding a ticket.
- Asbestos Class A or B answered No or Booked in does not block ordinary labour.
- Expiry warnings use the date you enter when you mark the card checked. 60 days for asbestos A/B and first aid, 30 days for the rest, including forklift and EWP. A date that has passed still means DO NOT BOOK for a white card or asbestos A/B, and Restricted for any other ticket. A card with no expiry date does not raise a warning.

You send a shift to everyone who is Ready, or to people you pick. Anyone marked DO NOT BOOK is skipped if you choose “all”, and the send is refused if you pick them by name.

There is no availability calendar. A worker accepts or declines. The street address appears after they accept.

## Timesheets

The worker types start, finish and break. No GPS. Any shift length may be submitted with no unpaid break. A 30-minute unpaid break stays optional. Shifts of 4 hours or less default to no break. On a shift over 5 hours with no break, the worker must choose voluntary work-through or host-required work-through. The supervisor signs on the phone, and that signature covers the break choice. Admin → Client settings sets each builder to no automatic deduction, or a pre-filled 30-minute break on shifts of 8 hours or more. The auto break never removes time actually worked. Signing does not send an email. An incident on the timesheet does email you. On Thursday morning the site contact gets an email of the signed hours for the week that ended the day before.

## Builder logins

Admin → Builder logins creates a login for one builder contact, linked to one builder record. The contact signs in at `/portal/builder/login` with a 6-digit email code, the same way workers do. A builder can only see that builder's active placements: worker first name and last initial, role, site, start date and status. Signed timesheets for those placements are at `/portal/builder/timesheets`, including a printable week view, supervisor name, signature and signed time. Rates and worker private details stay hidden. Guessed timesheet or placement links return 404. Turn a login off from the same admin page. Weekday overtime, meal allowance and the other award lines from 1 July 2026 sit on draft invoices, payroll summaries and the margin report. Weekend and public-holiday rates are not decided yet.

Builders can open Invoices at `/portal/builder/invoices` for their own company only: week, sites, totals ex GST, GST, total, issue date and due date, plus the separate charge lines. While an invoice is still a draft they can press Check hours and leave a short note. Admin sees the note under Hours checks. No email is sent. After the invoice is sent from Xero, admin marks it Issued with the Xero number and issue date. Due date is 14 days later. Guessed invoice links return 404. Company legal name, ABN, ACN and bank details stay in `lib/portal/company.ts` as blanks until registration.

## Going live

1. Finish a full practice run on the TEST Notion workspace.
2. Set the Vercel env vars to the live Notion ids only when you are happy.
3. Set `PORTAL_MODE` to `live`.
4. Smoke-test with your own mobile: log in, upload a ticket photo, send yourself an offer, sign a timesheet, confirm the Notion row.
5. Merging to `main` publishes the website. Do that only when you mean to.

The marketing pages are unchanged. The Apply button on the public site still goes where it did. Switch that later, after you have used the portal with real workers.
