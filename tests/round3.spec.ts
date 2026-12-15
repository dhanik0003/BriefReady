import { test, expect } from "@playwright/test";
import { randomUUID, randomBytes } from "node:crypto";
import { database } from "../backend/lib/db";

test("owner and client can revise, approve, compare and preview tasks", async ({
  browser,
  baseURL,
}) => {
  test.skip(
    process.env.BRIEFREADY_TEST_DATABASE !== "disposable" ||
      !process.env.DATABASE_URL,
    "Run with an isolated migrated database and Gemini configured.",
  );
  test.setTimeout(150000);
  const db = database();
  const users: string[] = [];
  async function login() {
    const email = randomUUID() + "@example.org",
      sessionToken = randomBytes(32).toString("hex");
    const u = await db.user.create({
      data: {
        email,
        emailVerified: new Date(),
        sessions: {
          create: { sessionToken, expires: new Date(Date.now() + 360000) },
        },
      },
    });
    users.push(u.id);
    const context = await browser.newContext({ baseURL });
    await context.addCookies([
      { url: baseURL!, name: "authjs.session-token", value: sessionToken },
    ]);
    const page = await context.newPage();
    page.on("dialog", (dialog) => void dialog.accept());
    return { page, email };
  }
  try {
    const { page: owner } = await login(),
      { page: client, email } = await login();
    await owner.goto("/projects");
    await owner.getByLabel("Project title").fill("Campus review");
    await owner
      .getByLabel("Original client request")
      .fill(
        "Students can browse public campus events. Organizers must export registrations as a CSV. Registration rules are to be decided.",
      );
    await owner.getByRole("button", { name: "Save project" }).click();
    await owner.getByRole("button", { name: "Analyze request" }).click();
    const open = async () =>
      owner
        .getByRole("button", { name: "Client review", exact: true })
        .click({ timeout: 60000 });
    await open();
    await owner.getByLabel("Client name").fill("Organizer");
    await owner.getByLabel("Google email").fill(email);
    await owner.getByRole("button", { name: "Create invitation" }).click();
    await client.goto(await owner.getByLabel("Private link").inputValue());
    await client.getByRole("button", { name: "Accept invitation" }).click();
    await client
      .locator('input[name="answer"]')
      .first()
      .fill("University students");
    await client.getByRole("button", { name: "Submit answer" }).first().click();
    await expect(client.getByText(/University students/).first()).toBeVisible();
    await owner.getByText("Refresh decisions").click();
    await owner.getByText("Incorporate in new draft").first().click();
    await owner.getByText("Request review of v2").click();
    await expect(owner.getByText(/v2 · Awaiting review/)).toBeVisible();
    await client.reload();
    await client.getByLabel("Decision for version 2").selectOption("APPROVED");
    await client.getByText("Record decision").click();
    await expect(client.getByText(/Organizer · APPROVED/)).toBeVisible();
    await owner.getByText("Refresh decisions").click();
    await expect(owner.getByText(/Client approved/)).toBeVisible();
    await owner.getByRole("button", { name: "GitHub tasks" }).click();
    await owner.getByText("Select first batch").click();
    await expect(owner.getByText("Editable issue draft").first()).toBeVisible();
    await expect(owner.getByText("Export history")).toBeVisible();
    await owner.getByRole("button", { name: "Scope changes" }).click();
    await owner
      .getByLabel("New client message")
      .fill("Add QR attendance tracking at the venue.");
    await owner.getByText("Compare against v2").click();
    await owner
      .getByRole("button", { name: "ACCEPT", exact: true })
      .first()
      .click({ timeout: 60000 });
    await owner.getByText("Preview accepted changes").click();
    await owner.getByText("Create revised brief").click();
    await expect(owner.getByText(/Version 3 · Owner draft/)).toBeVisible();
  } finally {
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
