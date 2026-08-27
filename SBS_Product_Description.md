# Product Requirements Document
## SBS Digital Platform — The Gospel Faith Mission International, Pace Setters Assembly, Akure

**Status:** Draft for cofounder review
**Last updated:** August 10, 2026

---

## 1. Product Overview

The SBS Digital Platform replaces Sunday Bible School's entirely paper-based record-keeping with a single digital system. It covers two parallel operations that currently run on paper: **student-side tracking** (enrollment, attendance, punctuality, participation, classwork, visitors) and **workforce-side tracking** (Thursday preparatory class and Sunday attendance, feeding into a year-end review).

Sunday Bible School runs on an annual cycle, August through August, organized into four categories — **Adults, Youths, Teenagers, Children** — each split into multiple classes of roughly 10–15 students.

The platform's flagship differentiator is a **native in-app live audio preparatory class**, replacing the current WhatsApp/Google Meet workaround for workforce members who can't attend Thursday prep in person.

---

## 2. Goals

- Eliminate paper registers and visitor slips as the system of record
- Give administrators a single, holistic, always-current view of any class, student, or worker
- Make historical records instantly retrievable instead of requiring a search through physical folders
- Remove the weekly manual overhead of re-adding remote workers to a WhatsApp group or Meet link
- Automate the workforce year-end review instead of manually tallying paper sheets
- Keep infrastructure cost negligible relative to a volunteer-run ministry budget

---

## 3. User Roles & Permissions

| Role | Description | Core permissions |
|---|---|---|
| **Super Admin** | Oversees SBS as a whole | Full read/write across all categories, classes, and workforce records; marks physical workforce attendance |
| **Category Lead / Teacher** | Runs a specific class | Read/write attendance, punctuality, participation, classwork, and visitor entries for their own class(es) only |
| **Worker (physical-default)** | Attends prep class in person by default | Self-service: view own attendance history and free-Thursday balance; check in online when using a free Thursday |
| **Worker (always-remote)** | Approved to always attend prep online | Self-service check-in to every prep session; view own attendance history |
| **Visitor** | First-time guest | No login; captured via a form filled by the teacher |

Permissions are enforced with Supabase Row Level Security — access rules live in the database itself, not just the app layer.

*Not yet defined: whether students or parents get any direct login/portal access. Current assumption is no — students are managed entirely by teachers. Flag if this should change.*

---

## 4. Feature Set

### 4.1 Student & Class Management
- One-time digital enrollment per student, capturing their details against their class
- Weekly digital register per class replaces the paper register, tracking:
  - Attendance (present/absent)
  - Punctuality (on-time/late)
  - Class participation
  - Classwork completion
- All entries editable only by the teacher(s) assigned to that class, visible platform-wide to Super Admin

### 4.2 Visitor Management
- Digital form replaces the paper visitor slip
- Captured per class, per session, tied to that class's record for later reference
- Prevents the current risk of a visitor's details being lost on a loose paper slip

### 4.3 Workforce Attendance Management
- Super Admin marks workforce attendance on two separate days:
  - **Thursday** — preparatory class
  - **Sunday** — teaching day
- Both feed automatically into the year-end workforce review (see 4.5)

### 4.4 Smart Online Prep Class (flagship feature)
A native, in-app, interactive live audio room for Thursday preparatory class — no third-party app required. Any participant can unmute and speak.

**Attendance tracks:**
| Track | Behavior |
|---|---|
| Physical (default) | Marked by Super Admin on-site, as today |
| Always-remote worker | Self check-in in-app; always marked present; **not** part of the free-Thursday allowance |
| Free Thursday allowance | Physical-default workers get **5 online passes per school year**; using one still marks them present and decrements the balance |
| Free Thursdays exhausted | **Automatic absence** — no manual override |
| Whole-class online shift | Rare, unforeseen-circumstance sessions (up to ~200 min) where the entire prep class moves online; **no one's** free-Thursday balance is touched |

**Additional rules:**
- No late-join penalty at this stage — attendance is binary (present/absent)
- Every join/leave is logged automatically by the audio infrastructure and written to attendance — no manual entry required
- Typical usage: 5–7 always-remote workers, 70–90 minutes/week; rare combined sessions up to ~100 participants and 200 minutes

### 4.5 Year-End Workforce Review
- Thursday and Sunday attendance data compiles automatically across the school year
- *Not yet scoped in detail: exact report format, scoring/weighting logic, and what "review" output looks like for administration. Pending a future scoping session.*

---

## 5. Data Model Overview

Core entities (first pass — subject to refinement during schema design):

```
profiles (role: super_admin / category_lead / worker)
categories (Adults, Youths, Teenagers, Children)
  └── classes
        └── students
              └── attendance_records (per weekly session)
        └── visitors (per weekly session)
prep_sessions (date, mode: physical / online / combined)
  └── worker_prep_attendance (worker_id, status, free_thursday_used: bool)
worker_sunday_attendance (worker_id, date, status)
```

---

## 6. Technical Architecture

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router) + TypeScript |
| Access model | Installable PWA (Serwist for service worker/offline caching) — no app store |
| Backend | Supabase (Postgres, Auth, Storage, Realtime) |
| Access control | Supabase Auth + Row Level Security, role-based |
| Live audio | LiveKit — token generation and join/leave webhooks handled via Next.js Route Handlers |
| Hosting | Vercel (frontend) + Supabase Cloud (backend) |
| Offline strategy | Lightweight resilience for v1 (auto-retry on reconnect); full offline-first deferred until pilot data shows it's needed |

**Cost:** Both Supabase and LiveKit usage sit comfortably within free-tier allowances most months at current SBS scale; worst-case months (combined prep sessions) still land in single-digit-to-low-teens monthly dollars.

---

## 7. Rollout Plan

1. Pilot with one class per category running the digital system alongside the existing paper process
2. Validate in practice before retiring paper entirely
3. Full rollout across all categories and classes

---

## 8. Out of Scope for Now / Pending Requirements

These are known gaps, intentionally not designed yet:

- **Children's check-in and safety workflows** — how children are checked in/out, guardian verification, etc.
- **Age-group promotion and graduation logic** — how a student moves from Children → Teenagers → Youths → Adults over time
- **Detailed year-end reporting requirements** — exact structure and content of the annual review output
- **Student/parent portal access** — currently assumed out of scope; confirm if this should be added

---

## 9. Open Questions for Next Session

- Should always-remote workers have any cap on how many prep sessions they can miss entirely (beyond simply being marked absent)?
- What does the Super Admin's "mark physical attendance" screen need to look like — bulk mark-all-present with exceptions, or per-worker toggle?
- Any reporting/export requirement (e.g., CSV/PDF export of a term's records) for offline record-keeping or church leadership review?
