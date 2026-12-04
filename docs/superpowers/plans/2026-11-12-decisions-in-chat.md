# Decisions in Chat Implementation Plan

**Goal:** Place step-three decisions in the AI conversation and use the bottom guide for instructions.

**Architecture:** Reuse EasyIdeasList's compact cards in a vertical layout. StudyWorkspace continues to own preview, editor and selection state, passing the options as an inline ChatPanel slot anchored after the existing conversation. Later messages follow the options, and a guide shortcut returns to them.

**Tech Stack:** React, TypeScript, existing Zustand state, CSS and Node tests.

**Spec:** November 12 user request: decisions in AI chat; former bottom option area used for detailed instructions.

## Constraints
- Preserve role-specific generation, saved decisions, hover previews, refinement, review gate and questionnaires.
- Keep the bottom guide's height and three main sections.
- No change to standalone chat or Easy guide behavior without the new slot.
- Own decision stays first and highlighted; generation errors retain retry.

## Tasks
- [x] ChatPanel: accept `decisionOptions`, `decisionOptionsAfterId`, and `decisionOptionsRequest`; render the slot after the anchored message, suppress empty-chat suggestions while options exist, and reveal it on request without pinning it below future replies.
- [x] EasyIdeasList: render compact cards vertically when `onDetails` exists without `horizontal`; keep controls in the list and retain the existing horizontal/standalone branches.
- [x] StudyWorkspace: move the existing options section into the chat slot, preserve hover handlers and own editor, replace bottom cards with compare/refine/choose instructions and a return-to-options control. Add Chinese translations and adjust the tour.
- [x] Verify generation, hover/selection, own editor, conversation continuation, guide navigation, review import, desktop and phone layouts in an isolated session.
- [x] Run focused tests and production build; document results and restore generated build metadata only. All 76 focused tests pass; client/server production builds pass with the existing Browserslist and chunk-size warnings.
