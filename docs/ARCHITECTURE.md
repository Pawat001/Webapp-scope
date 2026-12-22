# Frontend architecture

Stack: React 19 + TypeScript (strict), TanStack Router/Query, Tailwind CSS v4, shadcn/Radix components.
Why: typed domain model, accessible primitives, file-based routes, and query caching without a global store.

```text
src/
  domain/        Pure rules and types. No React, no I/O.
    types.ts       Entities (User, EvaluationPeriod, AssessmentVersion, AssessmentNode, AssessmentField,
                   ScoringConfig, WorkEntry, Attachment, Submission, ReviewEvent, AuditEvent)
    tree.ts        Hierarchy: numbering, insert, move, duplicate, remove, archive
    scoring.ts     Entry score, roll-up totals with caps, proposed vs approved
    validation.ts  Field, entry and file rules
    workflow.ts    Submission statuses and allowed transitions
  services/
    assessment-service.ts  The contract the UI depends on (interface + ServiceError)
    index.ts               The ONLY place that picks an implementation
    mock/                  Prototype implementation (localStorage + IndexedDB) and sample data
    http/http-client.ts    Shared client for the future real API (auth header, errors, abort, upload progress)
    session-store.ts       Prototype "who is signed in" - replace with the real auth module
  app/           Shell, navigation, session context, query hooks
  components/
    ui/          shadcn primitives
    common/      Shared building blocks (page header, empty/loading/error, status badges,
                 confirm dialog, form field, attachment preview)
  features/
    criteria/    Admin builder (tree, table, node editor, field builder, scoring, evidence)
    periods/     Rounds and criteria versions
    workload/    Staff form generated from criteria (dynamic field, score input, uploader)
    review/      Admin review list, detail, decision panel, history
    dashboard/
  routes/        Thin route files: URL state + role gate, then render a feature page
  test/          Vitest: domain rules and service behaviour
```

## Rules

- Screens never import `services/mock/*`; they call `getService()`.
- No criterion, field, score or evidence item is written in a component. All of it is data
  (`AssessmentNode`) rendered by `DynamicField`, `ScoreInput` and `FileUploader`.
- Identifiers are stable ids; order is an `order` number per parent; numbering ("1.2.3") is derived.
- A submission stores the `versionId` it was created with. Editing criteria is refused for versions
  used by a closed round; a new version is a deep copy with new ids.
- Review never changes `WorkEntry.values`, `scoreInput` or `proposedScore`; the Admin's result lives
  in `WorkEntry.review`, and every change appends a `ReviewEvent`.

## Connecting the real backend

1. Implement `AssessmentService` in `services/http/` using `createHttpClient`, mapping API payloads
   to the domain types (adapter).
2. Return it from `getService()` in `services/index.ts` and set `IS_PROTOTYPE_DATA` to false.
3. Replace `session-store.ts` / `app/session.tsx` with the existing sign-in module (current user + token),
   and remove the "try another role" menu.
4. Permission checks in the UI (`RoleGate`) are convenience only; the API must enforce them.

## Prototype limits

Data and uploaded files live only in the current browser. There is no sign-in; the user menu
switches between sample people. Nothing here is a backend.
