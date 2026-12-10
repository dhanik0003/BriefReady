import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { database } from "../lib/db";
import { clientRequest } from "./analysis.fixture";

const origin = new URL(process.env.BRIEFREADY_TEST_ORIGIN ?? "http://localhost:3000").origin;
if (process.env.BRIEFREADY_TEST_DATABASE !== "disposable" || !["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) {
  throw new Error("Use a local app connected to a disposable Neon branch and set BRIEFREADY_TEST_DATABASE=disposable.");
}
const db = database();

async function account() {
  const token = randomBytes(32).toString("base64url");
  const user = await db.user.create({
    data: { email: `integration-${randomUUID()}@example.invalid`, sessions: { create: { sessionToken: token, expires: new Date(Date.now() + 3600000) } } },
    select: { id: true },
  });
  return { ...user, cookie: `authjs.session-token=${token}` };
}

async function request(path: string, expected: number, method = "GET", cookie?: string, data?: unknown, from = origin) {
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: { origin: from, ...(cookie ? { cookie } : {}), ...(data === undefined ? {} : { "content-type": "application/json" }) },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: "manual",
  });
  assert.equal(response.status, expected, `${method} ${path.replace(/\/share\/[^/]+$/, "/share/[token]")}`);
  return response;
}

const users: { id: string; cookie: string }[] = [];
try {
  users.push(await account());
  users.push(await account());
  const [owner, outsider] = users;
  await request("/api/projects", 401);
  await request("/api/projects", 403, "POST", owner.cookie, clientRequest, "https://invalid.example");
  const project = await (await request("/api/projects", 201, "POST", owner.cookie, clientRequest)).json();
  const path = `/api/projects/${project.id}`;
  await request(path, 404, "GET", outsider.cookie);
  await request(path, 404, "PATCH", outsider.cookie, { title: "Unauthorized" });
  await request(path, 404, "DELETE", outsider.cookie);
  await request(`${path}/analyze`, 201, "POST", owner.cookie);
  const initial = await (await request(path, 200, "GET", owner.cookie)).json();
  const question = initial.analysis.snapshot.questions[0];
  const updates = await Promise.all([1, 2].map(index => fetch(`${origin}${path}/refine`, {
    method: "POST", headers: { origin, cookie: owner.cookie, "content-type": "application/json" },
    body: JSON.stringify({ version: 1, answers: [{ questionId: question.id, action: "answer", answer: `Agreed project detail ${index}` }] }),
  })));
  assert.deepEqual(updates.map(response => response.status).sort(), [201, 409]);
  const updated = await (await request(path, 200, "GET", owner.cookie)).json();
  assert.equal(updated.project.version, 2);
  assert.equal(updated.history.length, 2);
  assert.equal(updated.analysis.snapshot.questions.find((row: {id: string}) => row.id === question.id).answers.length, 1);
  await request(`${path}/history?version=1`, 200, "GET", owner.cookie);
  await request(`${path}/history?version=1`, 404, "GET", outsider.cookie);
  await request(`${path}/refine`, 201, "POST", owner.cookie, { version: 2, approve: true });
  const share = await (await request(`${path}/share`, 201, "POST", owner.cookie, { version: 3, confirmed: true })).json();
  const html = await (await request(share.path, 200)).text();
  assert.doesNotMatch(html, /Original client request|Activity history/);
  const detail = await (await request(path, 200, "GET", owner.cookie)).json();
  await request(`${path}/share/${detail.shares[0].id}`, 404, "DELETE", outsider.cookie);
  await request(`${path}/share/${detail.shares[0].id}`, 200, "DELETE", owner.cookie);
  await request(share.path, 404);
  await request(path, 200, "DELETE", owner.cookie);
  await request(path, 404, "GET", owner.cookie);
  console.log("Persistence, concurrency, owner isolation, CSRF, sharing and deletion passed.");
} finally {
  await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } });
  await db.$disconnect();
}
