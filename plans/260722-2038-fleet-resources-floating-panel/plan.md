---
title: "Fleet Resources Floating Panel"
description: "Restore Fleet Resources as a compact, draggable, minimizable overlay without changing telemetry or lifecycle semantics."
status: pending
priority: P2
effort: 5h
branch: main
tags: [frontend, feature, accessibility]
created: 2026-07-22
---

# Fleet Resources Floating Panel

## Outcome

Replace the inline Fleet Resources surface with an initially expanded floating panel. Reuse and harden `DraggablePanel`; keep resource selection, freshness locks, Socket.IO-fed state, and pause/resume authority unchanged.

## Decision

Use `DraggablePanel` with local expanded state inside `FleetResources`. This is the smallest DRY change, preserves feature ownership, and matches existing Voice/Transcription overlays. Improve the shared primitive's keyboard and viewport behavior as part of reuse.

## Phase

| # | Phase | Status | Effort | Detail |
|---|---|---:|---:|---|
| 1 | Contract, implementation, regression gates | Pending | 5h | [phase-01](./phase-01-floating-panel.md) |

## Scope Guardrails

- UI-only: no shared types, socket events, auth, lifecycle hook, or backend changes.
- Initial panel state expanded; minimized state is ephemeral and does not unmount feature state.
- No persistence or new state library.
- Legacy `src/` and `old.app/` untouched.
- Preserve dirty adjacent E2E work; reconcile, never overwrite/revert.

## Done

- Floating compact panel and minimized chip work by pointer, touch, and keyboard.
- Target selection and authoritative lifecycle behavior survive minimize/restore.
- 375×667 has no horizontal overflow; panel content remains reachable.
- UI unit suite, typecheck, lint, and both Fleet Resources E2E specs pass.

## Dependencies

- Existing `DraggablePanel` / `useDraggableWindow`.
- Existing Fleet Resources hook, harness, and Playwright worktree changes.

## Unresolved Questions

- None blocking. Default to centered, viewport-safe placement because `DraggablePanel` has no bottom-right anchor contract; preserve the prior floating/minimized interaction, not exact historic coordinates.
