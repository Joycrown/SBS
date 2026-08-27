# SBS Digital Platform

Sunday Bible School records for The Gospel Faith Mission International, Pace Setters Assembly,
Akure — enrollment, weekly registers, visitors, workforce attendance, and the Thursday online
preparatory class.

## Requirements

Node 20.9 or later, and a Supabase project.

## Setup

```bash
npm install
cp .env.example .env.local     # fill in the Supabase values
npm run dev
```

There is no offline mode: every screen reads through Supabase, and the app fails at boot rather
than mid-Sunday if its credentials are missing. See
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for provisioning a project.

### First run against an empty database

```bash
node scripts/apply-migration.mjs supabase/migrations/0001_initial_schema.sql   # and each after it
node scripts/seed-super-admin.mjs "Full Name" 08012345678 you@example.com
node scripts/setup-school-year.mjs 2026/2027 2026-08-02
```

Nobody can be invited before the first administrator exists, so that account is seeded directly.
Everyone after is imported from the Workforce screen and claims their own account.

## Scripts

| Command                       | Purpose                                                       |
| ----------------------------- | ------------------------------------------------------------- |
| `npm run dev`                 | Development server                                            |
| `npm run build`               | Production build                                              |
| `npm run typecheck`           | TypeScript, no emit                                           |
| `npm run lint`                | ESLint                                                        |
| `npm run test`                | Vitest — unit tests only, no database needed                  |
| `npm run test:integration`    | Vitest against a real database; needs credentials             |
| `npm run verify`              | Typecheck + lint + format check + test — the pre-commit gate   |
| `npm run db:types`            | Regenerate `database.types.ts` from the live schema           |
| `npm run db:check`            | Confirm connectivity and that every table exists              |

## Architecture

```
src/
  app/
    (app)/             Signed-in screens
    (auth)/            Sign in, claim, reset password
    api/               Auth, LiveKit token and webhook
  components/
    ui/                Design-system primitives
    layout/            Shells, navigation, session
  lib/
    data/
      types.ts         Domain types
      repository.ts    Interface every screen calls
      supabase/        The implementation, split by area
    domain/            Business rules — scoring, allowances, validation
    supabase/          Client construction, row mappers, generated types
    livekit/           Join tokens, webhook verification, room hook
```

Screens never build a query. They call the repository interface, and every call it makes passes
through row level security, so a workforce member's results are scoped to their own class without
any query saying so. Business rules live in `lib/domain` and are unit-tested without a DOM or a
database.

Three things are decided server-side and never trusted from the browser: which routes a role may
reach, whether a worker may join the prep room, and how many minutes they were present.

## Conventions

- Strict TypeScript. `any` is a lint error.
- Self-documenting code. Comments explain why, not what.
- `npm run verify` must pass before anything is committed.

## Documentation

- [`docs/DECISIONS.md`](docs/DECISIONS.md) — confirmed requirements and engineering decisions
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — provisioning, migrations, and the pre-pilot checklist
- [`SBS_Product_Description.md`](SBS_Product_Description.md) — original PRD, superseded where the
  decision record disagrees
