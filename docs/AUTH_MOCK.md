# Development Mock Authentication

This mock authentication is frontend-only and is not production security.

## Test accounts

| Role      | Username     | Email                           | Password       |
| --------- | ------------ | ------------------------------- | -------------- |
| Admin     | `admin`      | `kanya.s@university.example`    | `admin123`     |
| Personnel | `personnel1` | `piya.t@university.example`     | `personnel123` |
| Personnel | `personnel2` | `waraporn.s@university.example` | `personnel123` |

The password values are development credentials only. They are isolated in
`src/services/mock/auth.ts`, are never stored in session objects or persisted
user profiles, and must not be reused for a real university account.

## Session behavior

The mock stores only `userId`, `role`, and `expiresAt` in
`localStorage` under `awa.auth.session.v1`. Passwords and credentials are not
stored. Existing `awa.prototype.session.userId` data is migrated into an
expiring mock session when it is read.

Existing assessment records, submissions, attachments, scores, review history,
and audit events remain in their existing keys. IndexedDB attachments are not
deleted.
