import { expect, test, type Page } from "@playwright/test";

const nodeProcess = globalThis["process"] as { env?: Record<string, string | undefined> } | undefined;
const APP_URL = nodeProcess?.env?.["RECORDING_E2E_APP_URL"] ?? "http://127.0.0.1:4173";

async function openRecordingPage(page: Page): Promise<void> {
  await page.goto(`${APP_URL}?recording-e2e=1`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("media-recording-page")).toBeVisible();
  await expect(page.getByText("rover-a", { exact: true }).last()).toBeVisible();
}

test.describe("recording control @recording", () => {
  test("keeps concurrent rover sessions independent and serves finalized clips", async ({ page }) => {
    await openRecordingPage(page);
    await expect(page.getByText("[RECORDING]", { exact: true })).toHaveCount(1);
    await expect(page.getByText("rover-b/clip.mp4", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "START RECORDING" }).first().click();
    await expect(page.getByRole("button", { name: "STOP RECORDING" })).toHaveCount(2);
    await page.getByRole("button", { name: "Select recording rover-a/clip.mp4" }).click();
    await expect(page.getByRole("button", { name: /REQUEST PLAYBACK|REFRESH TICKET/ })).toBeVisible();
  });

  test("requires confirmation before deleting a finalized clip", async ({ page }) => {
    await openRecordingPage(page);
    await page.getByRole("button", { name: "Delete recording rover-a/clip.mp4" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(page.getByText("Delete rover-a/clip.mp4 permanently? This cannot be undone.")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete recording rover-a/clip.mp4" })).toBeFocused();
    await expect(page.getByText("rover-a/clip.mp4", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Delete recording rover-a/clip.mp4" }).click();
    await page.getByRole("button", { name: "Delete permanently" }).click();
    await expect(page.getByText("rover-a/clip.mp4", { exact: true })).toHaveCount(0);
  });

  test("fits the recording workflow on a mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openRecordingPage(page);
    const overflow = await page.locator("body").evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.getByRole("textbox", { name: "Relative recording output subfolder" })).toBeVisible();
    await expect(page.getByRole("button", { name: "START RECORDING" }).first()).toBeVisible();
  });
});
