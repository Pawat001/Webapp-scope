# Proposed API contract

No backend exists yet. This is a proposal for the backend team, derived from
`src/services/assessment-service.ts` (the interface the frontend already uses). JSON shapes follow
`src/domain/types.ts`. All routes require the existing authentication; roles: `admin`, `personnel`.

Errors: `{ "code": "NOT_FOUND|FORBIDDEN|VERSION_LOCKED|CONFLICT|VALIDATION", "message": "..." }`
with status 404 / 403 / 423 / 409 / 422.

## People and rounds

| Method | Path                 | Role  | Purpose                                                 |
| ------ | -------------------- | ----- | ------------------------------------------------------- |
| GET    | /users               | admin | List people (`User[]`)                                  |
| GET    | /me                  | any   | Current user                                            |
| GET    | /periods             | any   | `EvaluationPeriod[]`                                    |
| POST   | /periods             | admin | Create `{ name, startDate, endDate, versionId }`        |
| PUT    | /periods/{id}        | admin | Update; version cannot change once submissions exist    |
| POST   | /periods/{id}/status | admin | `{ status }`; one open round at a time; closed is final |
| DELETE | /periods/{id}        | admin | Only without submissions                                |

## Criteria versions and criteria (admin)

| Method | Path                  | Purpose                                                                                         |
| ------ | --------------------- | ----------------------------------------------------------------------------------------------- |
| GET    | /versions             | `VersionSummary[]` (adds nodeCount, submissionCount, periods, locked)                           |
| POST   | /versions             | `{ name, note, basedOnVersionId }` - deep copy of active criteria with new ids                  |
| PATCH  | /versions/{id}        | `{ name, note }`                                                                                |
| DELETE | /versions/{id}        | Only when no round uses it                                                                      |
| GET    | /versions/{id}/nodes  | `AssessmentNode[]` (flat, `parentId` + `order`)                                                 |
| GET    | /versions/{id}/usage  | `{ [nodeId]: entryCount }`                                                                      |
| POST   | /versions/{id}/nodes  | `{ parentId, title }` -> `{ nodes, createdId }`                                                 |
| PATCH  | /nodes/{id}           | Partial node (title, description, fields, scoring, evidence, notes...)                          |
| POST   | /nodes/{id}/move      | `{ parentId, index }` -> `AssessmentNode[]`; reject moves into own subtree                      |
| POST   | /nodes/{id}/duplicate | -> `{ nodes, createdId }` (whole subtree)                                                       |
| DELETE | /nodes/{id}           | -> `{ nodes, outcome: "deleted" or "archived" }`; archive when any entry references the subtree |
| POST   | /nodes/{id}/status    | `{ status: "active" or "archived" }`                                                            |

All criteria writes return 423 when the version is used by a closed round.

Example node:

```json
{
  "id": "node_8f2c",
  "versionId": "ver_2570",
  "parentId": "node_11aa",
  "order": 0,
  "title": "ผลงานตีพิมพ์เผยแพร่",
  "description": "",
  "status": "active",
  "acceptsEntries": true,
  "allowMultipleEntries": true,
  "fields": [
    {
      "id": "fld_1",
      "type": "text",
      "label": "ชื่อบทความ",
      "required": true,
      "visible": true,
      "options": [],
      "min": null,
      "max": null,
      "maxLength": null,
      "description": "",
      "placeholder": "",
      "helpText": "",
      "defaultValue": ""
    }
  ],
  "scoring": {
    "mode": "options",
    "min": 0,
    "max": 10,
    "mainScore": 0,
    "coScore": 0,
    "options": [{ "id": "so_1", "label": "ระดับนานาชาติ", "score": 20, "description": "" }],
    "ranges": [],
    "sourceFieldId": null,
    "multiplierFieldId": null,
    "cap": null,
    "conditions": ""
  },
  "evidence": [
    {
      "id": "evd_1",
      "label": "หน้าแรกของบทความ",
      "required": true,
      "multiple": true,
      "accept": ["pdf"],
      "maxSizeMb": 10,
      "description": ""
    }
  ],
  "evidenceInstructions": "",
  "notes": {
    "instructions": "",
    "notes": "",
    "conditions": "",
    "validity": "",
    "remarks": "",
    "explanation": ""
  }
}
```

## Submissions and entries

| Method | Path                              | Role         | Purpose                                                                               |
| ------ | --------------------------------- | ------------ | ------------------------------------------------------------------------------------- |
| GET    | /periods/{id}/submissions         | admin        | `SubmissionSummary[]`; should support `?status=&q=&page=&pageSize=`                   |
| GET    | /me/submissions                   | personnel    | Own submissions                                                                       |
| PUT    | /periods/{id}/my-submission       | personnel    | Get or create the draft; stores the round's `versionId`                               |
| GET    | /submissions/{id}                 | owner, admin | `SubmissionBundle` (submission, user, period, version, nodes, entries, history)       |
| POST   | /submissions/{id}/submit          | owner        | draft -> submitted, revision_required -> resubmitted; 422 when entries are incomplete |
| POST   | /submissions/{id}/entries         | owner        | `{ nodeId }` -> `WorkEntry`                                                           |
| PATCH  | /entries/{id}                     | owner        | `{ values?, scoreInput?, note? }`; server recomputes `proposedScore`                  |
| DELETE | /entries/{id}                     | owner        |                                                                                       |
| POST   | /entries/{id}/attachments         | owner        | multipart: `slotId`, `file`; enforce type and size from the criterion                 |
| PATCH  | /entries/{id}/attachments/{attId} | owner        | `{ description }`                                                                     |
| DELETE | /entries/{id}/attachments/{attId} | owner        |                                                                                       |
| GET    | /attachments/{id}/content         | owner, admin | File stream or short-lived URL for preview                                            |

Owner writes are allowed only in `draft` or `revision_required`.

## Review (admin)

| Method | Path                             | Purpose                                                                                  |
| ------ | -------------------------------- | ---------------------------------------------------------------------------------------- |
| POST   | /submissions/{id}/review-actions | `{ action: "start", "request_revision", "approve" or "reject", comment }`                |
| PUT    | /entries/{id}/review             | `{ decision, approvedScore, comment }`; never alters submitted values or `proposedScore` |
| POST   | /submissions/{id}/comments       | `{ comment }` -> `ReviewEvent`                                                           |
| GET    | /audit?limit=                    | Recent `AuditEvent[]`                                                                    |

Transitions: submitted/resubmitted -> under_review -> revision_required, approved or rejected.
Approve requires every entry to be approved or rejected. Each change appends a `ReviewEvent`
(`status`, `entry_decision`, `score_adjusted` with previous and new score, `comment`).

## Scoring (must match `src/domain/scoring.ts`)

Entry score = base by mode (option score, main/co score, manual clamped to min-max, or matching range)
x optional multiplier field. Criterion total = own entries + children, limited by `cap`.
Approved total counts only approved entries at `approvedScore ?? proposedScore`.

## Open questions for the backend team

- Pagination and server-side search for large staff lists.
- Assigning Admin reviewers to departments or people (the prototype lets every Admin see all).
- File storage, virus scanning and retention.
