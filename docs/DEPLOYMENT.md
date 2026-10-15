# Deployment and service configuration

Three external services, two environments. Every variable is validated at boot by
`src/lib/config/env.ts`, so a missing value fails immediately with the name of the offender rather
than surfacing mid-Sunday.

| Environment | Netlify | Supabase project | LiveKit project | Resend |
| --- | --- | --- | --- | --- |
| Staging | Deploy previews | `sbs-staging` | `sbs-staging` | Same key, allowlisted recipients |
| Production | Production branch | `sbs-production` | `sbs-production` | Verified sending domain |

Staging and production never share a database or a LiveKit project. Staging must be safe to wipe,
and a staging test must not be able to join a real prep session.

---

## 1. Supabase

Create **two** projects. Note the region: pick the one closest to Nigeria for latency.

For each project, from Settings → API:

| Variable | Where | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` key | Public; every query still passes through RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` key | **Server only.** Bypasses RLS |
| `DATABASE_URL` | Settings → Database | Session (non-pooled) string, for migrations |

### Applying the schema

Use the CLI, and only the CLI, so each project's history table stays a true record of what it has:

```bash
supabase db push --db-url "$DATABASE_URL" --dry-run   # lists what would be applied
supabase db push --db-url "$DATABASE_URL"
```

Apply to staging first and run the proof there before touching production. A password containing
characters like `@`, `:` or `/` must be percent-encoded in `--db-url`.

Name a new migration with the next number after the highest in the folder, e.g. `0027_<name>.sql`.
The CLI records only the number, so two files sharing one look like a single migration and `db push`
can no longer tell which a database has. `src/lib/data/supabase/migrations.test.ts` fails the unit
tests if that happens.

### Migration history

Anything applied outside the CLI — the dashboard SQL Editor, `apply-migration.mjs`,
`apply-all-migrations.mjs` — runs the SQL but is not recorded in
`supabase_migrations.schema_migrations`. The next `db push` replays it and fails on objects that
already exist.

If that happens, tell the CLI what is already there:

```bash
supabase migration list --db-url "$DATABASE_URL"                         # blank remote column = unrecorded
supabase migration repair --db-url "$DATABASE_URL" --status applied 0027  # record what is already applied
supabase db push --db-url "$DATABASE_URL" --dry-run                       # expect "up to date"
```

Files from `0009` onward were renumbered on 2026-10-08 to remove five duplicated numbers, so older
commits and notes may refer to them by their previous numbers.

`scripts/apply-migration.mjs` still applies one file inside a transaction, for when the CLI is
unavailable. Repair the history afterwards.

### Generating types

```bash
npm run db:types
```

Reads `DATABASE_URL`, so it works regardless of which account the Supabase CLI is logged into.
Writes `src/lib/supabase/database.types.ts`. Regenerate after every migration: these types are
the contract the repository is written against, and stale types are worse than none.

### Confirming a deployment

```bash
npm run db:check
```

Verifies connectivity and that all tables exist. Distinguishes a missing table from RLS refusing
an anonymous read, which is correct behaviour rather than a failure.

### The first account

Nobody can sign in to a fresh database, and nobody can be invited either, because inviting requires
an administrator. Seed one directly:

```bash
node scripts/seed-super-admin.mjs "Full Name" 08012345678 person@example.com [password]
```

Creates the auth user (email pre-confirmed, since there is no inbox to click through on staging), the
`profiles` row keyed on the phone number that is the login identifier, and both the `super_admin` and
`workforce` roles. Idempotent: re-running updates the profile and resets the password.

Then prove the whole path:

```bash
node scripts/check-auth-flow.mjs 08012345678 <password>
```

This signs in for real and reads back through the **anon key carrying the user's token**, so what it
verifies is what RLS grants a signed-in Super Admin — not what the service role can see. It also
asserts a wrong password is refused and that the same query returns nothing without a token.

### Opening a school year

An empty database has categories and nothing else, so every screen is correctly but uselessly empty.
Open a year:

```bash
node scripts/setup-school-year.mjs 2026/2027 2026-08-02
```

The date must be a Sunday. Creates the year, four quarters of 13 lessons plus a closing revision
Sunday each, one class per category, all 224 class-Sundays and all 56 Thursdays. Idempotent on the
label. After the first year, this is done from the School Year screen instead, which also handles
closing the outgoing year and ending its enrolments.

Activating a new year carries every class that is not archived into it, with the same name and
capacity and the new year's Sundays, each linked to the class it came from. Workforce are not
carried: assign them fresh, then use the Reshuffle screen, which picks up the students who finished
last year in each category and deals them into the carried classes. See `docs/SCHEMA.md` for how the
years link together.

### Proving the repository

```bash
SBS_INTEGRATION=1 SBS_TEST_PHONE=08012345678 SBS_TEST_PASSWORD=… npm run test:integration
```

Runs every repository method against a real database as a signed-in user, then the whole onboarding
chain: import, invitation, claim, sign in. **It writes rows, so point it at staging only.** The
onboarding half also needs the app running, and takes `SBS_APP_URL`.

`npm run test` excludes these by default even with the flag set, so the pre-commit gate never needs
credentials.

### Proving the prep webhook

```bash
node scripts/check-livekit-webhook.mjs http://localhost:3000 <session-date> <profile-id>
```

Sends signed join and leave events and reads back what was recorded. Asserts that a redelivered
event does not double-count and that an unsigned request is refused, which is the property that
stops anyone with the URL fabricating presence.

### Proving the access rules

This is a **hard gate before the pilot.** The negative cases matter more than the positive ones: a
policy that grants too much looks identical to a correct one until someone reaches data they should
not. Two ways to check, and the first covers more:

```bash
SBS_INTEGRATION=1 SBS_TEST_PHONE=… SBS_TEST_PASSWORD=… npm run test:integration
```

Includes `rls.test.ts`, which seeds a real teacher and asserts every restriction through the same
repository the app uses. Needs no Docker.

```bash
./supabase/tests/run-rls-tests.sh   # needs Docker
```

Asserts the same policies in SQL, closer to the database. A non-zero exit from either means a policy
is wrong.

### The service role key

It bypasses RLS entirely and is used for exactly two jobs:

- resolving a phone number to an account at sign-in (`/api/auth/sign-in`)
- claiming an invitation

Never add it to a `NEXT_PUBLIC_` variable. Rotate it if it is ever pasted outside a secret store.

### Free tier

Confirm current behaviour before the pilot: free projects can be **paused after inactivity**. SBS
is used on two days a week, so a paused project on a Sunday morning is a realistic failure. Budget
for the paid tier if that is the case.

---

## 2. LiveKit

Create one project per environment. From the project settings:

| Variable | Notes |
| --- | --- |
| `NEXT_PUBLIC_LIVEKIT_URL` | `wss://…` — public |
| `LIVEKIT_API_KEY` | Server only |
| `LIVEKIT_API_SECRET` | Server only; mints join tokens and verifies webhook signatures |

### Webhook

Point the project's webhook at:

```
https://<deployment>/api/livekit/webhook
```

Enable `participant_joined` and `participant_left`. **This is how attendance is recorded** — the
20-minute presence rule accumulates from these events, not from the browser, so it cannot be
manipulated by a participant. The on-screen timer is display only.

LiveKit signs webhooks with the same API key and secret that mint join tokens — there is no separate
webhook credential. Without the secret set, the endpoint cannot verify signatures and an
unauthenticated caller could fabricate presence, so treat it as required.

### Rooms and cost

One room per Thursday, named `sbs-prep-<date>`, so a reconnecting worker rejoins rather than
creating a second room. Only the microphone is permitted; video and screen share are refused,
which keeps usage on the audio tier.

Load to hold against the free tier:

| Scenario | Participant-minutes |
| --- | --- |
| Normal week, 7 remote workers × 85 min | ~600 |
| Month of normal weeks | ~2,400 |
| One combined session, 100 × 185 min | ~18,500 |

A single whole-class online session is roughly eight times a normal month. Check the current
allowance against that number, not against the weekly figure.

---

## 3. Resend

| Variable | Notes |
| --- | --- |
| `RESEND_API_KEY` | Server only |
| `EMAIL_FROM` | `"Sunday Bible School <sbs@yourdomain>"` |
| `EMAIL_REPLY_TO` | Optional; a monitored address |

**Verify the sending domain before production** (SPF and DKIM in Resend). Unverified domains land
in spam, and an invitation nobody receives blocks a worker from claiming their account.

### Staging safety

Outside production, `isSendable` refuses any address not on the allowlist in
`src/lib/email/config.ts`. Invitations name real workers and carry claim links, so a staging run
must not reach them. Add your own test addresses to that allowlist rather than widening it.

---

## 4. Scheduled jobs

Four weekly jobs, declared in `vercel.json` and, for Netlify, in `netlify/functions`:

| Job | Schedule | What it does |
| --- | --- | --- |
| `prep-links` | `0 8 * * 3` | Wednesday 08:00 UTC (09:00 Lagos) — the Thursday join links |
| `absence-letters` | `0 19 * * 2` | Tuesday 19:00 UTC (20:00 Lagos) — the Pastor's letters to students |
| `visitor-letters` | `0 16 * * 0` | Sunday 16:00 UTC (17:00 Lagos) — welcome, one follow-up, class welcome |
| `workforce-letters` | `0 19 * * 2,5` | Tuesday and Friday 19:00 UTC — missed Sunday, missed Thursday, last free Thursday |

Wednesday is after the previous week's 23:59 request cutoff and well before Thursday. Tuesday is two
days after Sunday, so classes have had time to take their registers. Sunday 17:00 is after the
10:15 register close, so the day's visitors are recorded. Workforce attendance can only be marked
on the day itself, so by Tuesday (for Sunday) and Friday (for Thursday) it is final.

Every letter is claimed in `pastoral_letters`, `visitor_letters` or `workforce_letters` before it
is sent, so a job that runs twice writes to no one twice. Each job checks a window wider than one
week, so a run the scheduler drops is made up by the next.

One letter is sent on an event rather than a schedule: the welcome into a class, from
`/api/students/welcome`, the moment a teacher enrols a visitor. `visitor-letters` sends any the
teacher's screen did not deliver.

Netlify schedules *functions* rather than URLs, so each file is a thin caller that fetches
`/api/cron/<job>` with the shared secret. The work stays in the route handler, where it can reach
the repository and the email templates. Each schedule is declared in the function's own `config`
export beside the code it runs, not in `netlify.toml`, so the two cannot drift apart.

`CRON_SECRET` must be set or every job refuses to run — deliberately, since an unconfigured
deployment must not leave a route that emails the whole workforce publicly callable.

---

## 5. Netlify

Set variables per context, not globally. `NEXT_PUBLIC_ENVIRONMENT` must differ:

| Variable | Deploy preview | Production |
| --- | --- | --- |
| `NEXT_PUBLIC_ENVIRONMENT` | `staging` | `production` |
| `APP_URL` | Preview URL | Production URL |
| `NEXT_PUBLIC_OPEN_MARKING` | `true` to mark any Sunday | Unset — ignored in production anyway |

`NEXT_PUBLIC_OPEN_MARKING=true` lifts the 10:15am register rule for testing. The database has the
matching switch, which must be set on the same project or every save is refused:

```bash
node scripts/open-marking.mjs on "testing on staging"   # refused when the environment is production
node scripts/open-marking.mjs status
node scripts/open-marking.mjs off
```

Everything else — the Supabase keys, `LIVEKIT_*`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`
and `CRON_SECRET` — is the same in both, and all of it belongs in Netlify's environment settings
rather than in the repository.

`APP_URL` builds the invitation and prep links. A wrong value sends people to the wrong deployment,
so it is worth checking after any domain change.

Two things that are easy to miss:

- **The LiveKit webhook** points at `<APP_URL>/api/livekit/webhook`. Update it in the LiveKit
  dashboard after the domain changes, or prep attendance silently stops being recorded.
- **Outside production**, `sendEmail` only delivers to the allowlist in `src/lib/email/config.ts`.
  A preview deployment will not email real workers, which is the point, but it does mean an
  invitation sent from a preview never arrives.

---

## Verified on staging

`zsuoljilrktzwjnnnegb` — schema applied 2026-08-21.

| Check | Result |
| --- | --- |
| Auth service | Healthy |
| Tables | 20 of 20 present |
| Seed | 4 categories present via service role |
| RLS engaged | The same 4 categories return `[]` to the anon key |
| Helper functions | `is_super_admin()` returns false and `current_profile_id()` returns null for an unauthenticated caller |

Migrations `0003` and `0004` executed without error, which is the first time those policies and
triggers have run rather than only being parsed.

Migration history was repaired after the first five files were applied through the SQL Editor, so
`supabase db push` now reports the remote as up to date.

`0006` fixed a real drift the generated types caught: `visitors.first_seen_on` was nullable in the
database but required in the domain type, because `0002` added and backfilled the column without
constraining it.

### Auth verified 2026-08-22

A Super Admin was seeded and the sign-in path proved end to end, first at the API level and then
over HTTP against a running server:

| Check | Result |
| --- | --- |
| Phone resolves to an account | ok |
| Password accepted, session issued | ok |
| Wrong password refused | 400 from Supabase, 401 from the route |
| Unknown phone | Identical 401, so the endpoint cannot be used to discover accounts |
| Profile and roles readable **through RLS** | ok — the first proof RLS *admits* a signed-in user |
| `is_super_admin()` for that session | `true` |
| `current_profile_id()` | Matches the seeded profile |
| Same query with no token | `[]` |
| Session cookie set and scoped to the project | ok |
| Signed-out deep link to `/admin` | 307 to `/login?next=%2Fadmin` |
| Sign-out then reload a protected page | 307 — the refresh token is revoked, not just dropped |

Everything before this had only proved RLS *blocking* anonymous reads. Being admitted is the other
half, and it had never been exercised.

### Full implementation verified 2026-08-22

All 69 repository methods run against the live database. The mock is gone, so there is one code path
and it is the real one.

| Check | Result |
| --- | --- |
| School year opened | 4 quarters, 4 classes, 224 class-Sundays, 56 Thursdays |
| Repository integration suite | 11 of 11 |
| **Teacher RLS restrictions** | **13 of 13** |
| Onboarding suite: import → invite → claim → sign in | 9 of 9 |
| Every route as a signed-in Super Admin | 22 of 22 render, no server errors |
| LiveKit token for an eligible worker | Minted, microphone-only, identity = profile id |
| LiveKit webhook | Records presence; a redelivered event does not double-count; unsigned is refused |
| Claim and reset endpoints | Return nothing for an unknown or already-claimed number |
| Production build | 35 routes |
| Unit tests | 244, no database needed |

Two things the write tests proved that no read could: marking a student absent clears their scores,
which the database also enforces with a check constraint; and re-saving the same student and Sunday
updates the entry rather than duplicating it.

`getAdminOverview` initially took over five seconds because it chained dependent queries. It now
embeds the register entries and prep counts, which brought it to about two, and it only loads
Sundays up to today.

### The negative cases are proven

`src/lib/data/supabase/rls.test.ts` seeds a real teacher assigned to one class and asserts what they
cannot do. This is the half a Super Admin can never demonstrate, because their policies
short-circuit and every read succeeding tells you nothing.

| A class teacher cannot | Enforced by |
| --- | --- |
| Read another class's roster | `enrollments` scoped to `my_class_ids()` — returns empty, not an error |
| Read another class's student directly | `students_read` via enrolment |
| Mark another class's register | `register_entries` insert policy |
| Edit a Sunday whose window has closed | `session_is_open(session_date)` |
| Grant themselves a pass | Insert policy requires `granted_by` null |
| Make themselves a Super Admin | `profile_roles` write is Super Admin only |
| Read or alter the audit log | `audit_log_read` is Super Admin only, plus a rejecting trigger |
| See another worker's prep standing | `profile_id = current_profile_id()` |
| See another class's offering figures | `class_sessions_read` scoped; other classes total zero |
| See another class on the dashboard | Same scoping, through `getAdminOverview` |

Class *names* are deliberately readable by any signed-in worker — `classes_read` is `using (true)` —
because a worker needs them to know which class they are in. The money and the registers are not.

Writing these tests corrected two assumptions of mine: a denied delete on `audit_log` is a silent
no-op rather than an error, because no policy grants the rows, so the assertion has to be that
nothing changed rather than that the call threw. And `listOfferingSummary` returns a row per class
for a teacher too — the protection is that every other class's total is zero, not that the row is
absent.

## Checklist before the pilot

Verified on staging, 2026-08-22:

- [x] Migrations applied to staging
- [x] Teacher RLS restrictions proven (`npm run test:integration`)
- [x] Service role key server-side only, never in a `NEXT_PUBLIC_` variable
- [x] LiveKit webhook signature verification working, and presence recorded from it
- [x] An invitation claimed end to end, then signed in with phone and password
- [x] Every repository method exercised against the real database

Still open:

- [ ] Migrations applied to **production** (project not created yet)
- [ ] `run-rls-tests.sh` passes — SQL-level cross-check of the same policies, needs Docker
- [ ] Resend sending domain verified (`gofamintpsakure.org` DNS still propagating)
- [ ] A claim email actually **received** — the claim flow is proven, the delivery is not
- [ ] Supabase inactivity behaviour confirmed, paid tier budgeted if it pauses
- [ ] Database backups enabled on production
- [ ] **Rotate the staging service role key** — it was pasted into a chat transcript
