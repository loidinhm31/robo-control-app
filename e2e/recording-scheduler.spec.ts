import { expect, test, type Page } from "@playwright/test";

const nodeProcess = globalThis["process"] as { env?: Record<string, string | undefined> } | undefined;
const APP_URL = nodeProcess?.env?.["RECORDING_E2E_APP_URL"] ?? "http://127.0.0.1:4173";
async function openScheduler(page: Page): Promise<void> { await page.goto(`${APP_URL}?recording-scheduler-e2e=1`, { waitUntil: "domcontentloaded" }); await expect(page.getByTestId("recording-scheduler-page")).toBeVisible(); }

test.describe("recording scheduler @recording", () => {
  test("creates an accessible weekly schedule through the fake socket", async ({ page }) => {
    await openScheduler(page);
    await page.getByTestId("recording-schedule-create").click();
    await page.getByTestId("recording-schedule-title").fill("Night patrol");
    await page.getByTestId("recording-schedule-recurrence-weekly").check();
    await page.getByTestId("recording-schedule-weekday-monday").check();
    await page.getByTestId("recording-schedule-directory").fill("schedules/night-patrol");
    await page.getByRole("button", { name: "CREATE" }).click();
    await expect(page.getByText("Night patrol", { exact: true })).toBeVisible();
  });

  test("fits the scheduler editor on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openScheduler(page);
    await page.getByTestId("recording-schedule-create").click();
    expect(await page.locator("body").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("recording-schedule-directory")).toBeVisible();
  });

  test("keeps scheduler controls usable with a keyboard", async ({ page }) => {
    await openScheduler(page);
    await page.getByTestId("recording-schedule-create").focus();
    await page.keyboard.press("Enter");
    const monday = page.getByTestId("recording-schedule-weekday-monday");
    await page.getByTestId("recording-schedule-recurrence-weekly").check();
    await monday.focus();
    await page.keyboard.press("Space");
    await expect(monday).toBeChecked();
  });

  test("updates enablement, edits, and deletes through authoritative results", async ({ page }) => {
    await openScheduler(page);
    const id = "550e8400-e29b-41d4-a716-446655440000";
    await page.getByTestId(`recording-schedule-enabled-${id}`).click();
    await expect(page.getByText("DISABLED", { exact: true })).toBeVisible();
    await page.getByTestId(`recording-schedule-edit-${id}`).click();
    await page.getByTestId("recording-schedule-title").fill("Updated patrol");
    await page.getByRole("button", { name: "SAVE" }).click();
    await expect(page.getByText("Updated patrol", { exact: true })).toBeVisible();
    await page.getByTestId(`recording-schedule-delete-${id}`).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("button", { name: "Delete schedule" }).click();
    await expect(page.getByTestId("recording-schedule-empty")).toBeVisible();
  });
});
