# Chat Decision Details Implementation Plan

**Goal:** Keep the active event visible at the top left of the study map and move decision previews and expanded assessments into chat cards.

**Architecture:** Retain the existing map-only preview context and decision assessment components. Render one reusable study decision card for suggestions, participant decisions, and proposals in chat messages. Keep the standard workspace unchanged.

**Tech Stack:** React, TypeScript, Zustand, existing CSS and Lucide icons.

**Spec:** User requests in this conversation on December 4, 2026. Hover previews are temporary; expanding and selecting must not obscure the visualization.

## Tasks
- [x] Add the active event to StudyMapControls; reserve space beside Tour and above the map, independently of guide visibility.
- [x] Embed compact impact summaries and animated assessment details into study chat cards. Preserve selection, refinement, Ask AI, keyboard access, and temporary map previews. Route message proposals through the same card renderer.
- [x] Verify type checking, 85 study/decision tests, the production frontend build, and browser interactions at 1110px and 390px. Confirm no floating decision panel remains and hover does not change the saved decision.

## Files
- StudyWorkspace.tsx: coordinate preview and expanded state; remove floating card.
- StudyDecisionCard.tsx, StudyIdeaCard.tsx, DecisionPreview.tsx, studyIdeaCard.css: inline decision presentation and accessible animation.
- EasyIdeasList.tsx, ChatPanel.tsx, InterleavedAssistantBody.tsx: optional study-specific card rendering.
- StudyMapControls.tsx, studyWorkspace.css: persistent event label and responsive map spacing.
- tests/study-workspace.test.ts: keep map preview isolation and decision selection behavior covered.

## Verification
Run the focused study and decision Node test suites and TypeScript with `--noEmit --incremental false`. In an isolated browser session, exercise own decision creation, hover, expansion, collapse, tabs, selection, guide folding, and chat resizing. Do not upload study data or change the participant's existing session.
