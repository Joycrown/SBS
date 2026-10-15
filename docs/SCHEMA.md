# Database schema

How the Sunday Bible School data fits together, as of migration `0026`. Every table lives in the
`public` schema of the Supabase project and is protected by row level security
([DECISIONS.md](DECISIONS.md#access-control)).

The diagrams are Mermaid. GitHub renders them; in VS Code install a Mermaid preview extension, or
paste a block into <https://mermaid.live>. Only the columns that matter to the shape are shown.

## The big picture

Everything hangs off two things: the **school year**, which every class, enrolment and Sunday
belongs to, and the **profile**, which is any member of the workforce.

```mermaid
flowchart LR
  subgraph year["A school year"]
    Q[quarters] --> CS[class_sessions<br/>one per class per Sunday]
    C[classes] --> CS
    C --> E[enrollments]
    C --> CA[class_assignments]
    CS --> RE[register_entries]
    CS --> VA[visitor_attendance]
    PS[prep_sessions<br/>Thursdays]
  end

  CAT[categories<br/>Adults · Youths · Teenagers · Children] --> C
  S[students] --> E
  S --> RE
  V[visitors] --> VA
  V -. converted to .-> S
  P[profiles<br/>the workforce] --> CA
  P --> PA[prep_attendance]
  PS --> PA
  P --> SA[sunday_attendance]
  C -. carried into next year .-> C
```

## Classes, students and the register

The part of the schema that records a Sunday. Each class belongs to one year; the
`carried_from_class_id` link joins this year's class to last year's, so a class can be followed
across years.

```mermaid
erDiagram
  school_years ||--|{ quarters : "is divided into"
  school_years ||--o{ classes : "runs"
  categories ||--o{ classes : "groups"
  classes |o--o| classes : "carried_from_class_id"
  classes ||--o{ class_sessions : "meets on"
  quarters ||--o{ class_sessions : "contains"
  students ||--o{ enrollments : "enrolled through"
  classes ||--o{ enrollments : "holds"
  school_years ||--o{ enrollments : "scopes"
  class_sessions ||--o{ register_entries : "is marked in"
  students ||--o{ register_entries : "is marked by"
  profiles ||--o{ class_assignments : "teaches through"
  classes ||--o{ class_assignments : "is taught through"
  school_years ||--o{ class_assignments : "scopes"

  school_years {
    uuid id PK
    text label "2026/2027"
    date starts_on
    date ends_on
    enum status "draft, active or closed, one active"
  }
  quarters {
    uuid id PK
    uuid school_year_id FK
    smallint ordinal "1 to 4"
    smallint lesson_count "12 or 13, plus a revision Sunday"
  }
  categories {
    uuid id PK
    enum code "fixed four"
    text name
  }
  classes {
    uuid id PK
    uuid school_year_id FK
    uuid category_id FK
    text name "unique per year and category"
    smallint capacity
    boolean is_archived
    uuid carried_from_class_id FK "the class it continues, unique"
  }
  class_sessions {
    uuid id PK
    uuid class_id FK
    uuid quarter_id FK
    date session_date "unique per class"
    smallint week_ordinal
    numeric offering_amount
  }
  students {
    uuid id PK
    text student_code "immutable"
    text full_name
    boolean is_active
  }
  enrollments {
    uuid id PK
    uuid student_id FK
    uuid class_id FK
    uuid school_year_id FK
    date started_on
    date ended_on "null while open, one open per year"
    enum end_reason "year_ended, moved_class, moved_category, left_school, removed"
  }
  register_entries {
    uuid id PK
    uuid class_session_id FK
    uuid student_id FK
    enum attendance "present, late, absent"
    smallint participation_score "0 to 20"
    smallint classwork_score "0 to 15"
  }
  profiles {
    uuid id PK
    text full_name
    text phone "the sign-in identifier"
  }
  class_assignments {
    uuid id PK
    uuid class_id FK
    uuid profile_id FK
    uuid school_year_id FK "one class per person per year"
    enum position "teacher or secretary"
  }
```

## How a class moves from one year to the next

Activating a new year copies every class that is not archived. The old rows are never changed, so
last year reads exactly as it ran. Students and workforce are not copied: enrolments close with the
year, the reshuffle opens new ones, and workforce are assigned fresh.

```mermaid
flowchart LR
  subgraph y1["2026/2027 — closed"]
    A1["Adults A"]
    B1["Adults B"]
    P1["Youth P<br/>archived"]
    E1["enrollments<br/>ended: year_ended"]
  end

  subgraph y2["2027/2028 — active"]
    A2["Adults A"]
    B2["Adults B<br/>renamed Adults Blue"]
    E2["enrollments<br/>opened by the reshuffle"]
  end

  A1 -- carried_from_class_id --> A2
  B1 -- carried_from_class_id --> B2
  P1 -. not carried .-x y2
  E1 -. reshuffle reads .-> E2
```

- **Archived** classes stop here. Unarchiving one from an earlier year opens it again in the active
  year as a new row, linked to the archived one, so its history stays one chain.
- **Renaming** changes only the current year's row. Past years keep the name the class had then.
- **Past years** are visible to the Super Admin only: `my_class_ids()` gives workforce the active
  year's classes and nothing else, and no archived class at all.

## Visitors

```mermaid
erDiagram
  classes ||--o{ visitors : "received"
  school_years ||--o{ visitors : "scopes"
  visitors ||--o{ visitor_attendance : "attends"
  class_sessions ||--o{ visitor_attendance : "on"
  visitors |o--o| students : "converted_student_id"
  visitors ||--o{ visitor_letters : "is written to"
  students ||--o{ pastoral_letters : "is written to"

  visitors {
    uuid id PK
    uuid class_id FK
    uuid school_year_id FK
    text full_name
    date first_seen_on
    uuid converted_student_id FK
  }
  visitor_attendance {
    uuid id PK
    uuid visitor_id FK
    uuid class_session_id FK
    enum attendance
  }
  visitor_letters {
    uuid id PK
    uuid visitor_id FK
    enum kind
  }
  pastoral_letters {
    uuid id PK
    uuid student_id FK
  }
```

## Workforce, roles and the Thursday prep class

```mermaid
erDiagram
  profiles ||--o{ profile_roles : "holds"
  profiles ||--o{ invitations : "claims through"
  school_years ||--o{ prep_sessions : "has Thursdays"
  quarters |o--o{ prep_sessions : "contains"
  prep_sessions ||--o{ prep_attendance : "marked in"
  prep_sessions ||--o{ pass_requests : "requested for"
  prep_sessions ||--o{ prep_access_tokens : "issued for"
  prep_sessions ||--o{ prep_presence_events : "logged in"
  profiles ||--o{ prep_attendance : ""
  profiles ||--o{ pass_requests : ""
  profiles ||--o{ prep_access_tokens : ""
  profiles ||--o{ prep_presence_events : ""
  school_years ||--o{ sunday_attendance : "scopes"
  profiles ||--o{ sunday_attendance : "teaching attendance"
  profiles ||--o{ workforce_letters : "is written to"
  profiles ||--o{ audit_log : "acted"

  profile_roles {
    uuid profile_id FK
    enum role "super_admin, admin or workforce"
  }
  prep_sessions {
    uuid id PK
    uuid school_year_id FK
    date session_date "unique school-wide"
    enum mode "physical, online or combined"
  }
  prep_attendance {
    uuid prep_session_id FK
    uuid profile_id FK
    enum status
  }
  pass_requests {
    uuid prep_session_id FK
    uuid profile_id FK
    uuid granted_by FK
  }
  sunday_attendance {
    uuid school_year_id FK
    uuid profile_id FK
    date session_date
    enum status
  }
  audit_log {
    bigint id PK
    uuid actor_profile_id FK
    text entity_table
    text field_name
  }
```

Two single-purpose tables stand outside these groups: `marking_policy`, the one-row switch for open
marking on testing databases, and `live_attendance_pulse`, which the live attendance page listens
to.

## Rules the database enforces on classes

| Rule | Where |
| --- | --- |
| A class carries into the next year at most once | unique index `classes_carried_from_unique` |
| A class cannot be archived while students are enrolled | trigger on `classes` |
| Nobody can be enrolled in, or assigned to, an archived class | triggers on `enrollments` and `class_assignments` |
| Workforce reach only their own class, this year, and not once it is archived | `my_class_ids()`, read by every class policy |
| One open enrolment per student per year | partial unique index `enrollments_one_open_per_year` |
| One class per workforce member per year | unique `(profile_id, school_year_id)` on `class_assignments` |
