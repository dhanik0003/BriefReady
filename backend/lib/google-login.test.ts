import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { detachJudge, isolateLogin } from "./google-login.ts";

test("Google callback ignores existing sessions and preserves OAuth checks", () => {
  const request = new NextRequest("https://example.org/api/auth/callback/google", {
    headers: { cookie: "__Secure-authjs.session-token=judge; authjs.session-token.0=old; authjs.state=state; authjs.pkce.code_verifier=proof" },
  });
  isolateLogin(request.cookies);
  assert.equal(request.headers.get("cookie"), "authjs.state=state; authjs.pkce.code_verifier=proof");
});

test("repair only unlinks the matching Google identity from its judge owner", async () => {
  const db = { account: { deleteMany: async (query: unknown) => {
    assert.deepEqual(query, { where: {
      provider: "google", providerAccountId: "subject", userId: "judge",
      user: { email: { endsWith: "@briefready.invalid" } },
    } });
    return { count: 1 };
  } } };
  await detachJudge(db as unknown as Parameters<typeof detachJudge>[0], "subject", "judge");
});
