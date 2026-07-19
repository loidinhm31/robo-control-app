# Phase 01 — Replace native confirmation

## Context links

- [Overview](plan.md)
- `docs/code-standards.md`
- `packages/ui/src/components/pages/media-recording-page.tsx`
- `packages/ui/src/components/features/recording-clip-browser.tsx`

## Overview

Date: 2026-07-20  
Priority: high — destructive action safety  
Status: complete (2026-07-20)

## Key Insights

- `MediaRecordingPage` currently calls `window.confirm` before `deleteRecording`.
- `RecordingClipBrowser` already raises the selected `RecordingClip` through `onDelete`; no prop/API change is needed there.
- The UI package already uses Radix primitives but lacks Alert Dialog and a reusable dialog molecule.

## Requirements

1. Add `@radix-ui/react-alert-dialog` as a direct UI-package dependency and update the lockfile through pnpm.
2. Create a small controlled `ConfirmationDialog` molecule with generic title, description, confirm/cancel labels, destructive styling, `open`, `onOpenChange`, and `onConfirm` inputs; export it from the molecules barrel.
3. Keep `pendingDeleteClip: RecordingClip | null` in `MediaRecordingPage`. Clicking a trash control selects that clip and opens the dialog; confirm invokes the existing `deleteRecording(recording_id)` branch and sets the existing pending ID only on accepted emission.
4. Close and clear pending selection on cancel, Escape, backdrop dismissal, and after confirmation. Do not send a command from any dismissal path.
5. Render the clip relative path and irreversible-delete warning in the dialog. Use semantic Radix title/description, focus management, and existing Tailwind terminal/destructive styles.

## Architecture

`RecordingClipBrowser onDelete(clip)` → page sets `pendingDeleteClip` → controlled `ConfirmationDialog` → confirm calls existing store command → existing `deletingRecordingId` and result/error effect continue to drive UI.

Use a Radix `AlertDialog.Root` controlled by `open`; route `onOpenChange(false)` to state cleanup. Compose `Portal`, overlay, content, title, description, cancel, and action rather than duplicating browser-dialog behavior. Do not put Socket.IO behavior in the molecule.

## Related code files

- Modify: `packages/ui/package.json`, `pnpm-lock.yaml`
- Add: `packages/ui/src/components/molecules/ConfirmationDialog.tsx`
- Modify: `packages/ui/src/components/molecules/index.ts`
- Modify: `packages/ui/src/components/pages/media-recording-page.tsx`
- Modify: `packages/ui/src/components/pages/media-recording-page.test.tsx`
- Conditional modify: `apps/web/e2e/recording-control.spec.ts`
- No change expected: `recording-clip-browser.tsx`, shared types, socket/store, backend.

## Implementation Steps

1. Inspect the current pnpm lock and Radix import/version conventions; install the direct Alert Dialog dependency from the workspace root.
2. Implement the controlled molecule, keeping it concise and presentational; add the barrel export.
3. Replace `window.confirm` with pending-clip state and dialog handlers. Preserve existing command throttle/pending behavior and clear stale pending selection after a delete result or error.
4. Replace the native-confirm test with assertions that opening alone sends nothing, cancel sends nothing and closes, confirm emits exactly the existing clip ID, and dismissal via Escape/backdrop sends nothing.
5. Extend recording E2E only when its harness can deterministically observe delete command/result. Otherwise retain the current workflow E2E and record the unit coverage as the automated verification for this interaction.
6. Run validation; inspect the dialog manually at desktop and mobile widths for focus, readable copy, escape/cancel behavior, and no horizontal overflow.

## Todo list

- [x] Add and lock Radix Alert Dialog.
- [x] Add/export the reusable confirmation molecule.
- [x] Wire controlled pending deletion state in the recording page.
- [x] Update focused unit coverage.
- [x] Add feasible E2E coverage or document why unit coverage is sufficient.
- [x] Complete type, lint, test, browser, and code-review quality gates.

## Success Criteria

- Native confirmation APIs are absent from the recording delete flow.
- A delete requires an explicit dialog confirm and emits one unchanged `recording_delete` request.
- Cancel, Escape, backdrop dismissal, and initial open emit none.
- Dialog is accessible, responsive, and visually consistent with existing destructive controls.
- Required checks pass with no unrelated changes.

## Risk Assessment

Low. The primary regression is an accidental delete due to a handler firing on open/close, or a stale pending clip. Keep command execution solely in the explicit confirm handler and clear state in all close/result paths.

## Security Considerations

This changes client-side intent confirmation only; it does not add authorization. Preserve backend-side authorization/deletion checks and do not log clip paths or tokens.

## Validation commands

```bash
pnpm install
pnpm check-types
pnpm lint
pnpm --filter @robo-fleet/ui test -- media-recording-page.test.tsx
pnpm --filter @robo-fleet/web test:e2e -- recording-control.spec.ts
```

The final E2E command is conditional on the existing web package script/harness supporting this spec; otherwise run its established recording E2E command and state the limitation.

## Completion evidence

- Focused UI unit tests: 4/4 passing.
- Recording browser E2E tests: 3/3 passing.
- `pnpm check-types` and `pnpm lint` passing.
- Code review: 10/10; no blocking findings.
