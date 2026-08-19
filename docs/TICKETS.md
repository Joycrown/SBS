# Screen Backlog

Frontend tickets for the SBS Digital Platform. Sequenced as a vertical slice: the class register
ships first as a working path, then the backlog fans out.

Requirements referenced here are defined in [`DECISIONS.md`](DECISIONS.md).

## Conventions

Every ticket is done only when all of the following hold:

- `npm run verify` passes (typecheck, lint, format, test)
- Screen renders correctly at 360px, 768px and 1280px
- Keyboard reachable; visible focus on every interactive element
- Loading, empty and error states implemented — not just the happy path
- No data source imported directly; all reads and writes go through `lib/data/repository`

`SBS-1x` tickets carry no UI. `SBS-2x` upward are screens.

Status: `todo` · `in progress` · `blocked` · `done`

---

# Epic A — Foundation

## SBS-10 · Database schema and generated types

**Status:** done · **Depends on:** none

Author the full Postgres schema as SQL migrations. Not applied to any instance — this ticket
produces the contract the UI is built against.

**Scope**

- Tables per the data model in `DECISIONS.md`: `school_years`, `quarters`, `categories`, `classes`,
  `class_sessions`, `students`, `enrollments`, `register_entries`, `visitors`, `profiles`,
  `profile_roles`, `class_assignments`, `prep_sessions`, `prep_attendance`, `prep_access_tokens`,
  `pass_requests`, `sunday_attendance`, `audit_log`
- Constraints that encode the rules: one active school year, one class assignment per person per
  year, unique register entry per student per session, participation ≤ 20, classwork ≤ 15,
  offering ≥ 0
- Hand-authored TypeScript types in `lib/data/types.ts` mirroring the schema

**Out of scope:** RLS policies, applying migrations, Supabase project setup.

**Acceptance criteria**

- Schema file parses as valid Postgres DDL
- Every entity in `DECISIONS.md` is represented
- `types.ts` exports a type per table; `npm run typecheck` clean
- Score ceilings and the single-active-year rule are enforced by database constraints, not only in
  application code

---

## SBS-11 · Repository interface and mock data layer

**Status:** done · **Depends on:** SBS-10

The seam that makes frontend-first safe. One interface, two implementations.

**Scope**

- `lib/data/repository.ts` — interface covering every read and write the UI needs
- `lib/data/mock/` — in-memory implementation with realistic fixtures: 1 school year, 4 quarters,
  4 categories, 12 classes, ~150 students, ~40 workforce, 6 weeks of register history including
  gaps and edge cases
- Provider selected by `NEXT_PUBLIC_DATA_SOURCE`
- Simulated latency and an error-injection switch so loading and error states are testable

**Out of scope:** Supabase implementation.

**Acceptance criteria**

- Mock implementation satisfies the interface with no `any` and no type assertions
- Fixtures include a student with no phone or email, a class at capacity, a worker with 0 passes
  remaining, and a visitor on their 3rd visit
- Mutations persist for the session so multi-step flows can be walked end to end
- Unit tests cover fixture integrity: no orphan foreign keys, no duplicate register entries

---

## SBS-12 · Design system primitives

**Status:** done · **Depends on:** none

The component vocabulary every screen draws from. Follows EGC's visual grammar with navy-led
chrome per `DECISIONS.md`.

**Scope**

`components/ui/`: `Button` (primary, secondary, outline, ghost, danger), `Input`, `Select`,
`Textarea`, `Checkbox`, `Chip` / `ChipGroup` (segmented selector), `Stepper` (numeric, for scores),
`Card`, `Badge` (status pills), `Table`, `Modal`, `Toast`, `Spinner`, `EmptyState`, `Avatar`,
`Tabs`, `Pagination`, `SearchInput` (debounced)

**Out of scope:** screen composition, layout shells.

**Acceptance criteria**

- Brand red appears in no primitive except where semantically "absent" or destructive
- `Stepper` is operable by keyboard and clamps to a passed maximum
- `ChipGroup` is a single tab stop with arrow-key navigation between options
- Every primitive forwards `className` and merges via `cn`
- A `/dev/ui` route renders every primitive in every state for visual review
- Unit tests on `Stepper` clamping and `ChipGroup` keyboard behaviour

---

## SBS-13 · App shells and role-aware navigation

**Status:** done · **Depends on:** SBS-12

**Scope**

- `AppShell` — sidebar on desktop, drawer with overlay on mobile, per EGC's pattern
- Navigation items filtered by role; active item as a solid navy pill
- Header with logo lockup, school year and quarter indicator, user menu
- Route groups: `(admin)`, `(workforce)`, `(worker)`, `(auth)`
- Mocked session provider exposing current role, switchable in development

**Out of scope:** real authentication, route protection middleware.

**Acceptance criteria**

- Switching mock role changes navigation without a reload
- Drawer closes on navigation and on overlay click; body scroll locks while open
- Active state resolves correctly for nested routes
- A development role switcher exists and is excluded from production builds

---

# Epic B — The register (vertical slice)

## SBS-20 · Class register

**Status:** todo · **Depends on:** SBS-11, SBS-13 · **Priority: highest**

The most-used screen in the product. A class workforce member records one Sunday for their class:
attendance, participation, classwork, and the class offering.

**Scope**

- Roster of enrolled students for the selected session
- Per student: attendance as a 3-state chip (present / late / absent), participation stepper 0–20,
  classwork stepper 0–15
- Live per-student total out of 50, and a class summary: present / late / absent counts, average
  score
- Single offering field for the session, in naira, visible to the workforce
- Week selector — chips or a date picker scoped to the active quarter
- "Mark all present" bulk action, then adjust exceptions
- Absent selection disables and zeroes that student's score inputs
- Autosave per row with a saving indicator and retry on failure
- Read-only when the session is locked for this role

**Out of scope:** visitor capture (SBS-21), adding or removing students (SBS-22), historical editing
by Super Admin (SBS-23).

**Data contract:** `getClassSession`, `getEnrolledStudents`, `saveRegisterEntry`,
`saveSessionOffering`, `getQuarterSessions`

**Acceptance criteria**

- Marking a student absent zeroes and disables both score inputs; the row total reads 0
- Restoring attendance re-enables the inputs; previously entered scores are not silently resurrected
- Steppers refuse values above their maximum by keyboard entry as well as by click
- Offering accepts a decimal amount, rejects negatives, and formats as naira on blur
- "Mark all present" leaves existing participation and classwork untouched
- A failed save shows an inline retry on the affected row and does not lose the entered value
- Usable one-handed on a 360px viewport: no horizontal scroll, controls at least 44px
- Recording a full 15-student class requires no page reload
- Unit tests: absent zeroing, stepper clamping, class summary arithmetic

**Note:** absent scores 0 for the whole session, per `DECISIONS.md`. Confirmed policy.

---

## SBS-21 · Visitor capture and conversion

**Status:** todo · **Depends on:** SBS-20

**Scope**

- "Add visitor" from the register, captured against that class and session
- Fields: full name, phone, email, address, gender, how they heard of SBS, invited by
- Visitors listed on the session alongside the roster, visually distinct from enrolled students
- Visit count per returning visitor, matched on phone or name
- On the 3rd visit, a "Convert to student" call to action
- Conversion prefills a student form from visitor details, issues a student code, enrols them into
  the class for the active year, and preserves the link to the visitor record

**Data contract:** `addVisitor`, `getSessionVisitors`, `getVisitorHistory`, `convertVisitorToStudent`

**Acceptance criteria**

- A visitor can be saved with a name alone; all other fields optional
- Returning visitor is detected and their visit count increments rather than creating a duplicate
- The conversion call to action appears on the 3rd visit and not before
- Converting a visitor makes them appear in the roster from that session onward, not retroactively
- The originating visitor record remains queryable after conversion
- Unit tests: visit-count matching, conversion threshold

---

## SBS-22 · Roster management

**Status:** todo · **Depends on:** SBS-20

How a student ageing into the next category is handled until automated promotion is scoped.

**Scope**

- Add an existing student to this class, searching within the same category
- Remove a student from this class with a required reason
- Removal ends the enrolment; it does not delete the student or their history
- Roster change history visible on the class

**Acceptance criteria**

- Removing a student preserves every past register entry
- A removed student disappears from future sessions but remains on past ones
- Adding a student mid-quarter does not fabricate entries for earlier sessions
- Capacity is warned about but not blocked
- Search cannot return students from another category

---

## SBS-23 · Register history and Super Admin editing

**Status:** todo · **Depends on:** SBS-20

**Scope**

- Quarter view: weeks as columns, students as rows, scores in cells
- Per-student and per-class quarter totals and averages
- Workforce sees read-only history; Super Admin can edit any cell in any past session
- Every Super Admin edit writes an audit entry: who, what, old value, new value, when
- Edited cells are visually marked, with the audit trail on hover or tap

**Acceptance criteria**

- Workforce cannot edit a past session through the UI or by direct URL
- A Super Admin edit produces exactly one audit entry per changed field
- Quarter totals recompute immediately after an edit
- A 14-week by 15-student grid remains readable on mobile via horizontal scroll with a pinned name
  column

---

## SBS-24 · Class workforce dashboard

**Status:** todo · **Depends on:** SBS-13

Landing screen for a teacher or secretary.

**Scope**

- This week's register status: not started, in progress, or complete
- Primary call to action into the current register
- Class summary: enrolled count, average attendance this quarter, offering total this quarter
- Own prep attendance summary and remaining free Thursdays
- Recent visitors awaiting conversion

**Acceptance criteria**

- Correctly identifies the current Sunday relative to Africa/Lagos
- Shows a distinct state before the first Sunday of a quarter
- Every figure traces to a repository call; nothing hardcoded

---

# Epic C — Students and classes

## SBS-30 · Student roster (admin)

**Status:** todo · **Depends on:** SBS-11, SBS-13

**Scope:** All students, filterable by category, class and enrolment status; search by name or
student code; sortable; paginated; links to student profile; export current view to CSV.

**Acceptance criteria**

- Search matches partial names and exact student codes
- Filters compose correctly and survive pagination
- Handles 1,000 fixture rows without noticeable lag
- Export reflects active filters, not the whole table

---

## SBS-31 · Student profile

**Status:** todo · **Depends on:** SBS-30

**Scope:** Identity and contact details, category-conditional fields (guardian for
Children/Teenagers, occupation for Adults/Youths, day+month date of birth for Adults/Youths),
enrolment history across years, attendance and score history by quarter, originating visitor record
if converted, edit form for Super Admin.

**Acceptance criteria**

- Only the fields relevant to the student's category are rendered
- Date of birth input offers day and month only for Adults and Youths
- Score history matches the register; a discrepancy is a failure
- Student code is displayed and cannot be edited

---

## SBS-32 · Student CSV import

**Status:** todo · **Depends on:** SBS-11, SBS-12

Super Admin only, bulk across categories, all-or-nothing, insert-only.

**Scope**

- Downloadable template with the correct headers
- Drag-and-drop or file picker upload, client-side parse
- Pre-flight validation report before anything is written: total rows, valid, invalid, duplicate
  warnings
- Per-row errors listed with row number, column and reason
- Duplicate detection on full name + category + date of birth as a warning requiring explicit
  acknowledgement
- Target class assignment per row or a single class for the whole file
- Confirmation step stating exactly how many students will be created
- Post-import summary with the issued student codes

**Out of scope:** updating existing students, worker import (SBS-41).

**Acceptance criteria**

- A file with any invalid row imports nothing
- Duplicate warnings do not block import once acknowledged
- Malformed CSV, wrong headers, and empty files each produce a clear message rather than a crash
- A 500-row file validates without freezing the browser
- Student codes are sequential and unique
- Unit tests on the parser and validator: missing required column, bad gender value, malformed date,
  duplicate within the same file, trailing empty rows, BOM and quoted commas

---

## SBS-33 · Category and class management

**Status:** todo · **Depends on:** SBS-11, SBS-13

**Scope:** Four fixed categories with class counts; create, rename and archive classes within a
category for the active year; assign 2 teachers and 1 secretary per class from the workforce pool;
class detail showing roster, assigned workforce, and session history.

**Acceptance criteria**

- A person already assigned to a class this year cannot be assigned to a second
- All three positions carry identical write permissions; only the label differs
- Archiving a class preserves its history and removes it from active selection
- Assignment is scoped to the active school year

---

# Epic D — Workforce and prep class

## SBS-40 · Workforce roster and profile

**Status:** todo · **Depends on:** SBS-11, SBS-13

**Scope:** All workforce with class assignment, always-remote flag, free Thursdays remaining and
attendance rate; profile showing prep and Sunday attendance history, pass usage, assignment history
across years; Super Admin can toggle always-remote and edit details.

**Acceptance criteria**

- Always-remote workers show no free-Thursday balance, since they are exempt
- Attendance rate arithmetic is covered by a unit test
- Toggling always-remote does not retroactively alter recorded attendance

---

## SBS-41 · Worker CSV import and invitations

**Status:** todo · **Depends on:** SBS-32

**Scope:** As SBS-32, plus `is_always_remote`, with phone and email required. Import queues one
invitation per worker. An invitation status list shows sent, claimed and expired, with a resend
action.

**Acceptance criteria**

- Rows missing phone or email are rejected at pre-flight
- Duplicate phone numbers within the file, or against existing workers, are rejected rather than
  warned — phone is the login identifier
- Invitation queueing is visible in the UI even though sending is stubbed until Phase 8
- Invalid phone formats are caught before import

---

## SBS-42 · Claim account

**Status:** todo · **Depends on:** SBS-12

Unauthenticated, opened from the emailed invitation link.

**Scope:** Token-scoped page; prompt for phone number as a second factor; on match, display the
invited person's details for confirmation; on confirmation, set a password; then sign in.

**Acceptance criteria**

- No details are displayed before the phone number matches the invited record
- An invalid, expired or already-used token shows a clear message and no form
- Visiting without a token is rejected outright
- Phone mismatch reveals nothing about the invited record
- Password rules are stated up front, not only on failure
- A claimed token cannot be reused

---

## SBS-43 · Physical prep attendance marking

**Status:** todo · **Depends on:** SBS-11, SBS-13

Super Admin marks Thursday attendance on site.

**Scope:** Session selector; full workforce list with search; "mark all present" then exceptions;
always-remote and pass-holding workers shown as self check-in, not manually markable; session mode
selector (physical, online, combined); per-session save with a summary.

**Acceptance criteria**

- Marking 60 workers takes no more than three interactions plus exceptions
- Self-check-in workers cannot be manually overridden
- Setting mode to combined suppresses all free-Thursday consumption for that session
- Attendance totals reconcile against the workforce count

---

## SBS-44 · Free Thursday request

**Status:** todo · **Depends on:** SBS-11, SBS-13

Worker self-service.

**Scope:** Remaining balance out of the year's allowance; request a pass for the coming Thursday;
Wednesday 23:59 Africa/Lagos cutoff shown as a countdown; confirmation stating that the pass is
consumed on request and not refunded if unattended; request history; a clear terminal state at zero
balance.

**Acceptance criteria**

- Balance decrements immediately on request
- Requesting is impossible after the cutoff, and the cutoff is computed in Africa/Lagos regardless
  of device timezone
- At zero balance the request control is disabled with the reason stated
- Always-remote workers never see this screen
- The non-refundable consequence is stated before confirmation, not after
- Unit tests on cutoff evaluation across timezones and on balance arithmetic

---

## SBS-45 · Pass request administration

**Status:** todo · **Depends on:** SBS-44

**Scope:** Requests for the coming Thursday; grant an extra pass to at most 2 workers per week, with
the weekly grant allowance and remaining grants displayed; grant history.

**Acceptance criteria**

- The third grant attempt in a week is blocked with the reason stated
- A grant adds a pass rather than restoring a consumed one, and the distinction is visible
- The weekly allowance resets on the correct day boundary
- Unit test on grant-limit enforcement

---

## SBS-46 · Prep room

**Status:** todo · **Depends on:** SBS-13

Flagship feature. This ticket delivers the interface with mocked presence; LiveKit wiring is
Phase 8.

**Scope:** Pre-join screen showing microphone permission, device selection and eligibility;
participant grid with speaking indicator and mute state; self mute and unmute; elapsed time and a
progress indicator toward the 20-minute presence threshold; leave with confirmation; connection
state banners; post-leave summary stating whether presence was recorded.

**Out of scope:** LiveKit tokens and transport, join and leave webhooks, recording.

**Acceptance criteria**

- Ineligible users cannot reach the room by direct URL
- Denied microphone permission is explained with recovery steps rather than failing silently
- Presence progress is visible before the 20-minute threshold, and crossing it is confirmed
- Leaving before 20 minutes warns that presence will not be recorded
- Reconnection is attempted with visible state; accumulated minutes are not reset
- Renders acceptably with 100 mocked participants

---

## SBS-47 · Sunday workforce attendance

**Status:** todo · **Depends on:** SBS-43

**Scope:** As SBS-43 for the Sunday teaching day, with no online or pass concepts. Optionally
grouped by class for reconciliation against who taught.

**Acceptance criteria**

- Free-Thursday logic is entirely absent from this screen
- Sunday and Thursday records are stored and displayed separately
- A worker absent on Thursday but present on Sunday is recorded correctly

---

## SBS-48 · Worker self-service attendance

**Status:** todo · **Depends on:** SBS-13

**Scope:** Own Thursday and Sunday attendance across the year, by quarter; free Thursdays used and
remaining; attendance rate; explanation of how each absence was determined, including automatic
absence from an exhausted balance or a session under 20 minutes.

**Acceptance criteria**

- Every absence displays its cause; no unexplained absences
- Automatic absences are distinguishable from manually marked ones
- Figures agree with the administrative view for the same worker

---

# Epic E — Administration

## SBS-50 · Super Admin dashboard

**Status:** todo · **Depends on:** SBS-13

**Scope:** Active school year and quarter with week progress; registers submitted this week against
total classes, with outstanding classes named; total enrolment by category; offering total this week
and this quarter; prep attendance for the last session; pending pass requests; recent visitors and
conversions.

**Acceptance criteria**

- Outstanding registers are actionable, linking to the class
- All figures derive from repository calls
- Distinct state before the year's first Sunday

---

## SBS-51 · School year and quarter setup

**Status:** todo · **Depends on:** SBS-11, SBS-12

**Scope:** Create a school year with start and end dates; define 4 quarters with lesson counts of 12
or 13 plus one revision Sunday; preview of generated Sundays per quarter; free-Thursday allowance and
weekly grant allowance for the year; activate a year, blocked while another is active; close a year.

**Acceptance criteria**

- Activation is refused while another year is active, with the reason stated
- Generated Sunday count matches the sum of quarter weeks and is previewed before commit
- A closed year's records remain readable
- Allowances are per year, not global constants
- Unit tests on Sunday generation across quarter configurations

---

## SBS-52 · Annual reshuffle

**Status:** todo · **Depends on:** SBS-51 · **Highest risk in the backlog**

Rewrites every enrolment in a category. Preview, confirm, commit.

**Scope:** Per category, set the number of classes and target students per class; run the shuffle
balanced on gender and prior attendance; preview showing each proposed class with gender split and
average prior attendance; per-student before and after; manual override by dragging or reassigning a
student before commit; explicit confirmation naming the number of students affected; prior year
assignments preserved as history.

**Out of scope:** automated category promotion; workforce reshuffle algorithm.

**Acceptance criteria**

- Nothing is written until commit; abandoning the preview changes nothing
- Gender split across proposed classes is within one of even where numbers allow
- Prior-year enrolments remain intact and queryable after commit
- Uneven division distributes the remainder rather than overfilling one class
- Repeat placement in the same class is permitted and not treated as an error
- A student may appear in exactly one proposed class
- Manual overrides survive into commit
- Unit tests on the shuffle: even gender distribution, remainder handling, no student lost or
  duplicated, deterministic under a fixed seed

---

## SBS-53 · Reports and export

**Status:** todo · **Depends on:** SBS-23, SBS-40

Report structure for the year-end workforce review is not yet defined. This ticket covers only what
is confirmed.

**Scope:** Class register export for a quarter or year as CSV; student score ranking per class and
per category for prize determination; offering summary by class, quarter and year; workforce
attendance summary for Thursday and Sunday; enrolment and visitor conversion counts.

**Out of scope:** the year-end workforce review report; PDF output.

**Acceptance criteria**

- Exports open cleanly in Excel, including names containing commas and diacritics
- Ranking ties are shown as ties, not ordered arbitrarily
- Every total reconciles against the corresponding screen
- Filters applied on screen carry into the export

---

## SBS-54 · Audit log

**Status:** todo · **Depends on:** SBS-23

Required because scores determine prizes and Super Admin can edit history without limit.

**Scope:** Chronological log of record changes; filter by actor, entity type, date range; each entry
shows actor, action, entity, field, old and new value, timestamp; link to the affected record.

**Acceptance criteria**

- Every Super Admin edit to a register entry appears
- Entries are immutable through the UI
- Old and new values are both shown
- Filters compose and paginate correctly

---

# Epic F — Authentication and shared states

## SBS-60 · Sign in

**Status:** todo · **Depends on:** SBS-12

Phone and password, per `DECISIONS.md`.

**Scope:** Phone and password form; logo lockup on a navy-led layout; validation and authentication
error states distinguished; password visibility toggle; forgotten-password entry point; redirect by
role after sign-in.

**Acceptance criteria**

- Authentication failure does not reveal whether the phone number exists
- Field validation errors and credential errors read differently
- Submitting twice does not fire two requests
- Autofill and password managers work
- Each role lands on its correct dashboard

---

## SBS-61 · Password reset

**Status:** todo · **Depends on:** SBS-60

**Scope:** Request reset by phone; confirmation stating that an email was sent, without confirming
whether the account exists; token-scoped set-new-password screen; expired and used token states.

**Acceptance criteria**

- The confirmation message is identical whether or not the account exists
- An invalid or expired token shows no form
- Password rules are stated before submission

---

## SBS-62 · Shared states and PWA shell

**Status:** todo · **Depends on:** SBS-13

**Scope:** 404 and 500 pages in the brand shell; offline indicator with queued-write notice;
install prompt; app icons and splash; loading skeletons for list and detail layouts; global toast
host.

**Acceptance criteria**

- Installs to a phone home screen with the correct icon and navy theme colour
- The offline indicator appears on connection loss and clears on recovery
- Error pages offer a route back rather than a dead end
- Skeletons match the layout they replace, avoiding layout shift

---

# Sequencing

| Wave | Tickets                                | Outcome                                   |
| ---- | -------------------------------------- | ----------------------------------------- |
| 1    | SBS-10, SBS-11, SBS-12                 | Contract, mock data, component vocabulary |
| 2    | SBS-13, SBS-20                         | A working register — first demoable value |
| 3    | SBS-21, SBS-22, SBS-24                 | Complete class workforce experience       |
| 4    | SBS-60, SBS-42, SBS-61                 | Authentication surface                    |
| 5    | SBS-30, SBS-31, SBS-32, SBS-33         | Students and classes with import          |
| 6    | SBS-40, SBS-41, SBS-43, SBS-47, SBS-48 | Workforce management                      |
| 7    | SBS-44, SBS-45, SBS-46                 | Prep class and free Thursdays             |
| 8    | SBS-50, SBS-51, SBS-52                 | Administration and reshuffle              |
| 9    | SBS-23, SBS-53, SBS-54                 | History, reporting, audit                 |
| 10   | SBS-62                                 | PWA and shared states                     |

Waves 2 and 3 deliver the pilot's core loop. Wave 8's reshuffle is not needed until August 2027 but
is scheduled before reporting because it shapes how enrolment history is read.

## Deferred pending scope

| Item                                          | Blocks                      |
| --------------------------------------------- | --------------------------- |
| Year-end workforce review format              | Part of SBS-53              |
| Children's check-in and guardian verification | No ticket yet               |
| Workforce reshuffle algorithm                 | Part of SBS-52              |
| Automated category promotion                  | Handled manually via SBS-22 |
