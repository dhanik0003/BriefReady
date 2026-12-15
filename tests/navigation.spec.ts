import { expect, test } from "@playwright/test";

test("the project entry point redirects signed-out visitors to Google sign-in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Analyze a request" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

test("the frontend proxies backend health while the old guest route is gone", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  expect(await health.json()).toMatchObject({ status: "ok" });
  expect((await request.get("/demo")).status()).toBe(404);
});

test("signed-in visitors can update their profile without leaving the page", async ({ page }) => {
  let name = "Reviewer";
  await page.route("**/api/profile", async route => {
    if (route.request().method() === "PATCH") {
      name = route.request().postDataJSON().name;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { name, email: "reviewer@example.org" } });
  });
  await page.goto("/");
  const open = page.getByRole("button", { name: "Open profile" });
  await open.click();
  const panel = page.getByRole("dialog", { name: "Profile" });
  await expect(panel.getByLabel("Display name")).toHaveValue("Reviewer");
  await panel.getByLabel("Display name").fill("New name");
  await panel.getByRole("button", { name: "Save profile" }).click();
  await expect(panel.getByRole("status")).toHaveText("Profile saved.");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await open.click();
  await expect(panel.getByLabel("Display name")).toHaveValue("New name");
  await expect(page).toHaveURL("/");
});
