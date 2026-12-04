# Firebase Study Submission Implementation Plan

**Goal:** Submit completed studies under researcher-provided participant codes, including interaction and AI conversation records.

**Architecture:** Keep a per-session IndexedDB research journal in this browser. Record study clicks across the shell and embedded workspace, stable map identifiers, map edits, and AI exchanges. On explicit completion submission, freeze one export, upload deterministic chunks to private Firestore documents, and mark the manifest complete only after all chunks succeed. Anonymous authentication identifies the uploading browser, not the participant code. Preserve recovery downloads and safe retries.

**Tech Stack:** React, TypeScript, IndexedDB, Firebase Auth and Firestore modular SDK, Node tests, Firebase Emulator.

**Spec:** User request in this chat, November 23, 2026.

## Constraints
- No Google Analytics for research content; no capture outside an active study.
- No generic input values, keystrokes, screenshots, or unrelated browsing in click records.
- Inform participants before recording; only upload after entering a code and pressing Submit.
- Never allow participants to list studies, read another session, or modify a finalized submission.
- Preserve existing study order, role, questionnaire, AI, and map behavior.

## Tasks
- [x] Journal and capture: add `client/src/lib/studyResearch/{journal,capture,useStudyRecording}.ts`; record timestamped semantic clicks and coordinates plus durable AI records. Test serialization, isolation, pause, recovery, and chat-reset retention.
- [x] Submission: add `submissionModel.ts`, `firebase.ts`, and `StudySubmission.tsx`; validate codes and completed sessions, freeze an export, chunk UTF-8 safely, retry idempotently, show pending/error/confirmed states. Test preparation and failure cases.
- [x] Integrate shell/workspace/AI entry points, add stable map identifiers, include journal in local downloads, update privacy copy and translations.
- [x] Add create/private-owner Firestore rules, indexes, emulator tests, and researcher setup/data-schema documentation. Verify cross-owner denial and finalized immutability.
- [x] Run focused regression tests, type checks, build, and browser walkthrough. Keep real Firebase verification separate from synthetic emulator verification; document required project setup if unavailable.

## Verification Outcome
- 84 focused study/onboarding/decision tests and 3 Firestore emulator privacy tests pass; client/server production builds pass.
- Full synthetic browser study successfully uploaded to local emulators. Its 67 journal records included shell/iframe clicks, original conversation after chat reset, AI error exchanges, and selected decisions. SHA-256 matched the reassembled payload. Receipt survived refresh, recovery JSON matched, and mobile layout was checked.
- The local AI backend on port 8787 was unavailable during browser testing. Successful streamed AI capture was verified with a synthetic SSE unit test; browser testing also verified preservation of error responses.
- Live Anonymous sign-in and Firestore reachability verified. Temporary auth identity removed. Live unsigned read checks still return 404 rather than permission denied; private rules publication is required before production uploads. No participant data uploaded to live Firebase.
