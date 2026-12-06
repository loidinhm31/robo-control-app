# AGENTS.md

This file provides guidance to AI coding agents and developers working with code in this repository.

## Project Overview

React + TypeScript control UI for the Robo-Fleet distributed rover system. It is built as a single root browser package (`@robo-fleet/app`, `packageManager: pnpm@10.28.2`) that runs both standalone and embedded in `glean-hub-app`. Connects to the `orchestra/web_bridge` backend via Socket.IO on port 3030. Desktop/native targets (Tauri) and Turborepo configurations have been completely retired.

## Build Commands

```bash
pnpm dev              # Web dev server (port 25010)
pnpm build            # Typecheck & build production bundle with Vite
pnpm type-check       # TypeScript check (tsc --noEmit)
pnpm lint             # ESLint checks
pnpm test             # Run Vitest tests
pnpm test:run         # Single Vitest run
pnpm preview          # Preview production build
```

## Architecture

### Package Structure

```
src/
├── components/       # Atomic design (atoms, molecules, organisms, features, templates, pages)
├── embed/            # RoboControlApp root embed export (./embed -> index.ts)
├── hooks/            # Connection, telemetry, audio, and command hooks
├── services/         # Socket, telemetry, command, tracking, fleet services (ServiceFactory)
├── styles/           # Tailwind CSS v4 design system (globals.css)
├── types/            # Socket.IO event maps, commands, telemetry types
├── utils/            # Kinematics, canvas overlays, audio helpers
├── App.tsx           # Standalone shell
└── main.tsx          # Standalone entry point
```

### Exports

- `./embed`: `RoboControlApp`, `RoboControlAppProps` from `src/embed/index.ts`
- `./styles`: `src/styles/globals.css`

### Component Hierarchy (Atomic Design in `src/components/`)

- **Atoms**: `BatteryIndicator`, `IconBadge`, `LoadingSpinner`, `StatCard`, `StatusBadge`, `ToggleButton`, `ValueDisplay`
- **Molecules**: `CollapsibleSection`, `InputWithAction`, `SliderControl`, `StatPanel`, `ToggleControl`
- **Organisms**: `DraggablePanel`, `FleetSelector`, `JointControlPanel`
- **Features**: `CameraViewer`, `LocationMap`, `TranscriptionDisplay`, `VoiceControls`
- **Templates**: `AppShell`
- **Pages**: `RoboRoverControl` (main entry — self-contained, manages its own Socket.IO connection)

### Socket.IO Patterns (Two Coexisting Approaches)

**Pattern A — Direct socket (active, used by `RoboRoverControl` and `CameraViewer`):**
Components hold a `socketRef = useRef<Socket>()` and call `io()` directly. This is the pattern used in production.

**Pattern B — Service abstraction (used by `AppShell`, hooks like `useConnection`/`useTelemetry`):**
DI via `ServiceFactory.ts` — module-level singletons set with `setXxxService()` / `getXxxService()`. Services: `ISocketService`, `IRoverCommandService`, `ITrackingService`, `IFleetService`, `ITelemetryService`, `IMediaService`, `IVoiceService`. Initialized by the `RoboControlApp` embed component.

### State Management

No external state library. All state lives as local `useState` in `RoboRoverControl` and flows down as props. The service layer uses callback-based pub/sub (each `on*()` returns an unsubscribe function).

### Styling

**Tailwind CSS v4** with the `@tailwindcss/vite` plugin. Design tokens and custom classes defined in `src/styles/globals.css`:
- Terminal/IDE dark theme with syntax-highlighting-inspired color palette
- Fonts: IBM Plex Sans (sans), JetBrains Mono / Fira Code (mono)
- Custom classes: `.glass-card`, `.glass-card-blur`, `.gradient-bg`, `.scanline-effect`, `.btn-primary/secondary/success/warning/destructive/info`, `.glass-slider`, `.glass-input`, `.status-glow-*`

### Key Socket.IO Events

**Received from backend:** `video_frame`, `tracked_detections`, `servo_telemetry`, `rover_core_telemetry`, `arm_telemetry`, `transcription`, `resource_snapshot`, `fleet_status`, `command_ack`

**Emitted to backend:** `rover_command`, `arm_command`, `tracking_command`, `fleet_select`, `audio_control`, `tts_command`, `audio_stream`

### Domain Types (`src/types/`)

All data types are organized by domain: `commands.ts`, `telemetry.ts`, `tracking.ts`, `voice.ts`, `resource.ts`, `fleet.ts`, `socket.ts` (typed Socket.IO event maps), `ui.ts`. Constants in `src/constants/` include `JOINT_LIMITS`, `DEFAULT_CLASS_COLORS`, and helper functions.

## glean-hub-app Embed Interface

The app is embedded in `glean-hub-app` via `src/embed/RoboControlApp.tsx`, exported from `@robo-fleet/app/embed`.

```typescript
import { RoboControlApp } from "@robo-fleet/app/embed";

<RoboControlApp
  socketUrl="ws://..."         // falls back to VITE_SOCKET_IO_URL
  auth={{ username, password }}
  embedded={true}
  useRouter={false}            // share glean-hub-app's BrowserRouter
  basePath="/robo-control"
  authTokens={{ accessToken, refreshToken, userId }} // optional — not used for socket auth
  onLogoutRequest={() => {}}
/>
```

Unlike the other embed apps, socket authentication uses `VITE_AUTH_USERNAME`/`VITE_AUTH_PASSWORD` credentials, not the `authTokens` JWT. The `authTokens` prop is accepted for interface compatibility but the socket connection uses its own auth flow.

**No sync schema**: This app has no `*-app-schema.json`, no local database, and no IndexedDB tables. All data flows through the live Socket.IO connection.

## Key Implementation Details

- **Command throttle**: `RoboRoverControl` enforces 100ms minimum between emitted commands via `useRef` timestamp
- **CameraViewer**: Renders JPEG frames on `<canvas>` via `Blob` + `createObjectURL`, draws detection overlays with Canvas 2D API, supports click-to-track (maps pixel → normalized bbox → tracking command)
- **Audio playback**: S16LE PCM → Web Audio API `AudioBuffer` queue with scheduling, 8kHz low-pass filter, max queue size 20
- **Wheel kinematics**: 50ms `setInterval` integrating omnidirectional wheel angular positions for location map visualization
- **Pure browser platform**: Desktop targets (Tauri v2) and Turborepo configurations have been completely removed.
