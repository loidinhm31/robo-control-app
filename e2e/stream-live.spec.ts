import { expect, test, type Locator, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import type { EntityMediaState, ServerToClientEvents } from "../src/shared/types";
import {
  openLiveApp,
  PASSWORD,
  seedLiveAuthOnce,
  SOCKET_URL,
  USERNAME,
} from "./helpers/live-session";

interface MediaObserver {
  waitForMediaState: (
    predicate: (state: EntityMediaState) => boolean,
    description: string,
    timeoutMs?: number,
  ) => Promise<EntityMediaState>;
  close: () => void;
}

async function createMediaObserver(): Promise<MediaObserver> {
  const socket: Socket<ServerToClientEvents> = io(SOCKET_URL, {
    transports: ["websocket", "polling"],
    auth: { username: USERNAME, password: PASSWORD },
  });

  const history: EntityMediaState[] = [];
  let nextIndex = 0;
  let authenticated = false;

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error("observer socket did not authenticate within 15s"));
    }, 15_000);

    socket.on("auth_error", (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(new Error(`observer auth error: ${err.reason}`));
    });

    socket.on("connect_error", (err) => {
      clearTimeout(timer);
      socket.disconnect();
      reject(new Error(`observer connect error: ${err.message}`));
    });

    socket.on("auth_token", () => {
      authenticated = true;
      clearTimeout(timer);
      resolve();
    });

    socket.on("media_state", (state) => {
      history.push(state);
    });
  });

  if (!authenticated) {
    socket.disconnect();
    throw new Error("observer socket failed to authenticate");
  }

  return {
    async waitForMediaState(predicate, description, timeoutMs = 15_000) {
      let matched: EntityMediaState | undefined;
      await expect
        .poll(
          () => {
            for (let i = nextIndex; i < history.length; i += 1) {
              if (predicate(history[i])) {
                matched = history[i];
                nextIndex = i + 1;
                return true;
              }
            }
            return false;
          },
          { timeout: timeoutMs, message: `expected backend media_state: ${description}` },
        )
        .toBe(true);
      return matched!;
    },
    close() {
      socket.disconnect();
    },
  };
}

async function openLiveCamera(page: Page) {
  await openLiveApp(page);
  await page.getByTestId("camera-feed-open").click();
  await expect(page.getByTestId("camera-stream-toggle")).toBeEnabled();
}

async function expandTranscriptionPanel(page: Page) {
  const restoreButton = page.getByRole("button", {
    name: "Restore Fleet Speech Transcription",
  });
  if (await restoreButton.isVisible()) {
    await restoreButton.click();
  }
  await expect(page.getByRole("button", { name: "Rover audio Start" })).toBeVisible();
}

async function startStream(page: Page) {
  await expect(page.getByTestId("camera-stream-toggle")).toHaveAttribute("title", "Start Stream");
  await page.getByTestId("camera-stream-toggle").click();
  await expect(page.getByTestId("stream-stats-panel")).toBeVisible({ timeout: 30_000 });
}

async function startAudio(page: Page) {
  const audioToggle = page.getByTestId("audio-power-toggle");
  await expect(audioToggle).toBeEnabled({ timeout: 30_000 });
  await audioToggle.click();
  await expect(audioToggle).toHaveAttribute("aria-label", "Turn audio off", {
    timeout: 10_000,
  });
}

async function readMetric(locator: Locator) {
  const text = (await locator.textContent()) ?? "";
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) {
    throw new Error(`failed to parse metric from "${text}"`);
  }

  return Number(match[0]);
}

async function waitForMetricAbove(locator: Locator, minimum: number, timeout = 60_000) {
  await expect
    .poll(() => readMetric(locator), { timeout, message: `expected metric > ${minimum}` })
    .toBeGreaterThan(minimum);
}

async function waitForMetricIncrease(locator: Locator, baseline: number, message: string, timeout = 15_000) {
  await expect
    .poll(() => readMetric(locator), { timeout, message })
    .toBeGreaterThan(baseline);
}

async function expectVideoFlow(page: Page, baselineFrames?: number) {
  const videoFrames = page.getByTestId("camera-video-frames");
  const base = baselineFrames ?? (await readMetric(videoFrames));
  await waitForMetricIncrease(videoFrames, base, "expected fresh video frames to arrive");
  await waitForMetricAbove(page.getByTestId("camera-video-fps"), 0);
  await waitForMetricAbove(page.getByTestId("camera-video-bitrate"), 0);
}

async function waitForStableZero(locator: Locator, stableMs = 3_000, timeout = 15_000) {
  const startedAt = Date.now();
  let zeroSince: number | null = null;

  while (Date.now() - startedAt < timeout) {
    const value = await readMetric(locator);

    if (value === 0) {
      zeroSince ??= Date.now();
      if (Date.now() - zeroSince >= stableMs) {
        return;
      }
    } else {
      zeroSince = null;
    }

    await locator.page().waitForTimeout(250);
  }

  throw new Error(`metric did not remain at zero for ${stableMs}ms within ${timeout}ms`);
}

test.describe("live stream controls @stream-live", () => {
  test.describe.configure({ mode: "serial", timeout: 60_000 });
  test.beforeEach(async ({ page }) => {
    await seedLiveAuthOnce(page);
  });

  test("camera and transcription share one microphone request alongside live video", async ({ page }) => {
    const observer = await createMediaObserver();
    try {
      await openLiveCamera(page);
      await expect(page.getByTestId("stream-stats-panel")).toBeHidden();
      await expandTranscriptionPanel(page);
      await page.getByRole("button", { name: "Rover audio Start" }).click();

      await expect(page.getByTestId("audio-power-toggle")).toHaveAccessibleName("Turn audio off");
      await expect(page.getByTestId("camera-audio-state")).toHaveText("running");
      await observer.waitForMediaState(
        (state) => state.audio_enabled === true,
        "audio_enabled=true after Rover audio Start",
      );

      const audioFrames = page.getByTestId("camera-audio-frames");
      const audioScheduled = page.getByTestId("camera-audio-scheduled");
      await waitForMetricAbove(audioFrames, 0);
      await waitForMetricAbove(audioScheduled, 0);
      const framesAtStart = await readMetric(audioFrames);
      const scheduledAtStart = await readMetric(audioScheduled);
      await waitForMetricIncrease(audioFrames, framesAtStart, "expected audio frames delta");
      await waitForMetricIncrease(audioScheduled, scheduledAtStart, "expected scheduled audio delta");

      await startStream(page);
      await observer.waitForMediaState(
        (state) => state.camera_enabled && state.stream_enabled && state.audio_enabled,
        "camera_enabled=true, stream_enabled=true, audio_enabled=true",
      );
      await expectVideoFlow(page, 0);

      const videoFramesBeforeAudioStop = await readMetric(page.getByTestId("camera-video-frames"));
      await page.getByTestId("audio-power-toggle").click();
      await observer.waitForMediaState(
        (state) => state.audio_enabled === false && state.camera_enabled && state.stream_enabled,
        "audio_enabled=false while video stays enabled on backend",
      );
      await expect(page.getByRole("button", { name: "Rover audio Start" })).toBeVisible();
      await expect(page.getByTestId("audio-power-toggle")).toHaveAccessibleName("Turn audio on");
      await expect(page.getByTestId("camera-audio-frames")).toHaveText("0 frames");
      await expectVideoFlow(page, videoFramesBeforeAudioStop);
    } finally {
      observer.close();
    }
  });

  test("camera off drives video stats to zero while audio keeps moving", async ({ page }) => {
    const observer = await createMediaObserver();
    try {
      await openLiveCamera(page);
      await startAudio(page);
      await startStream(page);
      await observer.waitForMediaState(
        (state) => state.camera_enabled && state.stream_enabled && state.audio_enabled,
        "all media active before camera off",
      );

      const audioFrames = page.getByTestId("camera-audio-frames");
      const audioScheduled = page.getByTestId("camera-audio-scheduled");
      const videoFrames = page.getByTestId("camera-video-frames");
      const videoFps = page.getByTestId("camera-video-fps");
      const videoBitrate = page.getByTestId("camera-video-bitrate");

      await waitForMetricAbove(audioFrames, 0);
      await waitForMetricAbove(audioScheduled, 0);
      await expectVideoFlow(page, 0);

      await page.getByTestId("camera-power-toggle").click();
      await observer.waitForMediaState(
        (state) => !state.camera_enabled && !state.stream_enabled && state.audio_enabled,
        "camera_enabled=false, stream_enabled=false while audio_enabled=true on backend",
      );

      await expect(page.getByTestId("camera-power-toggle")).toHaveAccessibleName("Turn camera on");
      await waitForStableZero(videoFps);
      await waitForStableZero(videoBitrate);

      const audioFramesAfterCameraOff = await readMetric(audioFrames);
      const audioScheduledAfterCameraOff = await readMetric(audioScheduled);
      await waitForMetricIncrease(
        audioFrames,
        audioFramesAfterCameraOff,
        "expected audio frames to continue increasing after camera off",
      );
      await waitForMetricIncrease(
        audioScheduled,
        audioScheduledAfterCameraOff,
        "expected audio scheduled count to continue increasing after camera off",
      );

      const videoFramesBeforeRestart = await readMetric(videoFrames);
      await startStream(page);
      await observer.waitForMediaState(
        (state) => state.camera_enabled && state.stream_enabled && state.audio_enabled,
        "camera_enabled=true and stream_enabled=true after stream restart",
      );
      await expectVideoFlow(page, videoFramesBeforeRestart);
    } finally {
      observer.close();
    }
  });

  test("camera off and audio state persist across page reload", async ({ page }) => {
    await openLiveCamera(page);
    await startStream(page);
    await startAudio(page);

    await expect(page.getByTestId("camera-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn camera off",
    );
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio off",
    );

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
    await expect(page.getByTestId("camera-video-bitrate")).toHaveText("0 kbps");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("camera-feed-open").click();
    await expect(page.getByTestId("camera-stream-toggle")).toBeVisible({ timeout: 30_000 });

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
      { timeout: 15_000 },
    );

    await page.getByTestId("audio-power-toggle").click();
    await expect(page.getByTestId("audio-power-toggle")).toHaveAttribute(
      "aria-label",
      "Turn audio on",
    );

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("[ONLINE]")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("camera-feed-open").click();
    await expect(page.getByTestId("camera-stream-toggle")).toBeVisible({ timeout: 30_000 });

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
  });
});
