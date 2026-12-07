import { expect, test, type Locator, type Page } from "@playwright/test";
import { openLiveApp, seedLiveAuthOnce } from "./helpers/live-session";

async function openLiveCamera(page: Page) {
  await openLiveApp(page);
  await page.getByTestId("camera-feed-open").click();
  await expect(page.getByTestId("camera-stream-toggle")).toBeVisible({ timeout: 30_000 });
}

async function startStream(page: Page) {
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

async function ensureVideoFlow(page: Page) {
  const videoFps = page.getByTestId("camera-video-fps");
  const videoBitrate = page.getByTestId("camera-video-bitrate");

  try {
    await waitForMetricAbove(videoFps, 0, 15_000);
    await waitForMetricAbove(videoBitrate, 0, 15_000);
    return;
  } catch {
    await page.getByTestId("camera-power-toggle").click();
    await page.waitForTimeout(1_500);
    await page.getByTestId("camera-power-toggle").click();
    await page.waitForTimeout(1_500);
  }

  await waitForMetricAbove(videoFps, 0, 45_000);
  await waitForMetricAbove(videoBitrate, 0, 45_000);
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
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    await seedLiveAuthOnce(page);
  });

  test("audio + video stream reaches live stats", async ({ page }) => {
    await openLiveCamera(page);
    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();

    await startStream(page);
    await startAudio(page);

    await waitForMetricAbove(page.getByTestId("camera-audio-frames"), 0);
    await ensureVideoFlow(page);
  });

  test("camera off drives video stats to zero while audio keeps moving", async ({ page }) => {
    await openLiveCamera(page);
    await startStream(page);
    await startAudio(page);

    const audioFrames = page.getByTestId("camera-audio-frames");
    const videoFps = page.getByTestId("camera-video-fps");
    const videoBitrate = page.getByTestId("camera-video-bitrate");

    await waitForMetricAbove(audioFrames, 0);
    await ensureVideoFlow(page);

    const audioFramesBeforeCameraOff = await readMetric(audioFrames);
    await page.getByTestId("camera-power-toggle").click();

    await waitForStableZero(videoFps);
    await waitForStableZero(videoBitrate);

    await expect
      .poll(() => readMetric(audioFrames), {
        timeout: 10_000,
        message: "expected audio frames to continue increasing after camera off",
      })
      .toBeGreaterThan(audioFramesBeforeCameraOff);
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
    await expect(page.getByTestId("stream-stats-panel")).toBeHidden();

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
