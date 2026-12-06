import { expect, test } from "@playwright/test";

const nodeProcess = globalThis["process"] as { env?: Record<string, string | undefined> } | undefined;
const appUrl = nodeProcess?.env?.["FLEET_RESOURCES_E2E_APP_URL"] ?? "http://127.0.0.1:4174";

test.describe("fleet resources lifecycle @fleet-resources-lifecycle", () => {
  test("waits for authoritative lifecycle status before showing a node as quiesced", async ({ page }) => {
    await page.goto(`${appUrl}?fleet-resources-e2e=1`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("fleet-resources-e2e-harness")).toBeVisible();
    await page.getByRole("button", { name: "Restore FLEET RESOURCES" }).click();

    const node = page.getByTestId("resource-node-audio-capture");
    await expect(page.getByText("12.5%", { exact: true })).toBeVisible();
    await expect(node).toContainText("CPU 4.5%");
    await expect(node).toContainText("Desired: Running");

    await page.getByRole("button", { name: "Pause audio-capture" }).click();
    await expect(page.getByRole("status")).toHaveText("Lifecycle command emitted: quiesced");
    await expect(node).toContainText("Quiescing…");
    await expect(node).toContainText("Desired: Running");
    await expect(node).not.toContainText("Desired: Paused");

    await page.getByRole("button", { name: "Deliver authoritative Quiesced status" }).click();
    await expect(node).toContainText("quiesced");
    await expect(node).toContainText("Desired: Paused");
    await expect(node).toContainText("Effective: quiesced");
    await expect(page.getByRole("button", { name: "Resume audio-capture" })).toBeVisible();
  });
});
