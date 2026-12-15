import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { detachJudge, isolateLogin, googleVerification } from "./google-login.ts";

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

test("Google verification binds the verified email and linked subject to the session owner", async () => {
  let verified = false;
  const db = { user: {
    async updateMany({ where, data }: { where: unknown; data: { emailVerified: Date } }) {
      assert.deepEqual(where, {
        id: "client", email: { equals: "client@example.org", mode: "insensitive" },
        accounts: { some: { provider: "google", providerAccountId: "subject" } },
        emailVerified: null,
      });
      assert.ok(data.emailVerified instanceof Date);
      if (verified) return { count: 0 };
      verified = true;
      return { count: 1 };
    },
    async findFirst() { return verified ? { id: "client" } : null; },
  } } as unknown as Parameters<typeof googleVerification>[0];
  const profile = { email: "Client@Example.org", email_verified: true, sub: "subject" };
  for (const existing of [false, true]) {
    verified = existing;
    const login = googleVerification(db);
    assert.ok(login.capture(profile, "subject"));
    await login.persist("client");
    assert.ok(verified);
    await assert.rejects(googleVerification(db).persist("client"), /Missing verified/);
  }
});

test("unverified, mismatched and judge identities cannot verify a client", async () => {
  const db = { user: {
    async updateMany() { return { count: 0 }; },
    async findFirst() { return null; },
  } } as unknown as Parameters<typeof googleVerification>[0];
  const login = googleVerification(db);
  const profile = { email: "client@example.org", email_verified: true, sub: "subject" };
  assert.equal(login.capture(profile, "different"), false);
  assert.equal(login.capture({ ...profile, email_verified: false }, "subject"), false);
  assert.equal(login.capture({ ...profile, email: "judge@briefready.invalid" }, "subject"), false);
  assert.ok(login.capture(profile, "subject"));
  await assert.rejects(login.persist("wrong-owner"), /does not match/);
});
