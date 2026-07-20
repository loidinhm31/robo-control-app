import { RoboRoverControl } from "@robo-fleet/ui/components/pages";
import { RecordingE2EHarness } from "./recording-e2e-harness";
import { RecordingSchedulerE2EHarness } from "./recording-scheduler-e2e-harness";

// Load configuration from environment variables
const SOCKET_URL = import.meta.env.VITE_SOCKET_IO_URL || "http://localhost:3030";
const AUTH_USERNAME = import.meta.env.VITE_AUTH_USERNAME || "";
const AUTH_PASSWORD = import.meta.env.VITE_AUTH_PASSWORD || "";

function App() {
  const buildFlags = import.meta["env"] as Record<string, string | undefined>;
  const recordingE2EEnabled = buildFlags["VITE_" + "RECORDING_E2E"] === "true";
  if (recordingE2EEnabled && new URLSearchParams(window.location.search).has("recording-e2e")) {
    return <RecordingE2EHarness />;
  }
  if (recordingE2EEnabled && new URLSearchParams(window.location.search).has("recording-scheduler-e2e")) {
    return <RecordingSchedulerE2EHarness />;
  }
  return (
    <RoboRoverControl
      socketUrl={SOCKET_URL}
      auth={AUTH_USERNAME && AUTH_PASSWORD ? { username: AUTH_USERNAME, password: AUTH_PASSWORD } : undefined}
    />
  );
}

export default App;
