# Personal Study Backend Setup

## Deployment Status

No Firebase Admin credentials are configured or verified by this implementation task. No live Firebase records were read or uploaded, and nothing was deployed. Complete this setup before recruitment. The API fails closed without configuration; there is no default password or production memory-store fallback.

## Quick Setup In Firebase And Vercel

1. Open Firebase Console, select **ecocare-7dfc1**, then **Project settings > Service accounts > Firebase Admin SDK**. Use **Generate new private key** to download the JSON credential. Keep it outside this repository and do not paste it into a chat. A dedicated, least-privilege service identity is preferable for real recruitment; see the IAM notes below.
2. In your Vercel project, open **Settings > Environment Variables**. Add `FIREBASE_SERVICE_ACCOUNT_JSON` as a server-only secret whose value is the complete JSON file. Configure Production only unless you have a separate research test project for previews. Never add a `VITE_` prefix.
3. Generate `ECOCARE_RESEARCHER_PASSWORD_HASH` and `ECOCARE_RESEARCH_SESSION_SECRET` with the hidden-prompt command below. Enter the agreed researcher passcode at the prompt. Add the generated values to Vercel as server-only secrets, without the surrounding shell quotes. The actual passcode is never stored in frontend code.
4. Set `ECOCARE_PUBLIC_ORIGIN` to the site's stable address, for example `https://your-project.vercel.app`, with no trailing slash. This must be the address you open and share, not a temporary preview URL. Choose **Node.js 24.x** in Vercel's build settings and deploy the updated code after saving the variables.
5. Open `https://your-project.vercel.app/?study=1`, sign in, and create a clearly marked test entry before recruitment. Its invitation will use that online address. Complete a synthetic questionnaire, review it, approve the map, and open its study link. Do not test with real participant information until consent, access, retention, and AI arrangements have been approved.

For local testing, put the same server variables in the ignored root `.env`, use `ECOCARE_PUBLIC_ORIGIN=http://localhost:5173`, and restart the API server. The researcher passcode hash and session secret have been prepared locally; the missing piece is Firebase Admin access. Keep the production origin in Vercel, not localhost.

See the official [Firebase Admin credential instructions](https://firebase.google.com/docs/admin/setup#initialize_the_sdk_in_non-google_environments) and [Vercel environment-variable instructions](https://vercel.com/docs/environment-variables). Environment changes require a new deployment.

Use a supported Node runtime that satisfies the locked Firebase Admin dependencies (Node **24.12 or newer**, preferably supported Node 24 LTS). The older Node 18 installed on some development machines is not supported by this dependency graph. Install optional dependencies: Firebase Admin's Firestore dependency is optional in its package but required by this feature.

```sh
npm install --include=optional
npm --prefix server install --include=optional
npm --prefix server run build
```

## Generate Credentials

The helper asks for **your chosen passphrase**, twice, with terminal echo disabled. It accepts 10-256 characters; a longer password-manager-generated passphrase is recommended. It does not accept the passphrase as a command argument or piped input, and never prints it. There is no built-in passcode. It generates a random salt, a scrypt hash, and an independent 256-bit session secret. Run it yourself in a trusted terminal, redirecting its output to a private temporary file:

```sh
umask 077
credentials=$(mktemp "${TMPDIR:-/tmp}/ecocare-credentials.XXXXXX")
node server/dist/research/generate-credentials.js > "$credentials"
printf 'Private credential file: %s\n' "$credentials"
```

Use a local editor to transfer those two values into private deployment environment settings. Do not paste them into chats, tickets, source, browser code, or logs. Delete the temporary file after securely transferring them. A successful run produces only these server variables, not a plaintext passphrase:

- `ECOCARE_RESEARCHER_PASSWORD_HASH`: `scrypt$32768$8$1$<32-hex-salt>$<128-hex-derived-key>`. Quote the entire value when setting it in a shell so `$` is not expanded. The helper's file already quotes it.
- `ECOCARE_RESEARCH_SESSION_SECRET`: base64url encoding of 32 random bytes. Secret rotation invalidates all signed sessions. Password-hash rotation invalidates researcher sessions, but not participant sessions.

Use a password manager to share the passphrase through the approved research-team channel. A shared password identifies a session, not an individual researcher; use individual identity management before broader recruitment if attribution is required.

## Firebase And Origin

Set these variables on the **server**, never as `VITE_*` variables:

| Variable | Configuration |
| --- | --- |
| `ECOCARE_PUBLIC_ORIGIN` | The stable production HTTPS origin, exactly `https://<approved-host>` without a trailing slash, path, query, or fragment. Never derive it from request headers or a preview deployment. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Complete service-account JSON stored in the deployment secret manager, not a repository file. |
| Standard ADC | Instead of the JSON variable, use the platform's Application Default Credentials or `GOOGLE_APPLICATION_CREDENTIALS` pointing to a protected file outside the repository. |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | Existing adapter configuration; optional for report-only studies. Confirm the provider, region, retention, and participant disclosures before enabling AI. |

Prefer short-lived platform credentials where available. Use a dedicated service identity and the least Firestore IAM privilege needed; do not grant project Owner/Editor. Admin bypasses client Security Rules, so constrain IAM and use a separate research project/database boundary when collection-level isolation is required. Do not leave `FIRESTORE_EMULATOR_HOST` configured in production.

The implementation uses `cert(...)` for private JSON or `applicationDefault()`, verifies credentials when initializing its store, and checks database access for the gateway's `session` action. It returns `{authenticated:false, configured:false}` when configuration/credential access is unavailable, without exposing provider errors. These checks occur only when the deployed/local API is called; they were not run against live credentials during implementation.

The server writes these private top-level collections only:

```text
ecocareResearch_entries       current report, review, proposal and approval
ecocareResearch_subjects      case-insensitive subject-code uniqueness
ecocareResearch_grants        token hashes, scope, expiry, exchange state
ecocareResearch_sessions      hashed session IDs and revocation state
ecocareResearch_throttles     persistent shared-account login window
ecocareResearch_revisions     immutable submitted report revisions
ecocareResearch_approvals     immutable approved maps and provenance
ecocareResearch_assignments   frozen session maps/order plus progress
ecocareResearch_audit         attributed review, correction and progress records
```

Existing `firestore.rules` was **not changed**. Its rules grant access only to the existing `studySubmissions` paths; all new research collections remain denied to browser clients. Verify the deployed rules match the repository through your approved deployment procedure. Do not add public reads by subject code, public list access, or a broad authenticated-user wildcard. The browser needs no Admin credentials.

Official references: [Firebase Admin setup](https://firebase.google.com/docs/admin/setup), [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions), and [Firestore rule conditions](https://firebase.google.com/docs/firestore/security/rules-conditions).

## HTTP And Invitation Security

Use same-origin `POST /api/research` with `Content-Type: application/json` and `{action,...payload}`. All configured requests, including login and logout, require an `Origin` exactly matching `ECOCARE_PUBLIC_ORIGIN`. Cross-site fetches, missing Origin, unsupported methods, compressed bodies, malformed JSON, unknown keys and oversized input are rejected. Do not enable cross-origin credentials on this route. Local development permits a loopback HTTP origin only outside `NODE_ENV=production`; use the frontend origin with its existing `/api` proxy.

Researcher cookies expire after 8 hours. Production cookies are signed, `__Host-` prefixed, `HttpOnly`, `Secure`, `SameSite=Strict`, and have no Domain attribute. Logout revokes every research cookie presented by that browser, rather than merely deleting it. All API responses are `no-store` and `no-referrer`.

Sign-in attempts are reserved transactionally before scrypt: at most 20 attempts per shared account per 15 minutes, across all instances and clients. Successful attempts count too. Forwarded IP headers cannot bypass this limit. This deliberately favors protection of the shared password over availability; malicious callers can temporarily exhaust the window. Add hosting-level abuse controls before recruitment, without recording request bodies or credentials.

Invitation URLs are `/?intake=1#token=<random>`; study URLs are `/?personalStudy=1#token=<random>`. Only SHA-256 hashes of 256-bit random tokens are stored. Fragments are not sent in HTTP requests, but client scripts can see them: remove the fragment immediately, deduplicate simultaneous exchanges, disable third-party analytics/session replay on these screens, and never log request bodies, response invitation URLs, cookies, or fragments. Configure hosting/APM redaction as well.

Tokens are **single-use exchanges** into scoped cookies. Intake access lasts up to 7 days; study access lasts up to 24 hours. Same-browser cookie resume needs no token and is supported after reopening an intake. A consumed link on another device, cleared cookies, or a lost first exchange response requires a new invitation from the researcher. Reissuing an intake link invalidates previous intake tokens/cookies but does not change frozen studies. `revoke{id}` invalidates all existing participant intake and study tokens/cookies for that entry; researcher access/history remains available. A replacement study link uses a new `launch` assignment, not an old frozen session.

## Workflow And API Contract

All responses are JSON, with `{error}` on failure. Principal errors are 400 validation, 401 researcher authentication, 403 scope/consent/origin/expiry, 409 stale revision/workflow conflict, 413 size, 429 throttling, and 503 missing configuration/unavailable service. `session` is a non-throwing authentication/configuration probe for an otherwise valid same-origin request.

- Researcher actions: `session`, `login{passcode}`, `logout`, `list`, `create{subjectCode,role,language}`, `get{id}`, `invite{id}`, `revoke{id}`, `review{id,notes}`, `reopen{id,notes}`, `prepare{id}`, `approve{id,acceptedSuggestionIds}`, `launch{id,firstCondition,eventOrder,orderSource}`.
- Participant intake: `openIntake{token?}`, `saveIntake{id,revision,intake}`, `submitIntake{id,revision,intake}`. Participant responses omit researcher notes, suggestions and approvals. Saving needs storage permission. Submission is locked until explicit researcher reopening.
- Participant study: `openStudy{token?}`, `loadStudy{id}`, `saveStudy{id,progress}`. Study access cannot read raw intake/researcher records or another assignment. `loadStudy` returns the saved assignment with its exact frozen maps and current progress, without AI.
- `get` returns `{entry,studies}` with up to 50 full `PersonalStudyAssignment` records, newest first. The cohort list supports up to 500 entries; session creation is capped at 50 per entry. Existing status enum values remain unchanged; determine in-study/completed state from study progress.
- Intake saves and submissions atomically compare `revision`, then increment it. `reopen` invalidates only current review/suggestions/approval, retains submitted revisions/approval snapshots/assignments, and records the researcher's correction notes in the audit trail. It does not automatically issue a link or revoke an otherwise valid participant session.
- `review` applies to exactly the current submitted revision. Re-review invalidates current preparation/approval. `prepare` requires this review and AI permission, and validates model output and source references. No page load, intake save, submission, approval, launch, or study load invokes AI automatically. Concurrent intake/review changes prevent an in-flight proposal from being published.
- `approve` freezes a new immutable version. `acceptedSuggestionIds` explicitly accepts proposals; all other IDs are recorded as rejected. Unknown/duplicate IDs, overwriting reported facts, and references to rejected proposals fail validation. Report-only approval is allowed without preparing AI. Both events must be clarified, with a recorded decision for settled/ongoing events.
- `launch` requires a current approved revision. `eventOrder` is exactly `[0,1]` or `[1,0]`, independent of `firstCondition` (`text-description` or `EcoCare`); `orderSource` is `researcher` or `random`. Maps and original reported events are reordered together. `aiAllowed` freezes `intake.consentToAI`, including `false`. Clients must fail closed when that flag is absent or false. This research API controls preparation; the existing general-purpose LLM endpoints are outside its authorization boundary. Consent enforcement there also depends on the personal-study client gate.

## Maps And Progress

Each map has the neutral derived center `patient`, labeled `You` or `Person you support`. Placement is explicitly category-derived display metadata, not a reported ecological classification. Connection `kind: communication` is a rendering compatibility value, not an assertion that a practical support relationship exchanges information.

Each event gets an independent baseline excluding `absentBeforeIds`. Scenario `addsEntities?: PersonalMap['entities']` and `addsFlows?: PersonalMap['flows']` represent newly available resources and their confirmed connections. The active renderer and text view must include those additions; they are also described in the common scenario text. Every impact direction appears in entity descriptions. Only `harder` creates disruption flags; only explicitly `stopped` connections create broken-flow flags. Positive, mixed and uncertain effects never imply harm. Maps retain source references, reported/accepted-AI/derived provenance, expected/reported/uncertain effect basis, and the original decision for past events. New suggestions never overwrite the participant report.

`saveStudy` accepts a full `StudySession`, not arbitrary log JSON. Its `id`, role, language, event IDs, condition/order, and `personalAssignment{id,entryId,mapVersion,intakeRevision}` must match the stored assignment. Decisions are at most 6,000 characters each; selected idea rationale may be 12,000; background-answer detail is 120. Answers use items 1-16 and values 1-5 or historical `skip`. Transitions, dates, phases, page bounds, questionnaire prerequisites, immutable start time, and completed-progress immutability are checked. Progress is capped at 64,000 UTF-8 bytes and 200 transitions; the whole request is capped at 192,000 bytes. Maps/assignments cannot be replaced via progress.

Intake bounds: 48 factors, 80 connections, exactly two events, 120-character factor labels, 600-character factor/connection descriptions and effect notes, 160-character event titles, 120-character timing/relationship, and 1,000-character event descriptions/decisions/before-notes. Review/correction notes are 4,000 characters. AI proposals are capped at 20. Unknown fields, duplicate IDs, reserved `patient` factor IDs, dangling references and inconsistent new/unavailable baselines are rejected.

## Completed Uploads And Retention

Completed interaction uploads continue to use the existing protected `studySubmissions/{assignment.id}` and `chunks/{index}` mechanism. Subject code is prefilled by the personal-study client, and `personalAssignment` metadata is included in the upload. Research progress/history is readable through authenticated `get`, but **`exportStudy` is not implemented**: this API does not retrieve legacy completed-upload payload chunks. An authorized data manager currently needs Firebase Console or an approved Admin export process to read those chunks, verify completion and payload hash, concatenate them in index order, and bind their metadata to the private assignment. Do not weaken browser rules to support researcher exports. Do not confuse `progress.phase=complete` with confirmation that the separate interaction upload finished.

Before collecting real data, approve retention, deletion, withdrawal, correction, AI provider terms, and data-manager access. Revoke participant access on withdrawal; consider previously frozen AI permissions and notify the research team. Revocation is not deletion. An authorized retention/deletion process must cover all nine private collections, submitted revisions, frozen approvals/assignments, audit/progress history, existing completed-upload chunks, backups and provider data. Expiry is enforced at read time; this implementation does not silently delete records or configure Firestore TTL.

## Local Verification

Tests inject a test-local transactional memory store and synthetic model output. Production never selects that store. No credentials are required for these commands:

```sh
node --import ./server/node_modules/tsx/dist/loader.mjs --test tests/research-api.test.ts tests/personal-study.test.ts
npm --prefix server run build
node --import ./server/node_modules/tsx/dist/loader.mjs --test tests/*.test.ts
```

The tests cover authentication/configuration status, origin protection, cookie integrity, expiry/revocation, persistent throttling, token scope and concurrent exchange, participant isolation, stale revision races, review/consent gates, in-flight correction, accepted/rejected provenance, event baselines/additions, frozen history, and bounded progress. A live synthetic check requires separate explicit approval after credentials and research governance are configured. This implementation did not perform one.
