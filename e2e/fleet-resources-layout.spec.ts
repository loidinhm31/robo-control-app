import { expect, test } from "@playwright/test";

const nodeProcess = globalThis["process"] as { env?: Record<string, string | undefined> } | undefined;
const appUrl = nodeProcess?.env?.["FLEET_RESOURCES_E2E_APP_URL"] ?? "http://127.0.0.1:4174";

test.describe("fleet resources layout @fleet-resources", () => {
  test("keeps the floating resource surface compact and readable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`${appUrl}?fleet-resources-e2e=1`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Restore FLEET RESOURCES" }).click();
    await expect(page.getByRole("heading", { name: "FLEET RESOURCES" })).toBeVisible();
    await expect(page.getByText("12.5%", { exact: true })).toBeVisible();
    await expect(page.getByText(/FPS:/)).toHaveCount(0);
    const panel = page.locator('[aria-label="Fleet resources"] > div');
    await expect(panel).toHaveCSS("position", "fixed");
    const initialBounds = await panel.boundingBox();
    if (!initialBounds) throw new Error("Fleet Resources panel has no bounds");
    expect(initialBounds.y + initialBounds.height).toBeLessThanOrEqual(667);
    expect(375 - initialBounds.x - initialBounds.width).toBeCloseTo(16, 0);
    expect(667 - initialBounds.y - initialBounds.height).toBeCloseTo(16, 0);

    await page.getByRole("button", { name: "Minimize FLEET RESOURCES" }).click();
    const initialRestoreButton = page.getByRole("button", { name: "Restore FLEET RESOURCES" });
    const initialRestoreBounds = await initialRestoreButton.boundingBox();
    if (!initialRestoreBounds) throw new Error("Fleet Resources launcher has no bounds");
    expect(375 - initialRestoreBounds.x - initialRestoreBounds.width).toBeCloseTo(16, 0);
    expect(667 - initialRestoreBounds.y - initialRestoreBounds.height).toBeCloseTo(16, 0);
    await initialRestoreButton.click();
    await expect(page.getByLabel("Target")).toHaveValue("rover:rover-a");
    const restoredBounds = await panel.boundingBox();
    if (!restoredBounds) throw new Error("Restored Fleet Resources panel has no bounds");
    expect(375 - restoredBounds.x - restoredBounds.width).toBeCloseTo(16, 0);
    expect(667 - restoredBounds.y - restoredBounds.height).toBeCloseTo(16, 0);

    const dragHandle = page.locator('[aria-label="Fleet resources"] .drag-handle');
    const handleBounds = await dragHandle.boundingBox();
    if (!handleBounds) throw new Error("Fleet Resources drag handle has no bounds");
    await page.mouse.move(handleBounds.x + 12, handleBounds.y + 12);
    await page.mouse.down();
    await page.mouse.move(handleBounds.x + 42, handleBounds.y + 12);
    await page.mouse.up();
    await expect.poll(async () => (await panel.boundingBox())?.x ?? -1).toBeGreaterThan(initialBounds.x + 10);

    await page.getByRole("button", { name: "Minimize FLEET RESOURCES" }).click();
    const restoreButton = page.getByRole("button", { name: "Restore FLEET RESOURCES" });
    await expect(restoreButton).toContainText("12.5%");
    await restoreButton.click();
    await expect(page.getByLabel("Target")).toHaveValue("rover:rover-a");

    await page.getByRole("button", { name: "Minimize FLEET RESOURCES" }).click();
    await expect(restoreButton).toBeVisible();
    const minimizedBounds = await restoreButton.boundingBox();
    if (!minimizedBounds) throw new Error("Fleet Resources launcher has no bounds");
    await page.mouse.move(minimizedBounds.x + 12, minimizedBounds.y + 12);
    await page.mouse.down();
    await page.mouse.move(minimizedBounds.x + 36, minimizedBounds.y + 12);
    await page.mouse.up();
    await expect(restoreButton).toBeVisible();
    await restoreButton.focus();
    await page.keyboard.press("Space");
    await expect(page.getByLabel("Target")).toHaveValue("rover:rover-a");

    const overflow = await page.locator("body").evaluate((body) => body.scrollWidth - body.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("keeps the minimized launcher reachable after dragging to either edge", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto(`${appUrl}?fleet-resources-e2e=1`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Restore FLEET RESOURCES" }).click();

    for (const targetX of [-10_000, 10_000]) {
      const dragHandle = page.locator('[aria-label="Fleet resources"] .drag-handle');
      const handleBounds = await dragHandle.boundingBox();
      if (!handleBounds) throw new Error("Fleet Resources drag handle has no bounds");
      await page.mouse.move(handleBounds.x + 12, handleBounds.y + 12);
      await page.mouse.down();
      await page.mouse.move(targetX, handleBounds.y + 12);
      await page.mouse.up();

      await page.getByRole("button", { name: "Minimize FLEET RESOURCES" }).click();
      const restoreButton = page.getByRole("button", { name: "Restore FLEET RESOURCES" });
      await expect(restoreButton).toBeVisible();
      await restoreButton.click();
      await expect(page.getByLabel("Target")).toHaveValue("rover:rover-a");
    }
  });
});
