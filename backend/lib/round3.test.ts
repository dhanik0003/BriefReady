import test from "node:test";
import assert from "node:assert/strict";
import {
  change,
  invitation,
  factors,
  impact,
  decision,
  draft,
} from "@briefready/contracts";
import { digest, nonce } from "./collaboration";
import { applyChanges, validateChanges } from "./scope";
import { eligible, issueBody } from "./github";
import { normalizeAnalysis } from "./analysis";
import { clientRequest, providerOutput } from "./analysis.fixture";

const state = normalizeAnalysis(clientRequest.request, providerOutput);
const r = state.requirements[0];
const added = change.parse({
  kind: "ADDED",
  title: "QR",
  category: "Functional",
  quote: "Add QR check-in",
  proposed: "QR check-in",
  explanation: "Requested",
  dependencies: [],
  questions: [],
  key: null,
});
const scores = impact.parse(
  Object.fromEntries(
    factors.map((k) => [k, { level: "UNKNOWN", reason: "Need scope details" }]),
  ),
);
test("one-use invitations have high entropy, digest-only storage format and bounded expiry", () => {
  const token = nonce();
  assert.equal(token.length, 43);
  assert.notEqual(nonce(), token);
  assert.match(digest(token), /^[a-f0-9]{64}$/);
  for (const hours of [0, 721])
    assert.equal(
      invitation.safeParse({
        name: "Owner",
        email: "test@example.org",
        version: 2,
        hours,
      }).success,
      false,
    );
});
test("impact needs a rationale for each dimension and decisions reject arbitrary values", () => {
  assert.equal(
    impact.safeParse({ ...scores, budget: { level: "CRITICAL", reason: "" } })
      .success,
    false,
  );
  assert.equal(impact.safeParse({ schedule: scores.schedule }).success, false);
  assert.equal(
    decision.safeParse({ item: r.id, value: "APPROVE" }).success,
    false,
  );
});
test("refuse invented evidence, unknown identifiers and implicit or negated removals", () => {
  assert.throws(() =>
    validateChanges(state, "Other message", { changes: [added] }),
  );
  for (const quote of [
    "Keep the booking portal",
    "Do not remove the booking portal",
    "Drop subscriptions",
  ]) {
    assert.throws(() =>
      validateChanges(state, quote, {
        changes: [{ ...added, key: r.id, kind: "REMOVED", quote }],
      }),
    );
  }
  assert.throws(() =>
    validateChanges(state, added.quote, {
      changes: [{ ...added, key: crypto.randomUUID(), kind: "MODIFIED" }],
    }),
  );
});
test("apply only accepted changes, preserve identity, evidence and the input snapshot", () => {
  const original = structuredClone(state);
  const modified = {
    ...added,
    key: r.id,
    kind: "MODIFIED" as const,
    quote: "Change the booking portal",
    proposed: "Revised booking portal",
  };
  const [m, a] = validateChanges(state, modified.quote + " " + added.quote, {
    changes: [modified, added],
  });
  const next = applyChanges(
    state,
    [
      { ...m, impact: scores, choice: "ACCEPT" },
      { ...a, impact: scores, choice: "DEFER" },
    ],
    1,
  );
  assert.deepEqual(state, original);
  assert.equal(next.requirements[0].id, r.id);
  assert.equal(next.requirements[0].evidence.at(-1)?.text, modified.quote);
  assert.equal(next.requirements.length, state.requirements.length);
  const quote = "Remove the booking portal";
  const [removed] = validateChanges(state, quote, {
    changes: [{ ...modified, kind: "REMOVED", quote }],
  });
  assert.ok(
    !applyChanges(
      state,
      [{ ...removed, choice: "ACCEPT", impact: scores }],
      1,
    ).requirements.some((t) => t.id === r.id),
  );
});
test("exclude unresolved requirements and link an editable issue to a private version", () => {
  assert.deepEqual(
    eligible(state).map((item) => item.id),
    [r.id],
  );
  process.env.AUTH_URL = "https://example.org";
  const doc = issueBody(
    draft.parse({
      key: r.id,
      title: r.title,
      description: "Owner edit",
      criteria: r.description,
      labels: [],
    }),
    r,
    "project",
    3,
    "<!-- stable -->",
  );
  for (const value of [
    "Owner edit",
    r.id,
    "?version=3",
    r.description,
    "<!-- stable -->",
  ])
    assert.ok(doc.includes(value));
  assert.ok(!doc.includes("/share/"));
});
