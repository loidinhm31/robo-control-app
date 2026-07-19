# Recording delete confirmation

Date: 2026-07-20  
Status: complete (2026-07-20)  
Scope: replace the recording page's browser-native permanent-delete prompt with one reusable controlled Radix Alert Dialog molecule.

## Preflight Contract

- **Output:** `ConfirmationDialog` molecule backed by `@radix-ui/react-alert-dialog`; recording deletion opens it, and only its confirm action sends the existing delete request.
- **Acceptance criteria:** no `window.confirm`; the dialog identifies the clip and irreversible effect; cancel, Escape, and backdrop dismissal emit no `recording_delete`; confirm emits the unchanged `recording_delete` payload and shows existing in-progress handling; keyboard focus and screen-reader semantics come from Radix.
- **In scope:** direct dependency, molecule and barrel export, page state/handlers, focused unit tests, and proportional browser coverage.
- **Out of scope/non-goals:** backend/socket protocol, recording permissions, redesigning clip browsing, generic notification system, or changing playback/deletion result behavior.
- **Risk/public contracts:** preserve `recording_delete` event/payload, current disabled delete controls, current error display, and React 19 compatibility. No API/auth/data contract changes.
- **Expected touch points:** `packages/ui/package.json`, `pnpm-lock.yaml`, `packages/ui/src/components/molecules/ConfirmationDialog.tsx`, `packages/ui/src/components/molecules/index.ts`, `packages/ui/src/components/pages/media-recording-page.tsx`, its test, and possibly `apps/web/e2e/recording-control.spec.ts`.
- **Testing:** UI-package unit test for open/cancel/confirm plus Escape/backdrop dismissal when practical; `pnpm check-types`, focused UI test, lint; browser test of cancel/confirm only if the recording E2E harness can observe the delete result without unrelated harness work.
- **Open questions:** none. Assumption: the confirmation dialog copy remains specific to permanent recording deletion, while its API stays content/action generic for future callers.

## Phases

| Phase | Status | Deliverable |
| --- | --- | --- |
| [01 — Replace native confirmation](phase-01-replace-native-confirmation.md) | complete (2026-07-20) | Radix molecule, recording flow, tests, validation |

## Side-effect Review

| Area | Review result |
| --- | --- |
| Auth/session/permissions | Unchanged; existing page/store guards remain authoritative. |
| API/client compatibility | Preserve `recording_delete` name and payload; no backend change. |
| Database/data integrity | None; deletion remains server-owned and only follows explicit confirmation. |
| Business logic | Intentional change: browser-native prompt becomes controlled dialog; cancel paths must remain no-op. |
| Security/privacy/logging | No secrets or logging added; clip path is already shown in the recording UI. |
| Performance/concurrency | One selected pending clip in page state; confirm once, then existing disabled/pending state prevents duplicate deletes. |
| Docs/config/deployment | Dependency lockfile only; no runtime config, docs, or deployment changes expected. |

## Completion evidence

- Focused UI unit tests: 4/4 passing.
- Recording browser E2E tests: 3/3 passing.
- `pnpm check-types` and `pnpm lint` passing.
- Code review: 10/10; no blocking findings.
