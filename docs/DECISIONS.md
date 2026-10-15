# Decision Record

Confirmed requirements and engineering decisions for the SBS Digital Platform.
Supersedes conflicting statements in `SBS_Product_Description.md` (the original PRD).

---

## Structure

| Decision        | Detail                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| School year     | Boundary set manually by Super Admin. Exactly one active year; no overlap.                             |
| Quarters        | 4 per year. Each has 12 or 13 lessons + 1 revision Sunday = 13 or 14 weeks. Year totals 52–56 Sundays. |
| Revision Sunday | Administratively identical to a lesson Sunday. Not flagged in the schema.                              |
| Categories      | Adults, Youths, Teenagers, Children. Classes of ~10–15 students.                                       |

## Scoring (max 50 per session)

| Dimension     | Max | Notes                        |
| ------------- | --- | ---------------------------- |
| Attendance    | 15  | present 15, late 5, absent 0 |
| Participation | 20  | graded integer               |
| Classwork     | 15  | graded integer               |

- Punctuality is not a separate dimension; `late` is an attendance value.
- An absent student scores 0 for the session regardless of other inputs.
- Scores determine prizes, so all edits are audit-logged.

## Offering

Recorded per class per Sunday on the session, not per student. Visible to the assigned class
workforce as well as Super Admin.

## Roles

- Worker, teacher, and workforce are the **same person**. A profile is not limited to one role,
  so roles live in a join table rather than a column on `profiles`.
- A class has 2 teachers + 1 secretary. Position is a label; write permissions are identical.
- One person is assigned to at most one class per school year.
- Class-level assignment is scoped to a single school year.
- Class workforce may record a Sunday only on the day itself, until **10:15am** Lagos time. After
  that it is read-only for them. (Until October 2026 this was a seven-day window, closing when the
  next Sunday arrived.)
- Super Admin may edit any record at any time, from the student profile.

## Sessions

Auto-generated weekly for every class. No weeks without SBS.

## Students

- Identified by an immutable generated `student_code` (`SBS-{year}-{CAT}-{seq}`).
- Fields vary by category: guardian details for Children/Teenagers, occupation for Adults/Youths.
- Date of birth: day + month only for Adults/Youths; full date for Children/Teenagers.
- Phone and email are optional for students, required for workforce.
- Class workforce can add/remove students, which is how a student ageing into the next category
  is handled until automated promotion is scoped.

## Annual reshuffle

- Super Admin sets the number of classes and target students per class.
- Students are shuffled within their own category, balanced on gender and prior attendance.
- Repeat placement in the same class is allowed.
- Runs as preview → confirm → commit; prior year assignments are preserved as history.
- Students are dealt into the classes the year carried over, by name, before any new class is made.
- Teachers and secretaries are not carried or reshuffled: they are assigned fresh each year.

## Classes across years

Agreed 2026-10-08.

- A class lasts until it is archived. Activating a year carries every class that is not archived
  into it, with the same name and capacity, linked to the class it came from.
- Each year is still its own class row, so a past year stays exactly as recorded. A rename or new
  capacity applies from the current year on; past years keep the name the class had then.
- Archiving is the Super Admin's, and so is unarchiving. An archived class keeps its records, is not
  carried forward, and takes nobody new: no enrolment, no assignment.
- A class cannot be archived while students are enrolled. They are moved first, one at a time from
  the roster, or by a reshuffle.
- Workforce still assigned when a class is archived see their class screens greyed out until they
  are reassigned or it is unarchived. The database grants them nothing in it.
- Only the Super Admin sees past years: a year picker on each class and each student profile.
  Workforce see only the active year of their own class.

## Visitors

Captured per class per session. On a visitor's 3rd visit the teacher gets a "convert to student"
action; the link to the originating visitor record is preserved.

## Prep class (Thursday)

| Track              | Behaviour                                              |
| ------------------ | ------------------------------------------------------ |
| Physical (default) | Marked on-site by Super Admin                          |
| Always-remote      | Self check-in; exempt from the free-Thursday allowance |
| Free Thursday      | Configurable allowance per school year (default 5)     |
| Exhausted          | Automatic absence                                      |
| Whole-class online | No balance is touched                                  |

- Minimum 20 minutes cumulative presence to be marked present.
- **Attending online is not a request.** Every workforce member owns 5 online Thursdays for the year
  and takes one whenever they need it, with no approval and no deadline — the allowance is theirs, so
  there is nothing to grant. Taking one late simply means their minutes start when they join.
- A worker may give an unspent one back before attending, so a change of plan does not cost them.
  Once attendance is recorded it is spent, whether or not they met the 20 minutes.
- Once a worker's 5 are gone, only a Super Admin can open another Thursday for them. **The cap is 2
  per administrator per Thursday**, not 2 school-wide: an administrator's limit does not shrink
  because a colleague has already used theirs. Enforced by a trigger, since counting sibling rows is
  beyond a check constraint.
- Grants close at **15:00 Africa/Lagos on the day of the session**. After that the link is no use and
  the worker is marked absent regardless, so issuing one would be misleading. Judged in Lagos, not
  the administrator's timezone.
- A grant never refunds one of the worker's own, and is only offered for someone who has run out.
- Weekly tokenised join links are emailed only to always-remote workers and those who consumed a
  pass. An in-app join button, gated by the same server-side eligibility check, is the primary
  entry point so email failure cannot block attendance.

## CSV import

CSV upload is for workforce only. Students are added one at a time from the class roster, where the
workforce captures their details and the profile is created enrolled into that class.

- Super Admin only; all-or-nothing, preceded by a pre-flight validation report; insert-only for v1.
- Duplicate detection is a soft warning surfaced for human adjudication rather than auto-rejected.
- Worker import triggers a welcome email with a single-use invite token. The claim flow opens from
  that link, asks for the phone number as a second factor, displays the matched details for
  confirmation, then sets a password. Primary login is phone + password.

## Student records

- Class workforce may correct every profile field: name, gender, date of birth, contact details,
  guardian and occupation.
- Register entries and scores are Super Admin only, corrected from the student profile.
- Selecting a student on the roster opens their profile card, which carries the remove action.
- The roster also shows a class history: each Sunday of the quarter with attendance counts, average
  score and whether the register is complete.

## Technical

| Choice                  | Rationale                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Next.js 15 (App Router) | Next 16 is too new for the LiveKit/Serwist/Supabase ecosystem.                                                      |
| Tailwind 3              | Parity with the EGC codebase; Tailwind 4's CSS-first config would fork our styling conventions.                     |
| Supabase + RLS          | SBS's access rules are row-level and time-bounded, so they belong in the database where no route can bypass them. EGC enforces authorization correctly server-side per API route, but that depends on remembering the check at every call site — workable for its admin-or-attendee model, riskier for per-class scoping. RLS also removes the serverless connection-pool failure mode a Prisma pool brings. |
| LiveKit                 | Per PRD. EGC has working Agora token generation as a proven in-house fallback.                                      |
| Repository pattern      | Screens depend on a typed interface, never on a query. The UI was built against fixtures and swapped to Supabase without a screen changing; the interface is what made that possible, and it stays because it is also what keeps queries out of components. |
| Supabase only           | The mock has been removed. Two data paths meant every behaviour was written twice and only one of them was ever true, and a screen that worked on fixtures proved nothing about the database. |
| npm `overrides`         | Patches `postcss` and `sharp` advisories inside Next 15 without upgrading to Next 16.                               |

## Access control

Enforced by Postgres row level security, not application code, so no route or client query can
bypass it. Migration `0003_row_level_security.sql` holds the policies.

| Rule | Enforcement |
| --- | --- |
| Workforce read and write only their own class | `my_class_ids()` resolves the assignment for the active year |
| An archived class grants its workforce nothing | `my_class_ids()` leaves archived classes out (`0025`) |
| Nobody joins an archived class; nobody archives an occupied one | `before` triggers on `enrollments`, `class_assignments` and `classes` (`0025`) |
| Register writes only on the Sunday, until 10:15am | `session_is_open(session_date)` in the policy predicate |
| Super Admin edits any Sunday at any time | `is_super_admin()` short-circuits every policy |
| A worker sees only their own prep and Sunday records | `profile_id = current_profile_id()` |
| Workforce cannot grant themselves a pass | Insert policy requires `consumed_allowance` true and `granted_by` null |
| Audit log is read-only, and Super Admin only | Select policy plus a trigger rejecting update and delete |
| Student codes are immutable | `before update` trigger |

Audit entries are written by database triggers (`0004_audit_triggers.sql`) rather than application
code, so a correction made by any route is logged.

`supabase/tests/rls.test.sql` proves these rules, including the negative cases: a teacher cannot
read another class, edit a closed Sunday, or grant themselves a pass. Run it with
`./supabase/tests/run-rls-tests.sh`, which needs Docker. `src/lib/data/supabase/rls.test.ts` asserts
the same rules through the repository, needing no Docker, and seeds a real teacher to do it.
**Passing this proof is a hard gate before the pilot,** and it passed on 2026-08-22.

## Authentication

Workers sign in with phone and password. Supabase Auth is email-based, so `/api/auth/sign-in`
resolves the phone to the account's email server-side using the service role, then performs the
password sign-in. Workers never see an email address at sign-in. The failure response is identical
whether the phone is unknown or the password is wrong, so the endpoint cannot be used to discover
who has an account.

The route returns the landing path as well. The roles are already loaded there, so computing the
destination server-side saves a round trip and keeps the browser from ever deciding what a role may
reach. A `?next=` from the middleware wins over it, filtered through `safeNext` so the login page
cannot be turned into an open redirect.

Route protection lives in `src/middleware.ts`, which refreshes the session and sends a signed-out
visitor to the login page. It is **not** the access boundary — RLS is. A forged cookie still reads
nothing; the middleware only decides which page someone is shown.

Sign-out goes through `/api/auth/sign-out`. Clearing the cookie in the browser would leave the
refresh token valid.

The first account cannot be invited, because inviting requires an administrator. It is seeded
directly with `scripts/seed-super-admin.mjs`.

Everyone after is imported on the Workforce screen, which creates the profile, the `workforce` role
and a pending invitation. The worker claims it at `/claim` by entering the phone number on their own
record: their details appear only once it matches, and a mismatch says only that no invitation was
found. Claiming creates the auth user and links it to the profile; if the link fails the auth user
is deleted, because an auth user with no profile would block a second attempt.

Password reset goes through Supabase's recovery email, addressed by resolving the phone to the
account. The response is identical whether or not the number belongs to an account. The recovery
tokens arrive in the URL fragment, which never reaches the server, so the link can only be validated
in the browser.

## The prep room

Joining is gated twice: `getPrepRoomAccess` decides what the screen offers, and `/api/livekit/token`
checks again before minting. A token is proof of permission to LiveKit, so issuing one to an
ineligible worker would let anyone with the URL into the room.

Attendance is recorded from LiveKit's `participant_joined` and `participant_left` webhooks, never
from the browser. The on-screen timer is for the worker's own reassurance. Each event is stored, and
minutes are recomputed from the whole stream rather than incremented, so a redelivered or
out-of-order webhook converges on the same total instead of drifting. A duplicate event is a no-op:
the events table is unique on session, profile, kind and timestamp.

Marking prep attendance by hand cannot overwrite a record whose source is the room itself. Letting a
hand-entry replace measured presence would make the threshold negotiable.

## Time

`TODAY` is the date in Africa/Lagos, not in the viewer's zone. The register's edit window and which
Sunday is open follow the church's calendar, so a worker travelling abroad must not see a different
Sunday from the one their class is recording. It is evaluated once per page load: screens compare
dates during a render pass, and a value that changed mid-render could show a Sunday as both open and
closed.

The 10:15am cutoff needs the time as well, and a register open on a phone at 10:14 must lock itself
a minute later. Screens that show it hold `churchNow()` in state through `useChurchNow`, which
re-reads it every 15 seconds — one value per render, but never a stale one for long. The database
reads the same clock through `church_now()`, and the two close at the same minute.

There is no pretend date. Testing environments switch on **open marking** instead — every Sunday
editable at any time — with `NEXT_PUBLIC_OPEN_MARKING=true` in the app and `marking_policy` in the
database (`scripts/open-marking.mjs`). Both refuse production, so there the 10:15am rule always
holds. Wording about the day itself, such as the live count saying "so far", follows the real
Sunday rather than the switch.

## Brand

Logo and brand colours are fixed and may not be altered. Values sampled from
`public/images/GofamintLogo.png`: navy `#240C6C`, red `#CC2418`, white `#FCFCFC`.

Differentiation from EGC is by usage and weighting only:

|                      | EGC               | SBS                            |
| -------------------- | ----------------- | ------------------------------ |
| Chrome, nav, buttons | red-led           | navy-led                       |
| Red's role           | primary UI colour | logo and hairline accents only |

Red is excluded from buttons and navigation so that in the register it unambiguously means
"absent".

---

## Open items

| Item                                          | Status                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Year-end workforce review                     | Format, scoring and output undefined. Data collection is designed to absorb any reasonable report. Blocks the reporting phase only. |
| Automated category promotion                  | Deferred; handled manually via add/remove student.                                                                                  |
| Children's check-in and guardian verification | Not scoped.                                                                                                                         |
| Workforce reshuffle algorithm                 | Not defined.                                                                                                                        |
| Student/parent portal                         | Out of scope.                                                                                                                       |
| Absent-session scoring                        | Implemented as 0 for the whole session. Awaiting ratification.                                                                      |
