import { expect, test } from "@playwright/test";

test.describe("rover power controls @power", () => {
  test("keeps the wake request pending until an authoritative result and exposes history inline", async ({ page }) => {
    await page.goto("http://127.0.0.1:4175?power-e2e=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("power-e2e-harness")).toBeVisible();
    await expect(page.getByText("active", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Wake for 2 min" }).click();
    await expect(page.getByTestId("power-e2e-harness").locator("output")).toHaveText("Power command emitted: power_wake");
    await expect(page.getByText("Request submitted. Waiting for authoritative state.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Set auto" })).toBeDisabled();
    await page.getByRole("button", { name: "Show 90-day history" }).click();
    await expect(page.getByRole("region", { name: "Power history" })).toBeVisible();
  });
});
