# Compact Hover Preview Implementation Plan

**Goal:** Hover shows the decision heading and impact summary; explicit expansion or selection opens the full decision details with motion.

**Architecture:** Keep hover and explicit detail IDs separate in StudyWorkspace. StudyIdeaCard receives the explicit expansion state; DecisionPreview keeps its impact summary visible and hides the rest when compact. Animate between measured summary height and the existing bounded detail height.

**Tech Stack:** React, TypeScript, ResizeObserver, CSS transitions, existing Node tests.

**Spec:** User's annotated decision-card request, November 12, 2026.

## Constraints
- Hover never selects a decision. Per the follow-up request, it temporarily previews the candidate on the map and restores the selected view on leave.
- Keep counts, caveats, full details, refinement and AI actions unchanged.
- Full details stay open after Use this idea; explicit Collapse returns to the compact summary.
- Do not change standalone Easy mode or saved study responses.
- Hidden details must not be keyboard-focusable; respect reduced motion.

## Tasks
- [x] In StudyWorkspace, pass `expandedId={details}` to bottom cards, distinguish `previewExpanded` from hover, and open details when the selected ID changes. Clicking Expand after hover must open, not close.
- [x] In StudyIdeaCard/DecisionPreview, measure the summary with ResizeObserver, animate body height, hide tabs/details/actions only in compact mode, and preserve the expanded view after selection. Keep `aria-expanded` and `aria-controls` aligned.
- [x] Verify hover, Expand, Use this idea, Collapse, Escape, alternate-option preview and own-decision selection in the browser. Check desktop/mobile and preserve the user's active session by using a separate test session.
- [x] Add a map-scoped React context for temporary previews, replacing rather than combining with the selected proposal. Keep AI, saved responses and standalone mode outside that scope.
- [x] Expand the existing Explore the map section into short pages for impact, inspection, additions, and AI. Preserve guide height, main sections, and decision gate; expose existing editor and chat actions.
- [x] Test temporary map preview, restoration, selected-answer isolation, and guide actions at desktop/mobile sizes.
- [x] Run study and decision tests plus production build, update study documentation and remove only generated build metadata changes. All 75 focused tests pass; broader suite has one existing outdated role-switch test (87/88).

## Verification
Run `node --import ./server/node_modules/tsx/dist/loader.mjs --test tests/study-*.test.ts tests/onboarding.test.ts tests/decision-assessment.test.ts tests/decision-refinement.test.ts` and `npm run build`. In the browser, compare compact/full card heights and verify that Benefits & drawbacks and footer actions are absent from keyboard navigation during hover but visible after explicit expansion/selection.
