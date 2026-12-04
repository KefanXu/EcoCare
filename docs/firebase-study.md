# Firebase Study Collection

## Before Collecting Real Data

The app is configured for Firebase project `ecocare-7dfc1`. It uses Anonymous Authentication and Cloud Firestore. Google Analytics is deliberately not initialized: study responses and conversations do not belong in analytics events.

1. In Firebase Console, enable **Authentication > Sign-in method > Anonymous**. The participant never needs an email address or an account form.
2. Create the **default Cloud Firestore database** if it does not exist. Choose the location appropriate for the research data requirements. Do not use public test-mode rules for a live study.
3. Publish the root `firestore.rules` in **Firestore Database > Rules**. These rules permit a signed-in browser to create and read only its own session, deny participant listing/deletion, and lock completed submissions. Review any existing project rules before replacing them; a broader overlapping allow rule would bypass this protection.
4. Deploy `firestore.indexes.json` to exempt chunk contents from indexing. An authenticated Firebase CLI can deploy both files from the project root:
   ```sh
   npx firebase-tools deploy --only firestore:rules,firestore:indexes --project ecocare-7dfc1
   ```
5. Review the participant information/consent and research approval for cloud storage, click coordinates, map edits and AI conversation recording. The setup checkbox is readiness confirmation, not a replacement for the approved consent procedure. The UI now explains recording and explicit submission before the study begins.
6. Restrict project membership to authorized researchers. Consider App Check and quota/budget alerts before public distribution. Anonymous authentication separates browser sessions, but does not verify eligibility, participant identity, or whether a researcher actually issued a code.

The upload also makes an unsigned request for a deliberately nonexistent document. If access is not denied, it refuses to send study data. This detects permissive test-mode rules, but is not a substitute for reviewing and deploying the supplied rules.

## Participant Flow

- The existing tasks, random condition order, intake and both questionnaires are unchanged.
- Recording starts after the introduction and stops while paused or when the tasks are complete. In-flight AI requests retain their eventual result/cancellation status. Existing study drafts show the recording notice before resuming; no earlier interaction history can be reconstructed.
- After the last questionnaire, the participant enters the researcher's code and presses **Submit study**. Codes accept 1-64 ASCII letters, digits, dots, hyphens and underscores; case is preserved. Names/email addresses should not be used. Check codes before submission.
- The export is frozen locally before upload. Retry uses the same session ID, participant code, payload and chunk IDs; it does not create another submission. Once an attempt starts, the participant code is locked to avoid mismatched retries. Corrections after submission require the researcher, not a participant-side overwrite.
- Only a server-confirmed completion shows **Your study has been sent**, the code, time and reference. Pending uploads are not treated as complete. Errors retain the local copy and offer retry/download. Keep the same browser tab for retries; anonymous auth uses session persistence.
- **Download responses** now includes the research journal. **Clear session** signs out the anonymous uploader and removes this session's local journal and submission copy, not the Firestore record. Close shared-device sessions using that control after confirmed submission or an agreed recovery download. Clearing browser data can destroy unsent records.

## Data And Retrieval

`studySubmissions/{session UUID}` is the manifest. It contains `participantCode`, `role`, `ownerUid`, `status`, `createdAt`, `completedAt`, `payloadHash` (SHA-256), `bytes`, `recordCount`, `chunkCount` and `schemaVersion`.

`studySubmissions/{session UUID}/chunks/{0000,0001,...}` holds `{index, json}`. Concatenate `json` in numeric index order, check UTF-8 byte length and SHA-256 against the manifest, and parse JSON. The full export is split at Unicode character boundaries below Firestore document limits. Consider only manifests with `status == "complete"` complete submissions; interrupted attempts remain `uploading`.

The parsed export contains the original study record (role, language, condition order, events, background questionnaire, decisions, all 32 questionnaire responses, phase timestamps and selected idea) plus `participantCode` and `research`:

| Record kind | Contents |
| --- | --- |
| `click` | Time, phase, trial, shell/workspace surface, control label/ID/path, map entity/connection/layer ID, viewport dimensions, pointer viewport/page/normalized coordinates. Keyboard-generated clicks have no fake position. |
| `workspace-opened`, `map-changed` | Initial map and subsequent editable map snapshots. |
| `map-selection` | Selected entity/connection IDs, including keyboard activation. |
| `decision-selection`, `decision-options` | Selected/revised ideas and generated decision content, including assessments stored with proposals. |
| `chat-message` | User/assistant text as displayed, message ID, completion flag, structured suggestions, and follow-up questions. Updating a stream preserves the original message time. |
| `chat-cleared` | IDs cleared from the visible chat. The journal retains their content. |
| `ai-exchange` | Request messages and case/map context, raw assistant response, start/end timestamps and complete/error/cancelled/interrupted status. Includes non-chat suggestion/refinement streams. |

There are no screenshots, screen recordings, pointer-movement trails, keystrokes, generic form-value captures, or browsing-history records. Demographic answers are in the study export, not AI prompts. Coordinates refer to the recorded surface: workspace coordinates are relative to the iframe viewport, shell coordinates to the outer page. Use semantic IDs as well as positions when comparing screen sizes. A `storageWarning` flags local persistence trouble; legacy sessions may have partial or no recorded history.

Researchers retrieve records through the Firebase Console or a trusted administrative export using project IAM. Do not put service-account credentials in the client. Participant codes are identifiers, not passwords, and do not authorize reads. Multiple sessions may legitimately share a code; session UUIDs prevent accidental overwrites. Confirm retention/deletion procedures with the research protocol, including incomplete uploads and anonymous auth identities.

## Verification

Unit/regression tests:
```sh
node --import ./server/node_modules/tsx/dist/loader.mjs --test tests/study-*.test.ts
```

Privacy rules (local emulator, synthetic records only; Node 22+ and Java 19+ for the CLI used here):
```sh
npx firebase-tools@13.35.1 emulators:exec --project demo-ecocare --only firestore 'node --test client/tests/study-firestore.test.mjs'
```

End-to-end emulator walkthrough:
```sh
npx firebase-tools@13.35.1 emulators:start --project ecocare-7dfc1 --only auth,firestore
VITE_FIREBASE_EMULATORS=1 npm --prefix client run dev -- --port 5175
```
Open `http://localhost:5175/?study=1` and complete a synthetic session. The emulator flag only applies to development builds; never use real participant data during testing. Normal `http://localhost:5173/?study=1` uses the live Firebase configuration at final submission.

Live checks on November 23, 2026 verified Anonymous sign-in after it was enabled and that the default Firestore database is reachable. The temporary auth identity was removed. The unsigned probe was allowed at that point, so restrictive rules still needed publication. No real participant records were uploaded during implementation.

References: Firebase's [anonymous authentication guide](https://firebase.google.com/docs/auth/web/anonymous-auth), [security rule conditions](https://firebase.google.com/docs/firestore/security/rules-conditions), and [Firestore limits](https://firebase.google.com/docs/firestore/quotas).
