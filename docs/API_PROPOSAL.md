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
| POST   | /periods/{id}/status | admin | `{ status }`; Admin can open, close, and reopen at any time; reopening preserves records |
| DELETE | /periods/{id}        | admin | Only without submissions                                |

## Criteria versions and criteria (admin)

| Method | Path                  | Purpose                                                                                         |
| ------ | --------------------- | ----------------------------------------------------------------------------------------------- |
| GET    | /versions             | `VersionSummary[]` (Admin-only; adds nodeCount, submissionCount, periods, locked)      |
| POST   | /versions             | `{ name, note, basedOnVersionId }` - deep copy of active criteria with new ids                  |
| PATCH  | /versions/{id}        | `{ name, note }`                                                                                |
| DELETE | /versions/{id}        | Only when no round uses it                                                                      |
| GET    | /versions/{id}/nodes  | `AssessmentNode[]` (Admin-only; flat, `parentId` + `order`)                                     |
| GET    | /versions/{id}/usage  | `{ [nodeId]: entryCount }` (Admin-only)                                                         |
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

## Knowledge Center

| Method | Path                  | Role              | Purpose                                                     |
| ------ | --------------------- | ----------------- | ----------------------------------------------------------- |
| GET    | /knowledge/{id}/cover | admin, personnel  | Cover image for an article the caller may read              |
| PUT    | /knowledge/{id}/cover | admin             | Multipart image; JPG, PNG, or WebP, maximum 5 MB            |
| DELETE | /knowledge/{id}/cover | admin             | Remove the cover image without changing article attachments |

## Submissions and entries

| Method | Path                              | Role         | Purpose                                                                               |
| ------ | --------------------------------- | ------------ | ------------------------------------------------------------------------------------- |
| GET    | /periods/{id}/submissions         | admin        | `SubmissionSummary[]`; should support `?status=&q=&page=&pageSize=`                   |
| GET    | /me/submissions                   | personnel    | Own submissions                                                                       |
| PUT    | /periods/{id}/my-submission       | personnel    | Get or create the draft; stores the round's `versionId`                               |
| GET    | /submissions/{id}/workload        | personnel    | Own workload view; factual values, participation facts, evidence files, and each file's latest status; include failure reasons only, never scores or internal reviewer data |
| GET    | /submissions/{id}/assessment      | admin        | Admin assessment view; workload, criteria, assessments and review history             |
| POST   | /submissions/{id}/submit          | owner        | draft -> submitted, revision_required -> resubmitted; 422 when entries are incomplete |
| POST   | /submissions/{id}/entries         | owner        | `{ nodeId }` -> `WorkloadEntry`                                                       |
| PATCH  | /entries/{id}                     | owner        | `{ values?, participationFacts?, note? }`; factual workload data only                 |
| DELETE | /entries/{id}                     | owner        |                                                                                       |
| POST   | /entries/{id}/attachments         | owner        | multipart: `slotId`, `file`; enforce type and size from the criterion                 |
| PATCH  | /entries/{id}/attachments/{attId} | owner        | `{ description }`                                                                     |
| DELETE | /entries/{id}/attachments/{attId} | owner        |                                                                                       |
| GET    | /attachments/{id}/content         | owner, admin | File stream or short-lived URL for preview                                            |

Owner writes require the period to be `open` and are allowed in `draft` (or `revision_required` only for entries returned with `revision` decision).

The persisted entry and assessment data are separate:

- `WorkloadEntry` contains `values`, `participationFacts`, notes, attachment references and
  timestamps. It contains no scores or review decisions.
- `AssessmentRecord` contains an Admin-assigned score, decision, reviewer, timestamp, reason,
  rubric version, submission reference and assessment cycle. A later assessment supersedes an
  earlier one rather than overwriting it. The submission reference keeps the history queryable if
  its workload entry is later removed during a revision.
- `EvidenceAssessment` records Admin verification for an individual attachment and cycle.
- A removed workload entry is retained as an archived workload record. Removed/replaced files
  retain their attachment metadata and IndexedDB bytes; historical attachment reads are Admin-only.
- Personnel workload reads and writes are authorized in the service layer by role and submission
  ownership. The transitional combined bundle is Admin-only.
- V1 `scoreInput`, `proposedScore` and entry review fields are retained in
  `legacyAssessmentSnapshots` and `legacyEntryStates` during the compatibility period. Snapshots
  retain submission and criterion references so they remain queryable if an entry is later removed.
  They are historical/compatibility data, not active Personnel-editable fields.

## Review (admin)

| Method | Path                             | Purpose                                                                                  |
| ------ | -------------------------------- | ---------------------------------------------------------------------------------------- |
| POST   | /submissions/{id}/review-actions                               | `{ action: "start", "request_revision", "approve" or "reject", comment }`                |
| PUT    | /entries/{id}/assessment                                       | `{ decision, score, reason }`; appends an `AssessmentRecord` without changing workload data |
| POST   | /submissions/{id}/entries/{entryId}/evidence/{attId}/assessment | `{ status, reason }`; Admin-only, appends an `EvidenceAssessment` cycle                  |
| POST   | /submissions/{id}/comments                                     | `{ comment }` -> `ReviewEvent`                                                           |
| GET    | /audit?limit=                                                  | Recent `AuditEvent[]` (Admin-only)                                                       |

Transitions: submitted/resubmitted -> under_review -> revision_required, approved or rejected.
Approve requires every entry to be approved or rejected. Each change appends a `ReviewEvent`
(`status`, `entry_decision`, `score_adjusted` with previous and new score, `comment`).

## Legacy scoring compatibility

`scoreInput` and `proposedScore` remain readable only for records migrated from V1. New
Personnel writes must not include them. Approved results are read from Admin `AssessmentRecord`
history; migration must not recalculate or silently promote a legacy proposed score.

## Open questions for the backend team

- Pagination and server-side search for large staff lists.
- Assigning Admin reviewers to departments or people (the prototype lets every Admin see all).
- File storage, virus scanning and retention.
