# SBS Digital Platform

Sunday Bible School records for Gospel Faith Mission International — enrollment, weekly registers,
visitors, workforce attendance, and the Thursday online preparatory class.

## Requirements

Node 20.9 or later.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

The UI runs against in-memory mock data (`NEXT_PUBLIC_DATA_SOURCE=mock`), so no backend
credentials are needed for frontend work.

## Scripts

| Command             | Purpose                                                      |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | Development server                                           |
| `npm run build`     | Production build                                             |
| `npm run typecheck` | TypeScript, no emit                                          |
| `npm run lint`      | ESLint                                                       |
| `npm run format`    | Prettier write                                               |
| `npm run test`      | Vitest                                                       |
| `npm run verify`    | Typecheck + lint + format check + test — the pre-commit gate |

## Architecture

```
src/
  app/                 App Router routes
  components/
    ui/                Design-system primitives
    layout/            Shells, navigation
  lib/
    data/
      types.ts         Generated from the database schema
      repository.ts    Interface every screen calls
      mock/            In-memory fixtures
      supabase/        Real queries, same interface
    domain/            Business rules — scoring, allowances, validation
    utils/
```

Screens never call a data source directly. They depend on the repository interface, so the
mock-to-Supabase swap is a provider change rather than a rewrite. Business rules live in
`lib/domain` and are unit-tested without a DOM.

## Conventions

- Strict TypeScript. `any` is a lint error.
- Self-documenting code. Comments only where a future decision genuinely lands, as `// TODO:`.
- `npm run verify` must pass before anything is committed.

## Documentation

- [`docs/DECISIONS.md`](docs/DECISIONS.md) — confirmed requirements and engineering decisions
- [`SBS_Product_Description.md`](SBS_Product_Description.md) — original PRD, superseded where the
  decision record disagrees
