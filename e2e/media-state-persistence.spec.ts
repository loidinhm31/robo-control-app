import { expect, test, type Page } from "@playwright/test";

const nodeProcess = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process;
const nodeEnv = nodeProcess?.env ?? {};
const APP_URL = nodeEnv["CAMERA_LAYOUT_APP_URL"] ?? "http://127.0.0.1:4173";
const ENTITY_ID = "rover-a";
const MEDIA_STATE_KEY = `robo-fleet-media-state:${ENTITY_ID}`;
const STUB_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjQxMDI0NDQ4MDB9.stub";

interface EmittedSocketEvent {
  event: string;
  payload: unknown;
}

interface StubServerMediaState {
  camera_enabled: boolean;
  stream_enabled: boolean;
  audio_enabled: boolean;
}

function encodeSocketIoEvent(event: string, payload: unknown): string {
  return `42${JSON.stringify([event, payload])}`;
}

async function seedStubSocketAuthOnce(page: Page): Promise<void> {
  await page.addInitScript(
    ({ socketUrl }) => {
      if (!sessionStorage.getItem("__e2e_media_seeded__")) {
        localStorage.clear();
        sessionStorage.clear();
        sessionStorage.setItem("__e2e_media_seeded__", "1");
        localStorage.setItem("robo-fleet-server-url", socketUrl);
        localStorage.setItem(
          "robo-fleet-auth",
          JSON.stringify({ username: "admin", password: "password" }),
        );
      }
    },
    { socketUrl: APP_URL },
  );
}

async function installSocketIoStub(
  page: Page,
  initialServerState: StubServerMediaState,
): Promise<{ emittedEvents: EmittedSocketEvent[] }> {
  const emittedEvents: EmittedSocketEvent[] = [];
  const serverState: StubServerMediaState = { ...initialServerState };

  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    ws.send(
      `0${JSON.stringify({
        sid: "stub-eio-sid",
        upgrades: [],
        pingInterval: 25_000,
        pingTimeout: 20_000,
        maxPayload: 1_000_000,
      })}`,
    );

    ws.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString("utf8");
      if (text === "2") {
        ws.send("3");
        return;
      }
      if (text.startsWith("40")) {
        ws.send(`40${JSON.stringify({ sid: "stub-sio-sid" })}`);
        ws.send(encodeSocketIoEvent("auth_token", { token: STUB_JWT }));
        ws.send(
          encodeSocketIoEvent("fleet_status", {
            selected_entity: ENTITY_ID,
            fleet_roster: [ENTITY_ID],
            timestamp: Date.now(),
          }),
        );
        ws.send(
          encodeSocketIoEvent("media_state", {
            entity_id: ENTITY_ID,
            camera_enabled: serverState.camera_enabled,
            stream_enabled: serverState.stream_enabled,
            audio_enabled: serverState.audio_enabled,
            updated_at_ms: Date.now(),
          }),
        );
        return;
      }
      if (!text.startsWith("42")) {
        return;
      }

      try {
        const parsed = JSON.parse(text.slice(2)) as [string, unknown];
        const [event, payload] = parsed;
        emittedEvents.push({ event, payload });

        if (event === "camera_control" && payload && typeof payload === "object") {
          const command = (payload as { command?: string }).command;
          if (command === "start") {
            serverState.camera_enabled = true;
          } else if (command === "stop") {
            serverState.camera_enabled = false;
            serverState.stream_enabled = false;
          }
        } else if (event === "stream_control" && payload && typeof payload === "object") {
          const command = (payload as { command?: string }).command;
          serverState.stream_enabled = command === "start";
          if (serverState.stream_enabled) {
            serverState.camera_enabled = true;
          }
        } else if (event === "audio_control" && payload && typeof payload === "object") {
          const command = (payload as { command?: string }).command;
          serverState.audio_enabled = command === "start";
        }
        if (event === "camera_control" || event === "stream_control" || event === "audio_control") {
          ws.send(
            encodeSocketIoEvent("media_state", {
              entity_id: ENTITY_ID,
              camera_enabled: serverState.camera_enabled,
              stream_enabled: serverState.stream_enabled,
              audio_enabled: serverState.audio_enabled,
              updated_at_ms: Date.now(),
            }),
          );
        }
      } catch {
        // Ignore malformed non-event frames in stub.
      }
    });
  });

  return { emittedEvents };
}

async function openCameraFeed(page: Page): Promise<void> {
  await page.getByTestId("camera-feed-open").click();
  await expect(page.getByTestId("camera-controls-rail")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("camera-stream-toggle")).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("media state persistence @camera-layout", () => {
  test("opening the app and camera feed defaults to opt-in OFF without auto-starting stream or audio", async ({
    page,
  }) => {
    await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
    await openCameraFeed(page);

    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );
    await expect(page.getByTestId("camera-stream-toggle")).toHaveAttribute(
      "title",
      "Start Stream",
    );
  });

  test("camera off and audio state persist across page reload without auto-starting stream", async ({
    page,
  }) => {
    await seedStubSocketAuthOnce(page);
    const { emittedEvents } = await installSocketIoStub(page, {
      camera_enabled: false,
      stream_enabled: false,
      audio_enabled: false,
    });

    await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 15_000 });
    await openCameraFeed(page);

    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );
    expect(emittedEvents.some((item) => item.event === "stream_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "camera_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "audio_control")).toBe(false);

    // Enable stream + audio explicitly.
    await page.getByTestId("camera-stream-toggle").click();
    await expect(page.getByTestId("stream-stats-panel")).toBeVisible();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera off",
    );

    const audioToggle = page.getByTestId("audio-power-toggle");
    await expect(audioToggle).toBeEnabled();
    await audioToggle.click();
    await expect(audioToggle).toHaveAttribute("aria-label", "Turn audio off");

    // Turn camera OFF while keeping audio ON.
    await page.getByTestId("camera-power-toggle").click();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("camera-stream-toggle")).toHaveAttribute(
      "title",
      "Start Stream",
    );
    await expect(page.getByTestId("camera-video-fps")).toHaveText("0.0 fps");
    await expect(page.getByTestId("camera-video-frames")).toHaveText("0 frames");
    await expect(audioToggle).toHaveAttribute("aria-label", "Turn audio off");

    const storedBeforeReload = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
      MEDIA_STATE_KEY,
    );
    expect(storedBeforeReload).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: true,
    });

    // Reload: camera & stream must stay OFF; audio stays ON.
    emittedEvents.length = 0;
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 15_000 });
    await openCameraFeed(page);

    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("camera-stream-toggle")).toHaveAttribute(
      "title",
      "Start Stream",
    );
    await expect(page.getByTestId("camera-video-fps")).toHaveText("0.0 fps");
    await expect(page.getByTestId("camera-video-frames")).toHaveText("0 frames");
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio off",
      { timeout: 10_000 },
    );
    expect(emittedEvents.some((item) => item.event === "stream_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "camera_control")).toBe(false);
    expect(emittedEvents).toContainEqual({
      event: "audio_control",
      payload: { command: "start" },
    });

    // Turn audio OFF, reload again, and confirm both remain OFF.
    await page.getByTestId("audio-power-toggle").click();
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );

    emittedEvents.length = 0;
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 15_000 });
    await openCameraFeed(page);

    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("camera-stream-toggle")).toHaveAttribute(
      "title",
      "Start Stream",
    );
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );
    expect(emittedEvents.some((item) => item.event === "stream_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "camera_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "audio_control")).toBe(false);
  });

  test("persisted OFF state in localStorage survives reload even when server media_state reports active", async ({
    page,
  }) => {
    await seedStubSocketAuthOnce(page);
    await page.addInitScript((key) => {
      if (!sessionStorage.getItem("__e2e_off_seeded__")) {
        sessionStorage.setItem("__e2e_off_seeded__", "1");
        localStorage.setItem(
          key,
          JSON.stringify({
            cameraEnabled: false,
            streamEnabled: false,
            audioEnabled: false,
          }),
        );
      }
    }, MEDIA_STATE_KEY);

    const { emittedEvents } = await installSocketIoStub(page, {
      camera_enabled: true,
      stream_enabled: true,
      audio_enabled: true,
    });

    await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 15_000 });
    await openCameraFeed(page);

    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 15_000 });
    await openCameraFeed(page);

    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();
    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera on",
    );
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );
    expect(emittedEvents.some((item) => item.event === "stream_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "camera_control")).toBe(false);
    expect(emittedEvents.some((item) => item.event === "audio_control")).toBe(false);

    const persistedAfterReload = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
      MEDIA_STATE_KEY,
    );
    expect(persistedAfterReload).toEqual({
      cameraEnabled: false,
      streamEnabled: false,
      audioEnabled: false,
    });
  });
});
