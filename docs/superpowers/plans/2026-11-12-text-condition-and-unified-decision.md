# Text Condition and Unified Decision Panel Implementation Plan

**Goal:** Replace the picture task with a complete, readable case description; shorten onboarding; unify decision details over the map.

**Architecture:** Read the noninteractive case directly from the same patient, scenario, entity, flow, and conflict data as EcoCare. Keep condition order and questionnaire responses independent. Reuse the existing decision assessment content inside one animated, translucent map panel, with preview clearly distinguished from selection.

**Tech Stack:** React, TypeScript, Zustand, CSS, Node tests.

**Spec:** User request in this chat, November 12, 2026.

## Constraints
- Preserve study answers and historical condition labels.
- No map or AI in the text condition; include all base case facts and assigned-event effects, not generated solutions.
- Tutorial actions remain usable; explicitly identify the second situation without calling a first-position EcoCare task the second task.
- Preserve both impact counts, benefits, drawbacks, next steps, refinement, and selection.
- Support keyboard, narrow screens, Chinese, and reduced motion.

## Tasks
- [x] Add structured text case derived from shared data; test complete entity/flow/conflict coverage for every scenario.
- [x] Update setup/task/export terminology and the requested copy; keep questionnaire decision visible.
- [x] Reduce study tour to six focused steps, starting with what EcoCare is and the assigned situation.
- [x] Replace left sidebar with a shared top map preview/selection panel; animate expansion/collapse and use backdrop blur.
- [x] Run focused tests and production build; verify both condition orders and panel interactions in browser at desktop and narrow sizes.

## Verification
Run `node --import ./server/node_modules/tsx/dist/loader.mjs --test tests/study-*.test.ts tests/onboarding.test.ts` and `npm run build`. Use a separate browser tab with synthetic responses, verify the text condition contains all case records and no diagram, navigate the short interactive tour, expand an option without selecting it, select/refine/collapse it, and verify the submitted decision appears above questionnaire statements.

Completed: all 62 focused tests and the production build pass. Separate synthetic sessions verified both condition orders, the six-step hands-on tour, visible questionnaire decisions, selected-decision import, independent previews, selection and collapse, and responsive panel scrolling. Browser checks covered 390px, 1110px, 1280px and 1545px widths. Existing participant sessions were left untouched.
