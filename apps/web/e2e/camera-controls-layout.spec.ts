import { expect, test, type Page } from "@playwright/test";

const nodeProcess = globalThis["process"] as
  | { env?: Record<string, string | undefined> }
  | undefined;
const nodeEnv = nodeProcess?.["env"] ?? {};
// The control UI renders regardless of socket connection state, so this suite
// does not require a live backend — it validates layout only. Point it at any
// served build (vite preview defaults to 4173).
const APP_URL = nodeEnv["CAMERA_LAYOUT_APP_URL"] ?? "http://127.0.0.1:4173";

// Small phone viewport where the vertical control list overflows the camera area.
const SMALL_VIEWPORT = { width: 375, height: 667 };

async function openCameraPanel(page: Page): Promise<void> {
  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  // "show camera (feed)" toggle — visible while the panel is closed.
  await page.getByTestId("camera-feed-open").click();
  await expect(page.getByTestId("camera-controls-rail")).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("camera controls layout @camera-layout", () => {
  test("camera viewer keeps a minimum height on a small screen", async ({ page }) => {
    await page.setViewportSize(SMALL_VIEWPORT);
    await openCameraPanel(page);

    const viewer = page.getByTestId("camera-viewer");
    await expect(viewer).toBeVisible();
    const box = await viewer.boundingBox();
    expect(box).not.toBeNull();
    // min-h-[240px] on the smallest breakpoint — the feed must not collapse to 0.
    expect(box!.height).toBeGreaterThanOrEqual(240);
  });

  test("vertical controls rail scrolls so the last button is reachable", async ({ page }) => {
    await page.setViewportSize(SMALL_VIEWPORT);
    await openCameraPanel(page);

    const rail = page.getByTestId("camera-controls-rail");
    const fullscreen = page.getByTestId("camera-fullscreen-toggle");

    // Controls are expanded by default, so every button is present in the rail.
    await expect(page.getByTestId("camera-stream-toggle")).toBeVisible();

    // The rail content overflows the visible track => the rail is scrollable.
    const overflow = await rail.evaluate(
      (el) => (el as HTMLElement).scrollHeight - (el as HTMLElement).clientHeight,
    );
    expect(overflow).toBeGreaterThan(0);

    const railBox = await rail.boundingBox();
    expect(railBox).not.toBeNull();

    // Before scrolling, the fullscreen button (last in the list) sits below the
    // visible track and is clipped by the overflow container — i.e. unreachable.
    const before = await fullscreen.boundingBox();
    expect(before).not.toBeNull();
    expect(before!.y + before!.height).toBeGreaterThan(
      railBox!.y + railBox!.height + 1,
    );

    // Scroll the rail to the bottom.
    await rail.evaluate((el) => {
      (el as HTMLElement).scrollTop = (el as HTMLElement).scrollHeight;
    });

    // After scrolling, the fullscreen button is within the visible track — reachable.
    const after = await fullscreen.boundingBox();
    expect(after).not.toBeNull();
    expect(after!.y).toBeGreaterThanOrEqual(railBox!.y - 1);
    expect(after!.y + after!.height).toBeLessThanOrEqual(
      railBox!.y + railBox!.height + 1,
    );
  });
});
