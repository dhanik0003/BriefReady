// This suite requires a migrated, disposable PostgreSQL database. External calls are intercepted.
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { database } from "./db";
import { clientAction, manage, reviews, members } from "./collaboration";
import { normalizeAnalysis } from "./analysis";
import { clientRequest, providerOutput } from "./analysis.fixture";
import {
  saveVersion,
  createShare,
  publicBrief,
  revokeShare,
  ownedProject,
} from "./projects";
import { approved, scope, validateChanges } from "./scope";
import { eligible, exchange, gitAction } from "./github";
import {
  change,
  factors,
  impact,
  type ChangeItem,
  type Draft,
} from "@briefready/contracts";
import { judgeSignIn } from "./judge";
import { passwordLogin } from "./password-login";
if (process.env.BRIEFREADY_TEST_DATABASE !== "disposable")
  throw Error("Use a disposable database only.");
Object.assign(process.env, {
  GITHUB_CLIENT_ID: "test",
  GITHUB_CLIENT_SECRET: "test",
  GITHUB_APP_SLUG: "test",
  GITHUB_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  AUTH_URL: "http://localhost:3000",
  AUTH_SECRET: "test",
  JUDGE_DEMO_ENABLED: "true",
  AI_PROVIDER: "gemini",
  GEMINI_API_KEY: "test",
  GEMINI_MODEL: "test",
});
const db = database();
const uid: string[] = [];
async function account(verified = true) {
  const u = await db.user.create({
    data: {
      email: randomUUID() + "@example.org",
      emailVerified: verified ? new Date() : null,
    },
  });
  uid.push(u.id);
  return u;
}
const originalFetch = global.fetch;
try {
  const owner = await account(),
    client = await account(),
    other = await account(),
    unverified = await account(false);
  const p = await db.project.create({
    data: {
      ownerId: owner.id,
      title: clientRequest.title,
      category: clientRequest.category,
      originalRequest: clientRequest.request,
    },
  });
  const state = normalizeAnalysis(clientRequest.request, providerOutput);
  await db.$transaction((tx) => saveVersion(tx, p, state, false, "Initial"));
  const invite = (email: string) =>
    manage(owner.id, p.id, "invite", {
      name: "Organizer",
      version: 1,
      email,
      hours: 1,
    });
  const invitation = await invite(client.email!);
  await assert.rejects(clientAction(other.id, "accept", invitation));
  await assert.rejects(
    clientAction(unverified.id, "accept", await invite(unverified.email!)),
  );
  const expired = await invite(other.email!);
  await db.clientAccess.updateMany({
    where: { projectId: p.id, email: other.email! },
    data: { expires: new Date(0) },
  });
  await assert.rejects(clientAction(other.id, "accept", expired));
  await clientAction(client.id, "accept", invitation);
  await assert.rejects(clientAction(client.id, "accept", invitation));
  const [a] = await reviews(client.id);
  assert.equal((await reviews(other.id)).length, 0);
  await assert.rejects(ownedProject(client.id, p.id));
  await assert.rejects(
    clientAction(other.id, "sign", {
      id: a.id,
      decision: "APPROVED",
      comment: "",
    }),
  );
  await clientAction(client.id, "feedback", {
    id: a.id,
    kind: "ANSWER",
    target: state.questions[0].id,
    content: "University students",
  });
  await clientAction(client.id, "feedback", {
    id: a.id,
    kind: "OBJECT",
    target: state.requirements[0].id,
    content: "Limit to campus events",
  });
  for (const q of state.questions.slice(1, 4)) {
    await clientAction(client.id, "feedback", {
      id: a.id,
      kind: "ANSWER",
      target: q.id,
      content: "Confirmed for campus events",
    });
  }
  const m = (await members(p.id)).find((r) => r.email === client.email)!;
  assert.equal(m.assignments[0].notes.length, 5);
  await manage(owner.id, p.id, "incorporate", {
    id: m.assignments[0].notes[0].id,
    wording: "University students",
    version: 1,
  });
  await manage(owner.id, p.id, "assign", { id: m.id, version: 2 });
  const [b] = await reviews(client.id);
  await assert.rejects(
    clientAction(client.id, "sign", {
      id: a.id,
      decision: "APPROVED",
      comment: "",
    }),
  );
  await clientAction(client.id, "sign", {
    id: b.id,
    decision: "APPROVED",
    comment: "Looks good",
  });
  await assert.rejects(
    clientAction(client.id, "sign", {
      id: b.id,
      decision: "REJECTED",
      comment: "",
    }),
  );
  const baseline = await approved(owner.id, p.id, 2);
  await assert.rejects(approved(owner.id, p.id, 1));
  console.log(
    "PASS verified invitations, role isolation, feedback, revision and client approval",
  );
  const qr = change.parse({
    kind: "ADDED",
    title: "QR attendance",
    category: "Functional",
    quote: "Add QR attendance",
    proposed: "QR attendance",
    explanation: "Requested",
    dependencies: [],
    questions: [],
    key: null,
  });
  const remove = {
    ...qr,
    kind: "REMOVED" as const,
    key: state.requirements[0].id,
  };
  assert.throws(() => validateChanges(state, qr.quote, { changes: [remove] }));
  assert.throws(() =>
    validateChanges(state, "something else", { changes: [qr] }),
  );
  assert.throws(() =>
    validateChanges(state, "Remove QR attendance", {
      changes: [
        { ...remove, quote: "Remove QR attendance", key: randomUUID() },
      ],
    }),
  );
  assert.equal(impact.safeParse({ effort: { level: "LOW" } }).success, false);
  const changes = [
    qr,
    { ...qr, title: "Waitlist", quote: "Add waitlist", proposed: "Waitlist" },
    { ...qr, title: "Loyalty", quote: "Add loyalty", proposed: "Loyalty" },
  ];
  let posts = 0,
    marker = "";
  global.fetch = async (url, init) => {
    const path = String(url);
    if (path.includes("googleapis")) {
      const data = JSON.parse(
        JSON.parse(String(init?.body)).messages[1].content,
      );
      const output = data.items
        ? {
            assessments: data.items.map((i: ChangeItem) => ({
              id: i.id,
              impact: Object.fromEntries(
                factors.map((f) => [
                  f,
                  { level: "UNKNOWN", reason: "Needs review" },
                ]),
              ),
            })),
          }
        : { changes };
      return Response.json({
        choices: [{ message: { content: JSON.stringify(output) } }],
      });
    }
    if (path.endsWith("access_token"))
      return Response.json({ access_token: "fake-token" });
    if (path.endsWith("/user")) return Response.json({ login: "fake" });
    if (path.includes("/repositories"))
      return Response.json({
        repositories: [
          { id: 1, full_name: "org/demo", archived: false, has_issues: true },
        ],
      });
    if (path.includes("/installations"))
      return Response.json({
        installations: [{ id: 1, permissions: { issues: "write" } }],
      });
    if (path.includes("/labels")) return Response.json([]);
    const issue = {
      id: 10,
      number: 1,
      html_url: "https://github.com/org/demo/issues/1",
    };
    if (path.endsWith("/issues")) {
      posts++;
      marker = JSON.parse(String(init?.body)).body;
      assert.match(marker, /Acceptance criteria/);
      assert.match(marker, /briefready:/);
      if (posts === 2) return new Response("", { status: 422 });
      if (posts === 3) throw Error("network timeout");
      return Response.json(issue);
    }
    if (path.includes("/issues?"))
      return Response.json([{ ...issue, body: marker }]);
    throw Error("Unexpected external call");
  };
  const git = (op: string, data: object = {}) =>
    gitAction(owner.id, p.id, op, data);
  await assert.rejects(gitAction(client.id, p.id, "connect", {}));
  const start = (await git("connect")) as { url: string };
  const oauth = {
    state: new URL(start.url).searchParams.get("state"),
    code: "test",
  };
  await assert.rejects(exchange(other.id, oauth));
  await exchange(owner.id, oauth);
  await assert.rejects(exchange(owner.id, oauth));
  assert.ok(
    !(
      await db.gitConnection.findUniqueOrThrow({ where: { userId: owner.id } })
    ).secret?.includes("fake-token"),
  );
  await git("bind", { repoId: "1" });
  const rows = (await git("drafts", { version: 2 })) as Draft[];
  assert.ok(rows.length >= 2);
  const batch = {
    repoId: "1",
    version: 2,
    confirm: true,
    drafts: rows.slice(0, 2).map((d) => ({ ...d, criteria: d.description })),
  };
  await git("publish", batch);
  assert.deepEqual(
    (await db.taskExport.findMany({ where: { projectId: p.id } }))
      .map((e) => e.status)
      .sort(),
    ["FAILED", "PUBLISHED"],
  );
  await git("publish", batch);
  assert.equal(posts, 3);
  await git("publish", batch);
  assert.equal(posts, 3);
  assert.equal(
    await db.taskExport.count({
      where: { projectId: p.id, status: "PUBLISHED" },
    }),
    2,
  );
  const history = (await git("status")) as { history: { status: string }[] };
  assert.equal(
    history.history.filter((h) => h.status === "PUBLISHED").length,
    2,
  );
  await git("disconnect");
  assert.equal(
    await db.gitConnection.count({ where: { userId: owner.id } }),
    0,
  );
  console.log(
    "PASS GitHub state, encrypted storage, partial failure, repeat export and timeout reconciliation (mock external API)",
  );
  const compare = (op: string, data: object) => scope(owner.id, p.id, op, data);
  const proposal = (await compare("analyze", {
    version: 2,
    message: changes.map((c) => c.quote).join(". "),
  })) as unknown as { id: string; items: ChangeItem[] };
  const id = proposal.id;
  for (const [revision, value] of ["ACCEPT", "DEFER", "REJECT"].entries())
    await compare("decide", {
      id,
      revision,
      item: proposal.items[revision].id,
      value,
    });
  await assert.rejects(compare("apply", { id, revision: 1, confirm: true }));
  const apply = { id, revision: 3, confirm: true };
  await compare("preview", apply);
  await compare("apply", apply);
  await assert.rejects(compare("apply", apply));
  await assert.rejects(approved(owner.id, p.id, 3));
  assert.deepEqual((await approved(owner.id, p.id, 2)).state, baseline.state);
  const next = await db.analysis.findFirstOrThrow({
    where: { projectId: p.id, version: 3 },
    include: { requirements: true },
  });
  assert.deepEqual(
    next.requirements.map((r) => r.key).sort(),
    [
      ...baseline.state.requirements.map((r) => r.id),
      proposal.items[0].id,
    ].sort(),
  );
  assert.ok(eligible(baseline.state).length);
  await manage(owner.id, p.id, "assign", { id: m.id, version: 3 });
  const renewed = (await reviews(client.id)).find(
    (r) => r.analysis.version === 3,
  )!;
  assert.equal(renewed.decision, null);
  await clientAction(client.id, "sign", {
    id: renewed.id,
    decision: "APPROVED",
    comment: "Approved again",
  });
  assert.equal((await approved(owner.id, p.id, 3)).version, 3);
  const log = (await compare("history", {})) as {
    result: { version: number };
  }[];
  assert.equal(log[0].result.version, 3);
  const ids = m.assignments[0].notes
    .filter((n) => n.kind === "ANSWER" && n.target !== state.questions[0].id)
    .map((n) => n.id);
  const answerBatch = { id: a.id, ids, version: 3 };
  await assert.rejects(manage(other.id, p.id, "incorporate-all", answerBatch));
  await assert.rejects(
    manage(owner.id, p.id, "incorporate-all", {
      ...answerBatch,
      ids: [...ids, randomUUID()],
    }),
  );
  await manage(owner.id, p.id, "incorporate-all", answerBatch);
  await assert.rejects(manage(owner.id, p.id, "incorporate-all", answerBatch));
  await assert.rejects(approved(owner.id, p.id, 4));
  await manage(owner.id, p.id, "assign", { id: m.id, version: 4 });
  const fourth = (await reviews(client.id)).find(
    (r) => r.analysis.version === 4,
  )!;
  await clientAction(client.id, "sign", {
    id: fourth.id,
    decision: "APPROVED",
    comment: "Approved answerBatch",
  });
  const finalState = (await approved(owner.id, p.id, 4)).state;
  for (const q of state.questions.slice(1, 4)) {
    assert.equal(
      finalState.questions.find((x) => x.id === q.id)?.status,
      "ANSWERED",
    );
    assert.ok(
      finalState.requirements
        .find((x) => x.id === q.requirementId)
        ?.evidence.some((e) => e.source === "CLIENT"),
    );
  }
  console.log(
    "PASS bulk incorporation, stale retries, client evidence and sign-off",
  );
  await manage(owner.id, p.id, "revoke", { id: m.id });
  assert.equal((await reviews(client.id)).length, 0);
  console.log(
    "PASS evidence and impact checks, decisions, baseline preservation, stable IDs, approval reset and revocation",
  );
  for (let i = 0; i < 2; i++) {
    const res = await judgeSignIn();
    const { path } = await res.json();
    const project = await db.project.findUniqueOrThrow({
      where: { id: path.split("/").pop() },
    });
    assert.ok(!uid.includes(project.ownerId));
    uid.push(project.ownerId);
    const share = await createShare(project.ownerId, project.id, 1);
    const token = share.path.split("/").pop()!;
    assert.ok(await publicBrief(token));
    await revokeShare(
      project.ownerId,
      project.id,
      (
        await db.shareLink.findFirstOrThrow({
          where: { brief: { analysis: { projectId: project.id } } },
        })
      ).id,
    );
    assert.equal(await publicBrief(token), null);
  }
  const creds = {
    email: randomUUID() + "@example.org",
    password: randomUUID(),
  };
  await passwordLogin(creds, true);
  uid.push(
    (await db.user.findUniqueOrThrow({ where: { email: creds.email } })).id,
  );
  await passwordLogin(creds, false);
  console.log(
    "PASS isolated judge workspaces, sharing, revocation and password authentication",
  );
} finally {
  global.fetch = originalFetch;
  await db.user.deleteMany({ where: { id: { in: uid } } });
  await db.$disconnect();
}
console.log("PASS cleanup");
