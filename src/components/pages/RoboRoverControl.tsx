/**
 * RoboRoverControl - Main rover control page component
 *
 * Terminal/IDE-style UI for rover control with joystick, arm joints,
 * camera viewer, location map, and voice controls.
 *
 * This is the single source of truth for the control page UI.
 * Both web and native apps should import this component.
 */

import React, {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { Joystick } from "react-joystick-component";
import type { IJoystickUpdateEvent } from "react-joystick-component/build/lib/Joystick.js";
import {
  Activity,
  AlertTriangle,
  Camera,
  Eye,
  EyeOff,
  Gauge,
  Home,
} from "lucide-react";

// Import types from shared package
import type {
  AuthErrorEvent,
  ConnectionState,
  EntityMediaState,
  FleetSelectCommand,
  FleetStatus,
  JointPositions,
  LogEntry,
  ClientToServerEvents,
  ServerToClientEvents,
  SpeechTranscription,
  SttStatus,
  TrackingTelemetry,
  TtsCommandAck,
  TtsCommandResult,
  TtsConfigState,
  TtsConfigUpdate,
  VoiceStatus,
  WebArmCommand,
  WebRoverCommand,
} from "../../shared/types";
import {
  createHomePosition,
  createFleetSelectCommand,
  validateJointPositions,
} from "../../shared/constants";

// Import UI components from the same package
import { CameraViewer } from "../features/CameraViewer";
import { RobotLocationMap } from "../features/LocationMap";
import { TranscriptionDisplay } from "../features/TranscriptionDisplay";
import { VoiceControls } from "../features/VoiceControls";
import { FloatingMetrics } from "../features/FloatingMetrics";
import { PowerControlPanel } from "../features/power-control-panel";
import { MediaRecordingPage } from "./media-recording-page";
import { RecordingSchedulerPage } from "./recording-scheduler-page";
import { IconBadge } from "../atoms";
import { CollapsibleSection } from "../molecules";
import { FleetSelector, JointControlPanel, ServerSettings, type SocketAuth } from "../organisms";
import { detectMixedContent } from "../../utils/url-validation";
import {
  isRoverInteractive,
  powerModeLabel,
  readMediaState,
  type MediaControlState,
} from "../../lib";
import {
  isRecordingSessionActive,
  useAudioStream,
  useFleetResourceState,
  useMediaReleaseRetry,
  useMediaState,
  useRecordingStore,
  useStandbyPower,
} from "../../hooks";
import { useRecordingScheduleStore } from "../../hooks";

const THROTTLE_DELAY = 100; // ms between updates
const MAX_TRANSCRIPTION_HISTORY = 20;

type RoboFleetSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function prependTranscription(
  history: readonly SpeechTranscription[],
  transcription: SpeechTranscription,
): SpeechTranscription[] {
  if (history.some((item) => item.utterance_id === transcription.utterance_id)) {
    return [...history];
  }
  return [transcription, ...history].slice(0, MAX_TRANSCRIPTION_HISTORY);
}

// Extended JointPositions with wheel visualization
interface ExtendedJointPositions extends JointPositions {
  wheel1: number;
  wheel2: number;
  wheel3: number;
}

export interface RoboRoverControlProps {
  /** Socket.IO server URL */
  socketUrl?: string;
  /** Authentication credentials */
  auth?: {
    username: string;
    password: string;
  };
}

const STORAGE_KEY = "robo-fleet-server-url";
const AUTH_STORAGE_KEY = "robo-fleet-auth";
const TOKEN_STORAGE_KEY = "robo_auth_token";

const getStoredAuth = (): SocketAuth | undefined => {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as SocketAuth;
  } catch { /* ignore */ }
  return undefined;
};

export const RoboRoverControl: React.FC<RoboRoverControlProps> = ({
  socketUrl = "http://localhost:3030",
  auth: authProp,
}) => {
  const [serverUrl, setServerUrl] = useState<string>(
    () => localStorage.getItem(STORAGE_KEY) ?? socketUrl
  );
  const [socketAuth, setSocketAuth] = useState<SocketAuth | undefined>(
    () => getStoredAuth() ?? authProp
  );

  // Connection state
  const [connection, setConnection] = useState<ConnectionState>({
    isConnected: false,
    clientId: null,
    commandsSent: 0,
    commandsReceived: 0,
  });

  // Telemetry state
  const [servoTelemetry, setServoTelemetry] = useState<TrackingTelemetry | null>(null);

  // Speech recognition state
  const [roverTranscriptions, setRoverTranscriptions] = useState<
    SpeechTranscription[]
  >([]);
  const [browserTranscriptions, setBrowserTranscriptions] = useState<
    SpeechTranscription[]
  >([]);
  const [sttStatus, setSttStatus] = useState<SttStatus | null>(null);
  const [ttsConfigState, setTtsConfigState] = useState<TtsConfigState | null>(null);
  const [voiceStatuses, setVoiceStatuses] = useState<Map<string, VoiceStatus>>(
    new Map(),
  );
  const [lastTtsAck, setLastTtsAck] = useState<TtsCommandAck | null>(null);
  const [lastTtsResult, setLastTtsResult] = useState<TtsCommandResult | null>(null);
  const [audioReleaseState, setAudioReleaseState] = useState<"idle" | "stopping" | "unconfirmed">("idle");
  const audioReleaseStateRef = useRef<"idle" | "stopping" | "unconfirmed">("idle");
  audioReleaseStateRef.current = audioReleaseState;

  // Fleet status state
  const [fleetStatus, setFleetStatus] = useState<FleetStatus | null>(null);
  const [mediaEntityId, setMediaEntityId] = useState<string | null>(null);
  const mediaSelectionRef = useRef<{
    entityId: string | null;
    pending: FleetSelectCommand | null;
  } | null>(null);

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showCamera, setShowCamera] = useState(false);
  const [showLocationMap, setShowLocationMap] = useState(false);
  const [activeView, setActiveView] = useState<"control" | "recordings" | "scheduler">("control");

  // LeKiwi joint position controls (now includes wheels)
  const [jointPositions, setJointPositions] = useState<ExtendedJointPositions>({
    ...createHomePosition(),
    wheel1: 0.0,
    wheel2: 0.0,
    wheel3: 0.0,
  });

  // Rover velocity controls
  const [roverVelocity, setRoverVelocity] = useState({
    v_x: 0.0,
    v_y: 0.0,
    omega_z: 0.0,
  });

  // UI state for collapsible sections
  const [expandedSections, setExpandedSections] = useState({
    armJoints: true,
    logs: false,
  });

  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [activeSocket, setActiveSocket] = useState<RoboFleetSocket | null>(null);
  const mediaReady = sessionActive && connection.isConnected && !!mediaEntityId;
  const effectiveFleetStatus = fleetStatus && mediaEntityId
    ? { ...fleetStatus, selected_entity: mediaEntityId }
    : fleetStatus;
  const globalSelectedEntity = fleetStatus?.selected_entity ?? null;
  const viewedEntityId = effectiveFleetStatus?.selected_entity ?? null;
  const standbyPower = useStandbyPower(
    activeSocket,
    sessionActive,
    viewedEntityId,
    globalSelectedEntity,
  );
  const globalPowerSnapshot = globalSelectedEntity
    ? (standbyPower.snapshotsByEntity.get(globalSelectedEntity) ?? null)
    : null;
  const globalPowerMode = globalPowerSnapshot?.mode ?? null;
  const globalPowerControlsDisabled = !isRoverInteractive(globalPowerMode);
  const viewedPowerControlsDisabled = !standbyPower.isInteractive;
  const globalPowerDisabledReason = globalPowerControlsDisabled
    ? `Rover controls disabled while ${globalSelectedEntity ?? "rover"} is in ${powerModeLabel(globalPowerMode)}. Wake rover to resume control.`
    : null;
  const viewedPowerDisabledReason = viewedPowerControlsDisabled
    ? `Media controls disabled while ${viewedEntityId ?? "rover"} is in ${powerModeLabel(standbyPower.mode)}. Wake rover to resume streaming.`
    : null;
  const audioDebugEnabled = (
    Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV) &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("audioDebug") === "1"
  );
  const {
    state: fleetResourceState,
    reset: resetFleetResources,
  } = useFleetResourceState(activeSocket);
  const recordingStore = useRecordingStore(activeSocket, sessionActive);
  const scheduleStore = useRecordingScheduleStore(activeSocket, sessionActive, effectiveFleetStatus?.selected_entity ?? null);
  const {
    mediaState,
    updateMediaState,
    startAudio: startMediaAudio,
    stopAudio: stopMediaAudio,
    toggleAudio: toggleMediaAudio,
  } = useMediaState({
    socket: activeSocket,
    isConnected: connection.isConnected,
    isAuthenticated: sessionActive,
    entityId: mediaEntityId,
  });
  const mediaStateRef = useRef(mediaState);
  mediaStateRef.current = mediaState;
  const audioControlState: MediaControlState =
    audioReleaseState !== "idle"
      ? audioReleaseState
      : mediaState.audioEnabled
        ? "on"
        : "off";
  const audioStream = useAudioStream({
    socket: activeSocket,
    enabled: mediaReady && audioControlState === "on",
    debugEnabled: audioDebugEnabled,
  });
  const { activate: activateAudio } = audioStream;

  useEffect(() => {
    if (mediaReady && !viewedPowerControlsDisabled && audioControlState === "on") {
      void activateAudio();
    }
  }, [activateAudio, audioControlState, mediaReady, viewedPowerControlsDisabled]);

  const socketRef = useRef<RoboFleetSocket | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCommandTime = useRef<number>(0);
  const lastUpdateTime = useRef<number>(Date.now());
  const MAX_LOGS = 50;

  const scheduleRefresh = useCallback((token: string) => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    try {
      const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { exp: number };
      const refreshAt = payload.exp * 1000 - Date.now() - 5 * 60 * 1000;
      refreshTimerRef.current = setTimeout(() => {
        socketRef.current?.emit("auth_refresh", { token });
      }, Math.max(0, refreshAt));
    } catch {
      // malformed token — skip refresh scheduling, clear to force re-auth
      try { sessionStorage.removeItem(TOKEN_STORAGE_KEY); } catch { /* private browsing */ }
    }
  }, []);

  // Add log entry
  const addLog = useCallback(
    (message: string, type: LogEntry["type"] = "info") => {
      const entry: LogEntry = {
        timestamp: new Date().toISOString(),
        message,
        type,
      };
      setLogs((prev) => [entry, ...prev].slice(0, MAX_LOGS));
    },
    [],
  );

  // Throttled command sender
  const sendThrottled = useCallback((callback: () => void) => {
    const now = Date.now();
    if (now - lastCommandTime.current >= THROTTLE_DELAY) {
      callback();
      lastCommandTime.current = now;
    }
  }, []);

  const clearVoiceUiState = useCallback(() => {
    setTtsConfigState(null);
    setVoiceStatuses(new Map());
    setLastTtsAck(null);
    setLastTtsResult(null);
  }, []);

  const handleAuthToken = useCallback((token: string) => {
    try { sessionStorage.setItem(TOKEN_STORAGE_KEY, token); } catch { /* private browsing */ }
    mediaSelectionRef.current ??= { entityId: null, pending: null };
    setSessionActive(true);
    setAuthError(null);
    scheduleRefresh(token);
  }, [scheduleRefresh]);

  const handleAuthError = useCallback((event: AuthErrorEvent) => {
    const messages: Record<string, string> = {
      invalid_credentials: "Authentication failed. Check username and password.",
      token_expired: "Session expired. Please reconnect.",
      rate_limited: "Too many attempts. Please wait.",
      idle_timeout: "Disconnected due to inactivity.",
    };
    setSessionActive(false);
    setAudioReleaseState("idle");
    setFleetStatus(null);
    mediaSelectionRef.current = null;
    setMediaEntityId(null);
    setBrowserTranscriptions([]);
    clearVoiceUiState();
    resetFleetResources();
    if (event.reason === "token_expired" || event.reason === "idle_timeout") {
      try { sessionStorage.removeItem(TOKEN_STORAGE_KEY); } catch { /* private browsing */ }
    }
    setAuthError(messages[event.reason] ?? "Authentication error.");
    addLog(messages[event.reason] ?? "Auth error", "error");
  }, [addLog, clearVoiceUiState, resetFleetResources]);

  const handleSocketConnect = useCallback(() => {
    addLog(`Connected (ID: ${socketRef.current?.id ?? "unknown"})`, "success");
    setAuthError(null);
    setConnection((prev) => ({
      ...prev,
      isConnected: true,
      clientId: socketRef.current?.id ?? null,
    }));
  }, [addLog]);

  const handleSocketDisconnect = useCallback((reason: string) => {
    addLog(`Disconnected: ${reason}`, "warning");
    setSessionActive(false);
    setSttStatus(null);
    setAudioReleaseState("idle");
    setFleetStatus(null);
    mediaSelectionRef.current = null;
    setMediaEntityId(null);
    resetFleetResources();
    setBrowserTranscriptions([]);
    clearVoiceUiState();
    setConnection((prev) => ({
      ...prev,
      isConnected: false,
      clientId: null,
    }));
  }, [addLog, clearVoiceUiState, resetFleetResources]);

  const handleSocketConnectError = useCallback((error: { message: string }) => {
    addLog(`Connection error: ${error.message}`, "error");
    if (error.message.includes("authentication") || error.message.includes("auth")) {
      addLog("Authentication failed - check credentials", "error");
    }
  }, [addLog]);

  const handleCommandAck = useCallback(() => {
    setConnection((prev) => ({
      ...prev,
      commandsReceived: prev.commandsReceived + 1,
    }));
  }, []);

  const handleServoTelemetry = useCallback((data: TrackingTelemetry) => {
    setServoTelemetry(data);
  }, []);

  const handleTranscription = useCallback((data: SpeechTranscription) => {
    if (data.source_kind !== "rover" || !data.entity_id) {
      addLog("Ignored invalid non-rover fleet transcription", "warning");
      return;
    }
    setRoverTranscriptions((history) => prependTranscription(history, data));
    const confidenceLabel =
      data.confidence == null ? "no confidence" : `${(data.confidence * 100).toFixed(0)}%`;
    addLog(
      `Rover transcription [${data.entity_id}]: "${data.text}" (${confidenceLabel})`,
      "info",
    );
  }, [addLog]);

  const handleVoiceCommandTranscription = useCallback((data: SpeechTranscription) => {
    if (data.source_kind !== "browser" || data.entity_id !== null) {
      addLog("Ignored invalid non-browser private transcription", "warning");
      return;
    }
    setBrowserTranscriptions((history) => prependTranscription(history, data));
    addLog("Private browser command received", "info");
  }, [addLog]);

  const handleSttStatus = useCallback((status: SttStatus) => {
    setSttStatus(status);
    addLog(
      `Central STT ${status.state}: ${status.profile}`,
      status.state === "error" ? "error" : "info",
    );
  }, [addLog]);

  const handleTtsConfigState = useCallback((state: TtsConfigState) => {
    setTtsConfigState(state);
    setVoiceStatuses(
      new Map(state.rovers.map((status) => [status.entity_id, status])),
    );
  }, []);

  const handleVoiceStatus = useCallback((status: VoiceStatus) => {
    setVoiceStatuses((prev) => {
      const next = new Map(prev);
      next.set(status.entity_id, status);
      return next;
    });
  }, []);

  const handleTtsCommandAck = useCallback((ack: TtsCommandAck) => {
    setLastTtsAck(ack);
    if (ack.state === "rejected") {
      addLog(
        `TTS rejected for ${ack.target_entity_id}: ${ack.reason_code ?? "unknown reason"}`,
        "warning",
      );
    }
  }, [addLog]);

  const handleTtsCommandResult = useCallback((result: TtsCommandResult) => {
    setLastTtsResult(result);
    if (result.state === "completed") {
      addLog(`TTS completed on ${result.entity_id}`, "success");
      return;
    }
    const logType = result.state === "failed" ? "error" : "warning";
    addLog(
      `TTS ${result.state} on ${result.entity_id}: ${result.reason_code ?? "unknown reason"}`,
      logType,
    );
  }, [addLog]);

  const handleFleetStatus = useCallback((data: FleetStatus) => {
    setFleetStatus(data);
    const selection = mediaSelectionRef.current;
    // Fleet defaults are broadcast; only the requesting socket is retargeted.
    if (
      selection &&
      data.selected_entity &&
      (selection.entityId === null ||
        (selection.pending?.entity_id === data.selected_entity &&
          selection.pending.timestamp === data.timestamp))
    ) {
      const previousEntityId = selection.entityId;
      selection.entityId = data.selected_entity;
      selection.pending = null;
      setMediaEntityId(data.selected_entity);
      if (
        previousEntityId !== null &&
        previousEntityId !== data.selected_entity &&
        socketRef.current?.connected
      ) {
        const nextEntityMediaState = readMediaState(data.selected_entity);
        if (
          (mediaStateRef.current.audioEnabled || audioReleaseStateRef.current !== "idle") &&
          !nextEntityMediaState.audioEnabled
        ) {
          socketRef.current.emit("audio_control", { command: "stop" });
          setAudioReleaseState("stopping");
        }
      }
    }
    addLog(`Fleet status: Selected rover is ${data.selected_entity}`, "info");
  }, [addLog]);

  const handleMediaState = useCallback((state: EntityMediaState) => {
    if (state.entity_id !== mediaSelectionRef.current?.entityId) return;
    if (!state.audio_enabled) {
      setAudioReleaseState("idle");
    }
  }, []);

  // Connect to Socket.IO server
  const connect = useCallback(() => {
    if (socketRef.current?.connected) {
      addLog("Already connected", "warning");
      return;
    }

    const mixedContentError = detectMixedContent(serverUrl);
    if (mixedContentError) {
      addLog(mixedContentError, "error");
      addLog("Update server URL in settings to use wss:// or https://", "info");
      return;
    }

    let storedToken: string | null = null;
    try { storedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY); } catch { /* private browsing */ }
    const connectAuth = storedToken
      ? { ...socketAuth, token: storedToken }
      : socketAuth;

    setSessionActive(false);
    setSttStatus(null);
    setAudioReleaseState("idle");
    setFleetStatus(null);
    mediaSelectionRef.current = null;
    setMediaEntityId(null);
    clearVoiceUiState();
    if (socketRef.current && !socketRef.current.connected) {
      socketRef.current.disconnect();
      socketRef.current = null;
      setActiveSocket(null);
    }
    const socket = io(serverUrl, {
      autoConnect: false,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
      auth: connectAuth,
    }) as RoboFleetSocket;
    socketRef.current = socket;
    setActiveSocket(socket);
  }, [serverUrl, socketAuth, addLog, clearVoiceUiState]);

  useEffect(() => {
    if (!activeSocket) return;

    activeSocket.on("auth_token", handleAuthToken);
    activeSocket.on("auth_error", handleAuthError);
    activeSocket.on("connect", handleSocketConnect);
    activeSocket.on("disconnect", handleSocketDisconnect);
    activeSocket.on("connect_error", handleSocketConnectError);
    activeSocket.on("command_ack", handleCommandAck);
    activeSocket.on("servo_telemetry", handleServoTelemetry);
    activeSocket.on("transcription", handleTranscription);
    activeSocket.on("voice_command_transcription", handleVoiceCommandTranscription);
    activeSocket.on("stt_status", handleSttStatus);
    activeSocket.on("tts_config_state", handleTtsConfigState);
    activeSocket.on("voice_status", handleVoiceStatus);
    activeSocket.on("tts_command_ack", handleTtsCommandAck);
    activeSocket.on("tts_command_result", handleTtsCommandResult);
    activeSocket.on("fleet_status", handleFleetStatus);
    activeSocket.on("media_state", handleMediaState);
    if (!activeSocket.connected) {
      activeSocket.connect();
    }

    return () => {
      activeSocket.off("auth_token", handleAuthToken);
      activeSocket.off("auth_error", handleAuthError);
      activeSocket.off("connect", handleSocketConnect);
      activeSocket.off("disconnect", handleSocketDisconnect);
      activeSocket.off("connect_error", handleSocketConnectError);
      activeSocket.off("command_ack", handleCommandAck);
      activeSocket.off("servo_telemetry", handleServoTelemetry);
      activeSocket.off("transcription", handleTranscription);
      activeSocket.off("voice_command_transcription", handleVoiceCommandTranscription);
      activeSocket.off("stt_status", handleSttStatus);
      activeSocket.off("tts_config_state", handleTtsConfigState);
      activeSocket.off("voice_status", handleVoiceStatus);
      activeSocket.off("tts_command_ack", handleTtsCommandAck);
      activeSocket.off("tts_command_result", handleTtsCommandResult);
      activeSocket.off("fleet_status", handleFleetStatus);
      activeSocket.off("media_state", handleMediaState);
    };
  }, [
    activeSocket,
    handleAuthError,
    handleAuthToken,
    handleCommandAck,
    handleFleetStatus,
    handleMediaState,
    handleServoTelemetry,
    handleSocketConnect,
    handleSocketConnectError,
    handleSocketDisconnect,
    handleSttStatus,
    handleTranscription,
    handleTtsCommandAck,
    handleTtsCommandResult,
    handleTtsConfigState,
    handleVoiceCommandTranscription,
    handleVoiceStatus,
  ]);

  // Disconnect from Socket.IO server
  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
      addLog("Manually disconnected", "info");
    }
    setActiveSocket(null);
    if (refreshTimerRef.current) {
      clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
    setSessionActive(false);
    setSttStatus(null);
    setAudioReleaseState("idle");
    setFleetStatus(null);
    mediaSelectionRef.current = null;
    setMediaEntityId(null);
    clearVoiceUiState();
  }, [addLog, clearVoiceUiState]);

  // Select rover from fleet
  const selectRover = useCallback(
    (entityId: string) => {
      if (!mediaReady || !socketRef.current?.connected) {
        addLog("Cannot select rover - not connected", "error");
        return;
      }

      const selectCommand = createFleetSelectCommand(entityId);
      if (mediaSelectionRef.current) mediaSelectionRef.current.pending = selectCommand;
      socketRef.current.emit("fleet_select", selectCommand);
      addLog(`Switching to rover: ${entityId}`, "info");
    },
    [mediaReady, addLog],
  );

  // Send ARM command
  const sendArmCommand = useCallback(
    (command: WebArmCommand) => {
      if (!connection.isConnected || !socketRef.current) {
        addLog("Cannot send command - not connected", "error");
        return;
      }

      socketRef.current.emit("arm_command", command);
      setConnection((prev) => ({
        ...prev,
        commandsSent: prev.commandsSent + 1,
      }));
    },
    [connection.isConnected, addLog],
  );

  // Send ROVER command
  const sendRoverCommand = useCallback(
    (command: WebRoverCommand) => {
      if (!connection.isConnected || !socketRef.current) {
        addLog("Cannot send rover command - not connected", "error");
        return;
      }

      socketRef.current.emit("rover_command", command);
      setConnection((prev) => ({
        ...prev,
        commandsSent: prev.commandsSent + 1,
      }));
    },
    [connection.isConnected, addLog],
  );

  const setRoverAudio = useCallback((enabled: boolean) => {
    if (!mediaReady || !activeSocket?.connected) return;
    if (enabled && viewedPowerControlsDisabled) {
      addLog(viewedPowerDisabledReason ?? "Audio start disabled while rover is not active", "warning");
      return;
    }
    if (enabled && audioReleaseStateRef.current === "idle") {
      void activateAudio();
      if (!startMediaAudio()) {
        addLog("Cannot start audio - not connected", "error");
        return;
      }
      addLog("Audio capture started", "success");
      return;
    }
    if (!stopMediaAudio()) {
      addLog("Cannot stop audio - not connected", "error");
      return;
    }
    setAudioReleaseState("stopping");
    addLog("Audio release requested", "info");
  }, [activateAudio, activeSocket, addLog, mediaReady, startMediaAudio, stopMediaAudio, viewedPowerControlsDisabled, viewedPowerDisabledReason]);

  const toggleAudio = useCallback((): boolean => {
    if (!mediaReady || !activeSocket?.connected) {
      addLog(
        mediaState.audioEnabled
          ? "Cannot stop audio - not connected"
          : "Cannot start audio - not connected",
        "error",
      );
      return mediaState.audioEnabled;
    }
    if (audioReleaseStateRef.current !== "idle") {
      setRoverAudio(false);
      return false;
    }
    const currentEnabled = mediaState.audioEnabled;
    const nextEnabled = !currentEnabled;
    if (nextEnabled && viewedPowerControlsDisabled) {
      addLog(viewedPowerDisabledReason ?? "Audio start disabled while rover is not active", "warning");
      return currentEnabled;
    }
    if (nextEnabled) {
      void activateAudio();
    }
    const toggled = toggleMediaAudio();
    if (!toggled) {
      addLog(
        nextEnabled
          ? "Cannot start audio - not connected"
          : "Cannot stop audio - not connected",
        "error",
      );
      return currentEnabled;
    }
    if (!nextEnabled) {
      setAudioReleaseState("stopping");
    }
    addLog(
      nextEnabled ? "Audio capture started" : "Audio release requested",
      nextEnabled ? "success" : "info",
    );
    return nextEnabled;
  }, [activateAudio, activeSocket, addLog, mediaReady, mediaState.audioEnabled, setRoverAudio, toggleMediaAudio, viewedPowerControlsDisabled, viewedPowerDisabledReason]);

  useMediaReleaseRetry(
    audioControlState,
    mediaReady && Boolean(activeSocket?.connected),
    () => {
      activeSocket?.emit("audio_control", { command: "stop" });
    },
    () => {
      setAudioReleaseState((prev) => (prev === "stopping" ? "unconfirmed" : prev));
      addLog("Audio release unconfirmed; retry stop or disconnect", "warning");
    },
  );

  const sendTtsCommand = useCallback((text: string) => {
    if (!connection.isConnected || !socketRef.current) {
      addLog("Cannot send TTS - not connected", "error");
      return;
    }
    if (globalPowerControlsDisabled) {
      addLog(globalPowerDisabledReason ?? "TTS disabled while rover is not active", "warning");
      return;
    }
    socketRef.current.emit("tts_command", { text });
    setConnection((prev) => ({
      ...prev,
      commandsSent: prev.commandsSent + 1,
    }));
  }, [addLog, connection.isConnected, globalPowerControlsDisabled, globalPowerDisabledReason]);

  const sendTtsConfigUpdate = useCallback((update: TtsConfigUpdate) => {
    if (!connection.isConnected || !socketRef.current) {
      addLog("Cannot update TTS config - not connected", "error");
      return;
    }
    socketRef.current.emit("tts_config_update", update);
    setConnection((prev) => ({
      ...prev,
      commandsSent: prev.commandsSent + 1,
    }));
  }, [addLog, connection.isConnected]);

  // Update joint position
  const updateJoint = useCallback((joint: keyof JointPositions, value: number) => {
    setJointPositions((prev) => {
      const newPositions = { ...prev, [joint]: value };
      const error = validateJointPositions(newPositions);
      if (error) {
        console.warn(error);
      }
      return newPositions as ExtendedJointPositions;
    });
  }, []);

  // Real-time ARM joint control
  useEffect(() => {
    if (!connection.isConnected || globalPowerControlsDisabled) return;

    const sendJointUpdate = () => {
      const command: WebArmCommand = {
        command_type: "joint_position",
        joint_positions: {
          shoulder_pan: jointPositions.shoulder_pan,
          shoulder_lift: jointPositions.shoulder_lift,
          elbow_flex: jointPositions.elbow_flex,
          wrist_flex: jointPositions.wrist_flex,
          wrist_roll: jointPositions.wrist_roll,
          gripper: jointPositions.gripper,
        },
      };
      sendArmCommand(command);
    };

    sendThrottled(sendJointUpdate);
  }, [
    jointPositions.shoulder_pan,
    jointPositions.shoulder_lift,
    jointPositions.elbow_flex,
    jointPositions.wrist_flex,
    jointPositions.wrist_roll,
    jointPositions.gripper,
    connection.isConnected,
    globalPowerControlsDisabled,
    sendArmCommand,
    sendThrottled,
  ]);

  // Reset velocity when global power controls disable so waking cannot re-emit stale motion.
  useEffect(() => {
    if (!globalPowerControlsDisabled) return;
    setRoverVelocity((prev) =>
      prev.v_x === 0 && prev.v_y === 0 && prev.omega_z === 0
        ? prev
        : { v_x: 0, v_y: 0, omega_z: 0 },
    );
  }, [globalPowerControlsDisabled]);

  // Real-time ROVER velocity control
  useEffect(() => {
    if (!connection.isConnected || globalPowerControlsDisabled) return;

    const sendVelocityUpdate = () => {
      const command: WebRoverCommand = {
        command_type: "velocity",
        v_x: roverVelocity.v_x,
        v_y: roverVelocity.v_y,
        omega_z: roverVelocity.omega_z,
      };
      sendRoverCommand(command);
    };

    sendThrottled(sendVelocityUpdate);
  }, [
    roverVelocity,
    connection.isConnected,
    globalPowerControlsDisabled,
    sendRoverCommand,
    sendThrottled,
  ]);

  // Integrate wheel velocities into wheel positions for visualization
  useEffect(() => {
    const intervalId = setInterval(() => {
      const now = Date.now();
      const dt = (now - lastUpdateTime.current) / 1000;
      lastUpdateTime.current = now;

      const WHEEL_RADIUS = 0.05;
      const ROBOT_RADIUS = 0.15;
      const { v_x, v_y, omega_z } = roverVelocity;

      const omega1 = (v_y / WHEEL_RADIUS) + (omega_z * ROBOT_RADIUS / WHEEL_RADIUS);
      const omega2 = ((-0.5 * v_y + 0.866 * v_x) / WHEEL_RADIUS) + (omega_z * ROBOT_RADIUS / WHEEL_RADIUS);
      const omega3 = ((-0.5 * v_y - 0.866 * v_x) / WHEEL_RADIUS) + (omega_z * ROBOT_RADIUS / WHEEL_RADIUS);

      setJointPositions((prev) => ({
        ...prev,
        wheel1: prev.wheel1 + omega1 * dt,
        wheel2: prev.wheel2 + omega2 * dt,
        wheel3: prev.wheel3 + omega3 * dt,
      }));
    }, 50);

    return () => clearInterval(intervalId);
  }, [roverVelocity]);

  // Joystick move handler
  const handleJoystickMove = useCallback((event: IJoystickUpdateEvent) => {
    if (!connection.isConnected || globalPowerControlsDisabled || !event.x || !event.y) return;

    const v_y = event.x / 100;
    const v_x = -event.y / 100;

    setRoverVelocity((prev) => ({
      ...prev,
      v_x: v_x,
      v_y: v_y,
    }));
  }, [connection.isConnected, globalPowerControlsDisabled]);

  // Joystick stop handler
  const handleJoystickStop = useCallback(() => {
    setRoverVelocity((prev) => ({
      ...prev,
      v_x: 0,
      v_y: 0,
    }));
  }, []);

  // Home position
  const sendHome = useCallback(() => {
    if (globalPowerControlsDisabled) return;
    const command: WebArmCommand = { command_type: "home" };
    sendArmCommand(command);
    setJointPositions({
      ...createHomePosition(),
      wheel1: 0.0,
      wheel2: 0.0,
      wheel3: 0.0,
    });
  }, [globalPowerControlsDisabled, sendArmCommand]);

  // Emergency stop
  const emergencyStop = useCallback(() => {
    sendArmCommand({ command_type: "stop" });
    sendRoverCommand({ command_type: "stop" });
    setRoverVelocity({ v_x: 0, v_y: 0, omega_z: 0 });
    addLog("EMERGENCY STOP ACTIVATED", "warning");
  }, [sendArmCommand, sendRoverCommand, addLog]);

  // Handle connect from settings dialog — saves url + auth to localStorage, reconnects
  const handleConnectSettings = useCallback((url: string, auth: SocketAuth | undefined) => {
    localStorage.setItem(STORAGE_KEY, url);
    if (auth) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
    setSocketAuth(auth);
    setServerUrl(url);
    disconnect();
    addLog(`Connecting to: ${url}`, "info");
  }, [disconnect, addLog]);

  // Auto-connect on mount and reconnect when serverUrl or auth changes
  useEffect(() => {
    connect();
    return () => disconnect();
  }, [serverUrl, socketAuth]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const activeRecordingCount = [...recordingStore.state.statuses.values()].filter(isRecordingSessionActive).length;

  return (
    <div className="min-h-screen gradient-bg relative scanline-effect">
      <div className="relative z-10 max-w-7xl mx-auto">
        {/* Header - Terminal-style status bar */}
        <div className="sticky top-0 z-50 glass-card shadow-xl p-2 md:p-3 border-b-2 border-syntax-blue/30">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-2">
            {/* Left: Title and Status Indicators */}
            <div className="flex items-center gap-2 md:gap-3 flex-wrap w-full md:w-auto">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-syntax-blue rounded-full animate-pulse"></div>
                <h1 className="text-base md:text-lg font-mono font-bold text-syntax-cyan tracking-tight">
                  robot@fleet-control:~$
                </h1>
              </div>

              {/* Connection Status - Terminal style */}
              <div className="bg-slate-900/80 border border-slate-700 rounded px-2 py-1 flex items-center gap-1.5">
                {connection.isConnected ? (
                  <>
                    <div className="w-2 h-2 bg-syntax-green rounded-full status-glow-green"></div>
                    <span className="text-xs font-mono font-semibold text-syntax-green">
                      [ONLINE]
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-2 h-2 bg-syntax-red rounded-full status-glow-red"></div>
                    <span className="text-xs font-mono font-semibold text-syntax-red">
                      [OFFLINE]
                    </span>
                  </>
                )}
              </div>

              {/* Control Mode - Syntax colored */}
              {servoTelemetry && (
                <div className="bg-slate-900/80 border border-slate-700 rounded px-2 py-1 flex items-center gap-1.5">
                  {servoTelemetry.control_mode === "Autonomous" ? (
                    <>
                      <div className="w-2 h-2 bg-syntax-blue rounded-full status-glow-blue"></div>
                      <span className="text-xs font-mono font-semibold text-syntax-blue">
                        [AUTO]
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="w-2 h-2 bg-syntax-purple rounded-full"></div>
                      <span className="text-xs font-mono font-semibold text-syntax-purple">
                        [MANUAL]
                      </span>
                    </>
                  )}
                  {servoTelemetry.distance_estimate !== null && (
                    <span className="text-xs text-syntax-cyan font-mono ml-1">
                      {servoTelemetry.distance_estimate?.toFixed(1)}m
                    </span>
                  )}
                </div>
              )}

              {/* Commands Count */}
              <div className="text-xs text-slate-500 font-mono hidden md:block">
                tx: <span className="text-syntax-orange">{connection.commandsSent}</span>
              </div>
            </div>

            {/* Right: Settings, Emergency Stop */}
            <div className="flex items-center gap-2 w-full md:w-auto">
              <ServerSettings
                currentUrl={serverUrl}
                currentAuth={socketAuth}
                isConnected={connection.isConnected}
                sessionActive={sessionActive}
                authError={authError ?? undefined}
                onConnect={handleConnectSettings}
                onDisconnect={disconnect}
              />

              {/* Emergency Stop Button - Terminal style */}
              <button
                onClick={emergencyStop}
                disabled={!connection.isConnected}
                className="group relative px-4 md:px-6 py-2 bg-red-600 hover:bg-red-500 text-white rounded font-black text-sm md:text-base shadow-lg shadow-red-500/30 hover:shadow-red-500/50 transition-all duration-200 disabled:opacity-40 disabled:hover:bg-red-600 disabled:shadow-none border-2 border-red-400/50 active:scale-95 flex-1 md:flex-none font-mono cursor-pointer"
                style={{
                  animation: connection.isConnected ? 'pulse-slow 3s infinite' : 'none'
                }}
              >
                <div className="flex items-center gap-2 justify-center">
                  <AlertTriangle className="w-4 h-4" />
                  <span className="tracking-wider">[ STOP ]</span>
                </div>
              </button>
            </div>
          </div>
          <nav className="mt-3 flex gap-1 border-t border-slate-800 pt-2" aria-label="Application view">
            <button type="button" onClick={() => setActiveView("control")} aria-pressed={activeView === "control"} className={`min-h-11 rounded px-3 py-2 font-mono text-xs transition-colors ${activeView === "control" ? "border border-syntax-cyan/60 bg-slate-900 text-syntax-cyan" : "text-slate-500 hover:text-slate-200"}`} data-testid="control-view-tab">CONTROL</button>
            <button type="button" onClick={() => setActiveView("recordings")} aria-pressed={activeView === "recordings"} aria-label={`Recordings${activeRecordingCount ? `, ${activeRecordingCount} active` : ""}`} className={`min-h-11 rounded px-3 py-2 font-mono text-xs transition-colors ${activeView === "recordings" ? "border border-syntax-cyan/60 bg-slate-900 text-syntax-cyan" : "text-slate-500 hover:text-slate-200"}`} data-testid="recordings-view-tab">RECORDINGS{activeRecordingCount > 0 ? <span aria-hidden="true" className="ml-2 rounded-full bg-red-500/20 px-1.5 py-0.5 text-red-300">{activeRecordingCount}</span> : null}</button>
            <button type="button" onClick={() => setActiveView("scheduler")} aria-pressed={activeView === "scheduler"} className={`min-h-11 rounded px-3 py-2 font-mono text-xs transition-colors ${activeView === "scheduler" ? "border border-syntax-cyan/60 bg-slate-900 text-syntax-cyan" : "text-slate-500 hover:text-slate-200"}`} data-testid="scheduler-view-tab">SCHEDULER</button>
          </nav>
        </div>

        <div className="p-3 md:p-4 space-y-3 md:space-y-4 pt-3 md:pt-4">
          {/* Fleet Selector */}
          <FleetSelector
            fleetStatus={effectiveFleetStatus}
            globalSelectedEntity={fleetStatus?.selected_entity ?? null}
            onSelectRover={selectRover}
            className="max-w-md"
          />

          {activeView === "scheduler" ? (
            <RecordingSchedulerPage socket={activeSocket} isConnected={connection.isConnected} isAuthenticated={sessionActive} fleetStatus={effectiveFleetStatus} store={scheduleStore} />
          ) : activeView === "recordings" ? (
            <MediaRecordingPage
              socket={activeSocket}
              playbackOrigin={serverUrl}
              isConnected={connection.isConnected}
              isAuthenticated={sessionActive}
              fleetStatus={effectiveFleetStatus}
              recordingStore={recordingStore}
              powerSnapshotsByEntity={standbyPower.snapshotsByEntity}
            />
          ) : (
            <>
          <PowerControlPanel
            entityId={viewedEntityId}
            selectedEntityId={globalSelectedEntity}
            snapshot={standbyPower.snapshot}
            isConnected={connection.isConnected}
            isAuthenticated={sessionActive}
            isPending={standbyPower.isPending}
            lastError={standbyPower.lastError}
            lastRejectedCommand={standbyPower.lastRejectedCommand}
            onSetLightSleep={standbyPower.setLightSleep}
            onSetStandby={standbyPower.setStandby}
            onWake={standbyPower.wake}
            onSetCycleInterval={standbyPower.setCycleInterval}
            onClearError={standbyPower.clearError}
          />

          {globalPowerDisabledReason && (
            <div
              role="status"
              data-testid="power-controls-disabled-banner"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 font-mono text-xs text-amber-200"
            >
              {globalPowerDisabledReason}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Location Map Viewer */}
            {showLocationMap && (
              <div className="glass-card rounded-lg shadow-2xl p-4 md:p-6 border-l-4 border-syntax-purple">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Eye className="w-5 h-5 text-syntax-purple" />
                    <h2 className="text-xl md:text-2xl font-mono font-bold text-syntax-purple">
                      {"<"} LOCATION_MAP {"/>"}
                    </h2>
                  </div>
                  <button
                    onClick={() => setShowLocationMap(false)}
                    className="btn-warning px-3 py-2 rounded text-xs font-mono flex items-center gap-2 cursor-pointer"
                  >
                    <EyeOff className="w-3 h-3" />
                    close()
                  </button>
                </div>
                <div className="bg-slate-900/70 border border-slate-700 rounded-lg p-2 md:p-4">
                  <Suspense
                    fallback={
                      <div className="h-96 flex items-center justify-center text-slate-500 font-mono text-sm">
                        {"// loading map..."}
                      </div>
                    }
                  >
                    <RobotLocationMap telemetry={null} />
                  </Suspense>
                </div>
                <div className="mt-3 text-xs text-slate-500 text-center font-mono">
                  {"// mouse: rotate | scroll: zoom | drag: pan"}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs font-mono">
                  <div className="bg-slate-900/70 border border-slate-700 p-2 rounded">
                    <div className="text-slate-500">wheel[0]</div>
                    <div className="text-syntax-cyan">
                      {(jointPositions.wheel1 % (2 * Math.PI)).toFixed(2)} <span className="text-slate-600">rad</span>
                    </div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-700 p-2 rounded">
                    <div className="text-slate-500">wheel[1]</div>
                    <div className="text-syntax-cyan">
                      {(jointPositions.wheel2 % (2 * Math.PI)).toFixed(2)} <span className="text-slate-600">rad</span>
                    </div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-700 p-2 rounded">
                    <div className="text-slate-500">wheel[2]</div>
                    <div className="text-syntax-cyan">
                      {(jointPositions.wheel3 % (2 * Math.PI)).toFixed(2)} <span className="text-slate-600">rad</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Camera Viewer */}
            {showCamera && (
              <CameraViewer
                isConnected={connection.isConnected}
                socket={activeSocket}
                onClose={() => setShowCamera(false)}
                isAuthenticated={sessionActive}
                audioEnabled={audioControlState === "on"}
                audioState={audioControlState}
                audioStream={audioStream}
                onAudioChange={setRoverAudio}
                onForceDisconnect={disconnect}
                recordingEntityId={mediaEntityId}
                trackingTargetMatches={mediaEntityId !== null && mediaEntityId === fleetStatus?.selected_entity}
                recordingStore={recordingStore}
                mediaState={mediaState}
                onMediaStateChange={updateMediaState}
                onToggleAudio={toggleAudio}
                powerDisabled={viewedPowerControlsDisabled}
                powerDisabledReason={viewedPowerDisabledReason}
              />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {!showLocationMap && (
              <button
                onClick={() => setShowLocationMap(true)}
                className="w-full py-3 bg-slate-900/70 border border-slate-700 rounded-lg text-slate-300 hover:text-syntax-purple hover:border-syntax-purple/50 transition-all font-mono text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span className="text-syntax-purple">show</span>
                <span className="text-slate-500">(</span>
                <span className="text-syntax-orange">&quot;location_map&quot;</span>
                <span className="text-slate-500">)</span>
              </button>
            )}
            {!showCamera && (
              <button
                onClick={() => setShowCamera(true)}
                className="w-full py-3 bg-slate-900/70 border border-slate-700 rounded-lg text-slate-300 hover:text-syntax-cyan hover:border-syntax-cyan/50 transition-all font-mono text-sm flex items-center justify-center gap-2 cursor-pointer"
                data-testid="camera-feed-open"
              >
                <Camera className="w-4 h-4" />
                <span className="text-syntax-cyan">show</span>
                <span className="text-slate-500">(</span>
                <span className="text-syntax-orange">&quot;camera_feed&quot;</span>
                <span className="text-slate-500">)</span>
              </button>
            )}
          </div>

          {/* Speech Transcription Display */}
          <div className="mt-3">
            <TranscriptionDisplay
              transcriptions={roverTranscriptions}
              sttStatus={sttStatus}
              isAudioActive={audioControlState === "on"}
              audioReleaseState={audioReleaseState}
              maxHistory={5}
              onStartAudio={mediaReady && !viewedPowerControlsDisabled ? () => setRoverAudio(true) : undefined}
              onStopAudio={mediaReady ? () => setRoverAudio(false) : undefined}
              onRetryStopAudio={mediaReady ? () => setRoverAudio(false) : undefined}
              onForceDisconnect={connection.isConnected ? disconnect : undefined}
            />
          </div>

          {/* Voice Communication Controls */}
          <VoiceControls
            socket={activeSocket}
            isConnected={connection.isConnected}
            isAuthenticated={sessionActive}
            sttStatus={sttStatus}
            selectedEntityId={fleetStatus?.selected_entity ?? null}
            browserTranscriptions={browserTranscriptions}
            ttsConfigState={ttsConfigState}
            voiceStatuses={[...voiceStatuses.values()]}
            lastTtsAck={lastTtsAck}
            lastTtsResult={lastTtsResult}
            onSendTts={sendTtsCommand}
            onUpdateTtsConfig={sendTtsConfigUpdate}
            powerDisabled={globalPowerControlsDisabled}
            powerDisabledReason={globalPowerDisabledReason}
            onLog={addLog}
          />

          {/* Main Control Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 md:gap-4">
            {/* LEFT COLUMN: ROVER CONTROL */}
            <div className="space-y-3 md:space-y-4">
              <div className="glass-card rounded-lg shadow-2xl p-4 md:p-6 border-l-4 border-syntax-cyan">
                <div className="flex items-center gap-2 mb-4 md:mb-6">
                  <Activity className="w-5 h-5 md:w-6 md:h-6 text-syntax-cyan" />
                  <h2 className="text-xl md:text-2xl font-mono font-bold text-syntax-cyan">
                    {"<"} ROVER_CONTROL {"/>"}
                  </h2>
                </div>

                {/* Joystick Control */}
                <div className="flex flex-col items-center space-y-4">
                  <div
                    className={`bg-slate-900/50 border-2 border-syntax-cyan/30 rounded-full p-4 md:p-6 relative ${
                      !connection.isConnected || globalPowerControlsDisabled
                        ? "opacity-40 pointer-events-none"
                        : ""
                    }`}
                    aria-disabled={!connection.isConnected || globalPowerControlsDisabled}
                    data-testid="rover-joystick-container"
                  >
                    <Joystick
                      size={typeof window !== "undefined" && window.innerWidth < 768 ? 180 : 240}
                      baseColor="rgba(30, 41, 59, 0.8)"
                      stickColor="linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)"
                      move={handleJoystickMove}
                      stop={handleJoystickStop}
                      throttle={50}
                      disabled={!connection.isConnected || globalPowerControlsDisabled}
                    />
                    <div className="absolute inset-0 rounded-full border-2 border-syntax-cyan/40 pointer-events-none shadow-inner"></div>
                  </div>

                  <div className="text-slate-400 text-center font-mono text-xs">
                    {globalPowerControlsDisabled
                      ? `// rover disabled (${powerModeLabel(globalPowerMode)})`
                      : "// drag joystick to move"}
                  </div>
                </div>

                {/* Rotation Control */}
                <div className="mt-4 bg-slate-900/70 border border-slate-700 rounded-lg p-4 md:p-5 space-y-3">
                  <div className="flex justify-between text-xs md:text-sm font-mono text-slate-300">
                    <span className="text-syntax-orange">omega_z:</span>
                    <span className="text-syntax-cyan">
                      {roverVelocity.omega_z.toFixed(2)} <span className="text-slate-500">rad/s</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-1.0"
                    max="1.0"
                    step="0.05"
                    value={roverVelocity.omega_z}
                    disabled={!connection.isConnected || globalPowerControlsDisabled}
                    onChange={(e) =>
                      setRoverVelocity((prev) => ({
                        ...prev,
                        omega_z: parseFloat(e.target.value),
                      }))
                    }
                    className="glass-slider w-full disabled:cursor-not-allowed disabled:opacity-40"
                    data-testid="rover-omega-slider"
                  />
                  <div className="flex justify-between text-xs text-slate-600 font-mono">
                    <span>-1.0</span>
                    <span className="text-slate-500">0.0</span>
                    <span>+1.0</span>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: ARM CONTROL */}
            <div className="space-y-3 md:space-y-4">
              <CollapsibleSection
                title="ARM JOINTS"
                isExpanded={expandedSections.armJoints}
                onToggle={() =>
                  setExpandedSections((prev) => ({
                    ...prev,
                    armJoints: !prev.armJoints,
                  }))
                }
                headerRight={
                  <IconBadge icon={Gauge} color="text-syntax-purple" size="md" />
                }
              >
                <JointControlPanel
                  jointPositions={jointPositions}
                  onJointChange={updateJoint}
                  disabled={!connection.isConnected || globalPowerControlsDisabled}
                />
                <button
                  onClick={sendHome}
                  disabled={!connection.isConnected || globalPowerControlsDisabled}
                  className="w-full py-3 md:py-4 btn-warning rounded-lg font-mono font-bold text-sm md:text-base flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-4 cursor-pointer"
                  data-testid="arm-home-button"
                >
                  <Home className="w-4 h-4" />
                  <span>{">"} HOME_POSITION()</span>
                </button>
              </CollapsibleSection>
            </div>
          </div>

          {/* Activity Logs - Terminal style */}
          <CollapsibleSection
            title={`SYSTEM_LOG [${logs.length}]`}
            isExpanded={expandedSections.logs}
            onToggle={() =>
              setExpandedSections((prev) => ({
                ...prev,
                logs: !prev.logs,
              }))
            }
            headerRight={
              <IconBadge icon={Activity} color="text-syntax-cyan" size="md" />
            }
            contentClassName="bg-slate-950 border-2 border-slate-800 rounded-lg p-3 md:p-4 max-h-48 overflow-y-auto font-mono text-xs space-y-1"
          >
            {logs.length === 0 ? (
              <div className="text-slate-600 text-center py-8">
                {"// no logs yet"}
              </div>
            ) : (
              logs.slice(0, 10).map((log, idx) => (
                <div
                  key={idx}
                  className={`${
                    log.type === "error"
                      ? "text-syntax-red"
                      : log.type === "success"
                        ? "text-syntax-green"
                        : log.type === "warning"
                          ? "text-syntax-yellow"
                          : "text-syntax-cyan"
                  }`}
                >
                  <span className="text-slate-600">
                    [{new Date(log.timestamp).toLocaleTimeString()}]
                  </span>{" "}
                  <span className={log.type === "error" ? "font-bold" : ""}>
                    {log.message}
                  </span>
                </div>
              ))
            )}
          </CollapsibleSection>

          {/* System Info Bar - Terminal style */}
          <div className="glass-card rounded-lg shadow-2xl p-3 md:p-4 border-t-2 border-syntax-blue/30">
            <div className="flex flex-col md:flex-row items-center justify-center gap-3 md:gap-6 text-xs font-mono text-slate-400">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-syntax-green rounded-full status-glow-green"></div>
                <span className="text-syntax-cyan">realtime_control</span>
                <span className="text-slate-600">=</span>
                <span className="text-syntax-green">true</span>
              </div>
              <div className="hidden md:block w-px h-6 bg-slate-700"></div>
              <div>
                <span className="text-syntax-orange">throttle</span>
                <span className="text-slate-600">:</span>{" "}
                <span className="text-syntax-yellow">{THROTTLE_DELAY}</span>
                <span className="text-slate-500">ms</span>
              </div>
              <div className="hidden md:block w-px h-6 bg-slate-700"></div>
              <div className="flex items-center gap-2">
                <span className="text-syntax-purple">map_visible</span>
                <span className="text-slate-600">:</span>{" "}
                <span className={showLocationMap ? "text-syntax-green" : "text-syntax-red"}>
                  {showLocationMap ? "true" : "false"}
                </span>
              </div>
            </div>
          </div>
            </>
          )}
        </div>
      </div>

      {/* Floating Performance Metrics */}
      <FloatingMetrics metrics={fleetResourceState.snapshots} socket={activeSocket} />
    </div>
  );
};

export default RoboRoverControl;
