# Merge Risk Assessment: `robo-control-s3-fix`

## Diff Scope

- **Scope mode:** Working tree vs `main`
- **Base ref:** `main` (`7d7940a0cdfb227d96ce028fa4ab707131395ece`)
- **Merge base:** `7d7940a0cdfb227d96ce028fa4ab707131395ece`
- **Source:** Uncommitted working tree on branch `robo-control-s3-fix` (`HEAD` = `7d7940a0cdfb227d96ce028fa4ab707131395ece`)
- **Alignment context:** Phase 04 Deferred S3 scope from brief (cross-referenced with `robo-fleet-dora-rs` Phase 06 Deferred S3 item; no local plan file in this workspace)
- **Changed files (4 files, +312/-13):**
  - `src/components/features/TranscriptionDisplay.tsx` (+11/-11)
  - `src/components/pages/RoboRoverControl.tsx` (+5/-1)
  - `src/components/features/TranscriptionDisplay.test.tsx` (+156/-1)
  - `src/components/pages/RoboRoverControl.test.tsx` (+139/-1)

## Visual Summary

```diff
 TranscriptionDisplay (src/components/features/TranscriptionDisplay.tsx)
+  retryStopAudioHandler = onRetryStopAudio ?? onStopAudio
+  audioControlHandler =
+    audioReleaseState !== "idle" ? retryStopAudioHandler
+    : isAudioActive              ? onStopAudio
+    : onStartAudio
-  render button if (onStartAudio && onStopAudio)
+  render button (type="button") if (audioControlHandler)
     onClick -> audioControlHandler
   unconfirmed-release banner
-    Retry button if (onRetryStopAudio ?? onStopAudio)
+    Retry button if (retryStopAudioHandler)

 RoboRoverControl.sendTtsCommand (src/components/pages/RoboRoverControl.tsx)
   if (!connected || !socket) return
+  if (globalPowerControlsDisabled) -> addLog(warning) & return
   socket.emit("tts_command", { text })
```

```mermaid
flowchart LR
  Power["Light Sleep / Standby<br/>viewedPowerControlsDisabled = true"] --> Props["RoboRoverControl<br/>onStartAudio = undefined<br/>onStopAudio = mediaReady ? stop : undefined"]
  Props --> Handler{"TranscriptionDisplay<br/>audioReleaseState !== idle?"}
  Handler -- yes --> Retry["Render Stopping/Retry Stop button"]
  Handler -- no --> Active{"isAudioActive?"}
  Active -- yes --> Stop["Render Rover audio Stop button"]
  Active -- no --> Hidden["Omit Start button (blocked)"]
```

## Merge Risk Card

**Merge risk: medium**

**Alignment:** good ✅
- Scoped strictly to Phase 04 Deferred S3 (`src/components/features/TranscriptionDisplay.tsx:53-59,109-127,138-145` and `src/components/pages/RoboRoverControl.tsx:772-781`), allowing stop/retry of active rover audio during Light Sleep / Standby while keeping new audio start and TTS playback blocked; `git status --short` shows only the 4 authorized files with zero unrelated edits.

**Impact:** small ✅
- Localized to 2 UI components (+16/-12 lines) and 2 Vitest suites (+295/-2 lines); preserves `TranscriptionDisplayProps` compatibility and touches no auth, secrets, permissions, dependencies, build configs, or Socket.IO event schemas.

**Verification:** poor ⚠️
- `evc-tester` (`ctx_533041953fa8`) passed all unit/static/build gates (`pnpm type-check` exit 0, `pnpm lint` exit 0, `pnpm test:run` exit 0 with 39/39 files and 246/246 tests including `TranscriptionDisplay.test.tsx` 5/5 and `RoboRoverControl.test.tsx` 14/14, `pnpm build` exit 0 across 1814 modules).
- Required real-browser UI before-and-after screenshots/recordings via `/evc-cmd-test-x-ui` and live-backend Playwright E2E (`test:e2e:*`) were not executed for this visible UI control change (deferred to Phase 06 live runtime acceptance), downgrading Verification per merge-risk policy.

**Rollback cost:** low ✅
- Pure two-way frontend UI/test change across 4 files (`+312/-13`) with no data migrations, persisted storage format changes, or wire-protocol breakage; fully reversible with a single `git revert`.

**Error detection:** decent 👀
- Blocked TTS calls log a visible warning via `addLog` (`src/components/pages/RoboRoverControl.tsx:772-775`), and unconfirmed audio stops surface the `audio-release-unconfirmed` banner with `Retry` and `Disconnect` actions (`src/components/features/TranscriptionDisplay.tsx:130-156`); no swallowed errors introduced, though no remote production telemetry alerts operators if a frontend button disappears before user report.

## Evidence Table

| Category | Observed Evidence |
| --- | --- |
| Scope & Diff | `git rev-parse --verify --end-of-options "main^{commit}"` -> `7d7940a0cdfb227d96ce028fa4ab707131395ece`; `git merge-base` -> `7d7940a0cdfb227d96ce028fa4ab707131395ece`; `git diff --no-ext-diff --no-textconv --stat` -> 4 files changed, 312 insertions(+), 13 deletions(-). |
| Source Changes | `src/components/features/TranscriptionDisplay.tsx:53-59,109-127,138-145`; `src/components/pages/RoboRoverControl.tsx:772-781,1236-1242`. |
| Unit & Integration Tests | `src/components/features/TranscriptionDisplay.test.tsx:59-212` (5/5 pass); `src/components/pages/RoboRoverControl.test.tsx:1109-1245` (14/14 pass). |
| `evc-tester` Gate | `pnpm type-check` (exit 0), `pnpm lint` (exit 0), `pnpm test:run` (exit 0, 39/39 files, 246/246 tests, 0 failed/skipped), `pnpm build` (exit 0, 1814 modules). |
| `evc-code-reviewer` Gate | Independent review (`ctx_4fc9197d6cac`) verdict `APPROVE`, 0 Critical / 0 High / 0 Medium findings, 2 non-blocking Low notes. |
| Evidence Gap | `/evc-cmd-test-x-ui` live browser screenshots/recordings and `test:e2e:*` Playwright suites were not run (no live `web_bridge` backend in unit scope). |

## Unresolved Questions

- Should live-browser verification of `TranscriptionDisplay` audio stop/retry during Light Sleep and Standby be executed as part of the approval-gated Phase 06 workstation runtime acceptance suite, or is unit/integration proof sufficient to merge Deferred S3 now?
