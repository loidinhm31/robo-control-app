# Phase 01 — Contract, Implementation, Regression Gates

## Context

- Repo root: `/mnt/data/ws/sharing/glean-hub/embed-app/robo-control-app`
- Current feature: `packages/ui/src/components/features/FleetResources.tsx`
- Current mount: `packages/ui/src/components/pages/RoboRoverControl.tsx`
- Primitive: `packages/ui/src/components/organisms/DraggablePanel.tsx`, `packages/ui/src/hooks/useDraggableWindow.ts`
- Standards: `AGENTS.md`, `docs/code-standards.md`, `docs/project-overview-pdr.md`, `docs/architecture.md`
- `docs/development-rules.md` is absent at planning time; if added before implementation, read it first.

## Preflight Contract

1. Run `git status --short`; record baseline. Existing owned/adjacent work includes modified `apps/web/src/App.tsx`, `apps/web/package.json`; untracked lifecycle spec, harness, config.
2. Run targeted `git diff -- <expected files>` before edits. Preserve all unrelated hunks; never reset, checkout, delete, or replace those files wholesale.
3. Work only in `packages/` and `apps/`; no legacy tree edits.
4. Baseline focused UI tests and typecheck. Label pre-existing failures; do not widen scope silently.
5. Confirm Fleet Resources still receives the same maps/booleans/callback. No socket listener or command payload edits.
6. Architecture gate: presentation-only composition; no dataflow/state-machine change, so no architecture diagram update required.

## Alternatives

| Option | Trade-off | Decision |
|---|---|---|
| Reuse `DraggablePanel` | DRY; consistent drag/minimize; requires shared a11y/mobile hardening | **Recommend** |
| Inline accordion | Simplest, but not floating and fails requested restored behavior | Reject |
| Dedicated Fleet panel | Exact bottom-right control, but duplicates drag/minimize/a11y logic | Reject (YAGNI) |

## Expected Files

Modify:

- `packages/ui/src/components/features/FleetResources.tsx` — compose panel; default expanded; compact body/chip; retain target state.
- `packages/ui/src/components/pages/RoboRoverControl.tsx` — place feature with floating overlays, outside inline spacing flow; props unchanged.
- `packages/ui/src/components/organisms/DraggablePanel.tsx` — semantic controls, focus styles, viewport-safe size/scroll.
- `packages/ui/src/components/features/VoiceControls.tsx` — adapt collapsed content if primitive owns semantic toggle.
- `packages/ui/src/components/features/TranscriptionDisplay.tsx` — same shared-contract adaptation.
- `packages/ui/src/components/features/FleetResources.test.tsx` — add default/minimize/restore/selection regressions.
- `apps/web/e2e/fleet-resources-layout.spec.ts` — floating, minimize, keyboard, mobile overflow assertions.
- `apps/web/e2e/fleet-resources-lifecycle.spec.ts` — prove lifecycle authority survives panel behavior.
- `apps/web/package.json` — make Fleet Resources script run both named specs; preserve adjacent script edits.
- `apps/web/playwright.fleet-resources.config.ts` — retain harness build flag/server; support both specs.

Create:

- `packages/ui/src/components/organisms/DraggablePanel.test.tsx` — shared pointer/keyboard/a11y contract.

Preserve/reuse unless an assertion needs a narrow additive edit:

- `apps/web/src/App.tsx`
- `apps/web/src/fleet-resources-e2e-harness.tsx`

No change expected: hooks/lib/shared types/styles/architecture/backend.

## Implementation Steps

1. Make `DraggablePanel` the sole frame/header. Add `type="button"`, explicit minimize/restore/close names, visible focus, decorative icon hiding, and Enter/Space restore.
2. Prefer a visual-only `collapsedContent` contract rendered by the primitive in one semantic button; update existing consumers to avoid nested interactive controls.
3. Constrain outer width to viewport and expanded height to viewport; scroll content, not page. Keep drag start handle-only so select/buttons never drag.
4. Keep current non-persistent position behavior. Use responsive centered initial placement; do not add localStorage or a new positioning abstraction.
5. In `FleetResources`, add `isExpanded` default `true`. Keep `selectedKey`, freshness timer, target derivation, and node/lifecycle rendering above/inside the panel without semantic changes.
6. Build a compact minimized chip (`FLEET RESOURCES`, selected target and current CPU/memory when available). Stale/no-data states remain truthful.
7. Remove duplicate inline card/frame/heading. Retain a labelled region and current high-contrast terminal tokens. Keep touch targets ≥40–44px where practical.
8. Relocate the page mount only structurally; pass the exact existing maps, connection/auth flags, and `requestLifecycle` callback.
9. Extend unit and E2E coverage. Integrate existing uncommitted harness/config rather than recreating them.

## Side-Effect Checklist

- [ ] `resource_snapshot`, capability/status/result ingestion unchanged.
- [ ] Target auto-selection and manual selection unchanged; selection survives minimize/restore.
- [ ] Freshness timer keeps running minimized; stale data still locks lifecycle controls.
- [ ] Pause/resume emits same explicit `LifecycleTarget`; no optimistic desired/effective state.
- [ ] Pending/resuming/quiescing/error text unchanged until authoritative status.
- [ ] Disconnect/auth/no-data/always-on/unsupported locks unchanged.
- [ ] Panel remains mounted across Control/Recordings/Scheduler views as today.
- [ ] Overlay does not cover page permanently: drag/minimize available; z-index matches other panels.
- [ ] Drag/touch listeners clean up; controls and target select do not initiate drag.
- [ ] 375×667: no horizontal overflow; header, controls, and body scroll remain reachable.
- [ ] Keyboard focus/order, names, Enter/Space behavior, and contrast meet PDR intent.
- [ ] Voice/Transcription collapsed behavior does not regress after primitive hardening.
- [ ] No persistence, network, auth, schema, telemetry cadence, or performance polling changes.
- [ ] Existing dirty App/package/harness/config changes preserved.

## Acceptance Criteria

- First render exposes heading `FLEET RESOURCES` in an expanded fixed overlay, not document flow.
- Minimize yields one labelled chip; restore retains selected target and current telemetry.
- CPU/memory/no-data/stale/node content matches existing behavior; FPS never returns.
- Pause shows pending intent while Desired/Effective remain authoritative; resume appears only after status update.
- Pointer drag works from handle; form controls remain usable; keyboard can minimize/restore.
- Mobile screenshot/DOM checks show ≤1px horizontal overflow and no unreachable content.

## Validation Commands

```bash
git status --short
pnpm --filter @robo-fleet/ui test
pnpm check-types
pnpm lint
pnpm --filter @robo-fleet/web exec playwright test -c ./playwright.fleet-resources.config.ts e2e/fleet-resources-layout.spec.ts e2e/fleet-resources-lifecycle.spec.ts --output test-results/fleet-resources
pnpm --filter @robo-fleet/web test:e2e:fleet-resources
```

Final review: targeted diff only; verify no unrelated worktree hunk changed.

## Risks / Mitigations

- Shared primitive regression → focused `DraggablePanel` tests plus Voice/Transcription smoke assertions.
- Off-screen drag/resize → viewport width/height constraints; do not promise persisted coordinates.
- Fixed overlay collision → compact default, minimize, same z-layer; validate at desktop/mobile.
- Flaky freshness assertions → fake timers in unit tests; seed fresh timestamps in harness.

## Unresolved Questions

- None blocking. Exact historic bottom-right anchoring is intentionally not added without a reusable placement requirement.
