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
