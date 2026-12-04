# Floating Study Workspace Implementation Plan

> **For agentic workers:** Execute these scoped tasks in the existing checkout; preserve unrelated study and Firebase changes.

**Goal:** Separate decision exploration from chat, float controls above an unclipped map, and start with compact actionable guidance.

**Architecture:** Keep ChatPanel mounted beneath a separately scrollable decision pane. Use the existing map grid for initial framing and assistant resizing, but allow the SVG to paint behind the assistant. Retain guide pagination and selection state when folded.

**Tech Stack:** React, TypeScript, Zustand, CSS, Node test runner.

**Spec:** User request in this chat, December 4, 2026.

## Global Constraints
- Preserve chat drafts, messages, decision selection, study recording, and role-specific language.
- Do not upload test participant data or alter the user's active study.
- Support keyboard navigation, narrow screens, and reduced motion.

## Tasks
- [x] Chat controls: add a shared NewChatButton in panel headers; remove the separate reset row and repeated sample-question strip. Persist `hasStartedChat` in study workspace state, retaining it across `resetChat()`.
- [x] Decision pane: keep chat mounted; layer a separately scrolling pane above it. Minimize returns to the conversation. Route chat-generated decisions to this pane and preserve hover previews, selection, editing, and Ask AI.
- [x] Map: make SVG overflow visible on desktop within the workspace boundary. Float event/dock/assistant and measure event header height to position item information below it.
- [x] Guidance: initialize study `guideOpen` false; show current instruction, previous/next controls, expand action, and selected-decision continuation in the compact row.
- [x] Verification: 87 focused tests, TypeScript and Vite build passed. An isolated browser session at 1110x1076 and 390x844 verified chat and decision drafts across minimizing, Ask AI draft preservation, starter-question dismissal after new chat, hover map previews, 12px event/popup clearance, zoom painting behind the assistant, mobile navigation, keyboard focus and selected-decision review import. No browser errors. Existing participant sessions were untouched; no test record was uploaded.

## Files
`StudyWorkspace.tsx`, `StudyAssistantStack.tsx`, `StudyMapControls.tsx`, `StudyToolLayout.tsx`, `studyWorkspace.css`, `ChatPanel.tsx`, `NewChatButton.tsx`, `EasyIdeasList.tsx`, `EasyItemCard.tsx`, `App.tsx`, `useEcoStore.ts`, study translations and focused tests.
