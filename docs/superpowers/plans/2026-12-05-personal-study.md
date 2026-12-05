# Personal Study Implementation Plan

> **For agentic workers:** Use independent implementation tasks with disjoint file ownership, followed by integration review and automated verification.

**Goal:** Collect personal care ecologies through scoped invitations, review and approve maps privately, and run the existing study against approved versions while preserving fixed-case studies.

**Architecture:** A single authenticated research API provides invitation, intake, review, and launch operations. Shared contracts live in `server/src/research/model.ts`; the frontend consumes those contracts without importing server-only code. The existing map and study components receive a frozen personal assignment at initialization.

**Tech Stack:** React, TypeScript, Vite, Express/Vercel functions, Firebase Admin/Firestore, existing OpenAI adapter.

**Spec:** `docs/personal-care-ecology-study-proposal.md`

## Constraints

- Past events ask for the participant's decision, not a hypothetical replacement.
- No AI before researcher review and participant permission; never overwrite original answers with suggestions.
- No default production passcode or browser-embedded credentials. Missing server configuration fails closed.
- Invitations are scoped, expiring, revocable bearer credentials. Researcher endpoints enforce authorization independently of routing.
- Preserve the existing fixed-case flow and its data protections.

## Tasks

- [x] Implement bounded intake validation, event-specific map conversion, and provenance tests in `server/src/research` and `tests/personal-study.test.ts`.
- [x] Implement authenticated API, Firebase store, signed sessions, invitations, review/AI/approval/launch, and security tests. API contract: POST `/api/research` with `{action, ...payload}`; responses are JSON or `{error}` with appropriate status.
- [x] Build `client/src/components/Research/PersonalIntake.tsx` with welcome, factor tags, connection builders, both events, impact selection, review, autosave, and submit.
- [x] Build researcher sign-in/list/detail in `ResearchDashboard.tsx`, shared API client, and route gateway. Review must precede preparation; approval freezes a version and session launch binds it.
- [x] Adapt study/map bootstrapping to approved assignments, preserving independent event baselines, existing questionnaires, decisions, interaction recording, and fixed-case behavior.
- [x] Add deployment documentation for Firebase Admin credentials, researcher passcode hash/session secret, and stable online invitation origin. No private keys in source.
- [x] Run unit/security tests, type checks, builds, and browser layout/flow verification using synthetic local data only.

## Verification Cases

```text
unauthenticated list/get/prepare/launch -> 401
foreign Origin POST -> 403
intake cookie for A cannot read or write B -> 403
revoked or expired invitation cannot resume -> 403
stale draft revision -> 409, no overwrite
submitted draft cannot silently overwrite reviewed map
prepare before review or without AI permission -> 409/403
accepted suggestions never mutate original intake
positive/unknown impact does not become broken connection
event-specific starting points differ without contaminating each other
personal study links load only their frozen version
legacy study tests remain green
```

Live deployment remains dependent on the researcher's Vercel server credential configuration; provide explicit setup steps and do not claim production connectivity without a live check.

## Verification Results

- Client and server production builds pass; existing Vite chunk-size/Browserslist warnings remain.
- Unit/security/regression suite: 144 passed; the optional browser suite is run separately.
- Intake browser suite: four scenarios passed, covering mobile/Chinese layout, caregiver intake, validation, stale revisions, retry, and submission acknowledgement.
- Synthetic end-to-end browser flow passed: researcher sign-in, invitation, participant submission, review, approval, study launch, background questionnaire, personal decision, server-backed resume, and a personal map without the fictional case.
- The running local API returns `configured:false` without Admin credentials. No production upload, live AI preparation, or deployment was performed.
