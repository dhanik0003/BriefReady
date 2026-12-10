import { test } from "node:test";
import assert from "node:assert/strict";
import { refinement } from "@briefready/contracts";
import { normalizeAnalysis, readiness, refine } from "./analysis.ts";
import { clientRequest, providerOutput } from "./analysis.fixture.ts";
import { analyze } from "./provider.ts";

test("confirmed requirements reference exact text and scores cover all categories", () => {
  const state = normalizeAnalysis(clientRequest.request, providerOutput);
  assert.equal(readiness(state).categoryScores.length, 10);
  for (const requirement of state.requirements) {
    if (requirement.status === "CONFIRMED") assert.ok(requirement.evidence.length);
    for (const evidence of requirement.evidence) {
      assert.equal(clientRequest.request.slice(evidence.startIndex, evidence.endIndex), evidence.text);
    }
  }
});

test("a clarification changes the score and retains previous answers on revision", async () => {
  const { request } = clientRequest;
  const original = normalizeAnalysis(request, providerOutput);
  const question = original.questions.find(candidate => original.requirements.find(r => r.id === candidate.requirementId)?.category === "Budget")!;
  const first = refine(original, refinement.parse({ version: 1, answers: [{ questionId: question.id, action: "answer", answer: "₹20,000" }] }));
  assert.ok(readiness(first).overall > readiness(original).overall);
  assert.equal(original.questions.find(candidate => candidate.id === question.id)?.answers.length, 0);
  const second = refine(first, refinement.parse({ version: 2, answers: [{ questionId: question.id, action: "answer", answer: "₹25,000" }] }));
  assert.deepEqual(second.questions.find(candidate => candidate.id === question.id)?.answers.map(answer => answer.answer), ["₹20,000", "₹25,000"]);
  assert.equal(readiness(second).contradictionPenalty, 15);
});

test("contradiction penalties are capped and manually resolving a conflict changes the score", async () => {
  const { request } = clientRequest;
  const state = normalizeAnalysis(request, providerOutput);
  assert.equal(readiness(state).contradictionPenalty, 10);
  const resolved = refine(state, refinement.parse({ version: 1, resolve: [state.contradictions[0].id] }));
  assert.equal(readiness(resolved).contradictionPenalty, 0);
  state.contradictions.push(...Array.from({ length: 5 }, () => ({ ...state.contradictions[0], id: crypto.randomUUID() })));
  assert.equal(readiness(state).contradictionPenalty, 20);
});

test("invalid refinement references are rejected and duplicate requirements do not inflate score", async () => {
  const { request } = clientRequest;
  const state = normalizeAnalysis(request, providerOutput);
  assert.throws(() => refine(state, refinement.parse({ version: 1, remove: [crypto.randomUUID()] })), /no longer exists/);
  const score = readiness(state).overall;
  state.requirements.push({ ...state.requirements[0], id: crypto.randomUUID() });
  assert.equal(readiness(state).overall, score);
});

test("unverifiable model quotes are downgraded and cannot earn full credit", async () => {
  const variables = ["AI_PROVIDER", "OPENAI_API_KEY", "OPENAI_MODEL"] as const;
  const originals = variables.map(key => process.env[key]);
  const originalFetch = globalThis.fetch;
  process.env.AI_PROVIDER = "openai";
  process.env.OPENAI_API_KEY = "test";
  process.env.OPENAI_MODEL = "test";
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify({
    requirements: [{ title: "Online checkout", description: "Use a paid service", status: "CONFIRMED", importance: "HIGH", category: "Functional", quote: "Use a paid service", question: "How should checkout work?" }],
    conflicts: [],
  }) } }] });
  try {
    const result = await analyze(clientRequest.request, clientRequest.category);
    const item = result.requirements.find(row => row.title === "Online checkout");
    assert.equal(item?.status, "UNCLEAR");
    assert.equal(item?.evidence.length, 0);
    assert.match(item?.description ?? "", /could not be verified/);
  } finally {
    globalThis.fetch = originalFetch;
    variables.forEach((key, index) => {
      if (originals[index] === undefined) delete process.env[key];
      else process.env[key] = originals[index];
    });
  }
});
