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
- Only Super Admin may edit historical records, without time limit.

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
- Workforce is also reshuffled annually; algorithm not yet defined.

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
- Workers request a pass in-app; cutoff Wednesday 23:59 Africa/Lagos. The pass is consumed on
  request and is not refunded if they fail to attend.
- Super Admin may grant extra passes to at most 2 workers per week. A grant is an extra pass,
  never a refund.
- Weekly tokenised join links are emailed only to always-remote workers and those who consumed a
  pass. An in-app join button, gated by the same server-side eligibility check, is the primary
  entry point so email failure cannot block attendance.

## CSV import

- Super Admin only; bulk across categories.
- All-or-nothing, preceded by a pre-flight validation report.
- Insert-only for v1.
- Duplicate detection is a soft warning on `full_name + category + date of birth`, surfaced for
  human adjudication rather than auto-rejected.
- Worker import triggers a welcome email with a single-use invite token. The claim flow opens from
  that link, asks for the phone number as a second factor, displays the matched details for
  confirmation, then sets a password. Primary login is phone + password.

## Technical

| Choice                  | Rationale                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Next.js 15 (App Router) | Next 16 is too new for the LiveKit/Serwist/Supabase ecosystem.                                                      |
| Tailwind 3              | Parity with the EGC codebase; Tailwind 4's CSS-first config would fork our styling conventions.                     |
| Supabase + RLS          | Access rules belong in the database. EGC's app-layer HOC approach does not express "teacher sees only their class". |
| LiveKit                 | Per PRD. EGC has working Agora token generation as a proven in-house fallback.                                      |
| Repository pattern      | UI is built against a typed interface backed by mock fixtures, then swapped to Supabase without touching screens.   |
| npm `overrides`         | Patches `postcss` and `sharp` advisories inside Next 15 without upgrading to Next 16.                               |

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
