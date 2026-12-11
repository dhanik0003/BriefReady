import type { PrismaClient } from "@prisma/client";

export function isolateLogin(cookies: { getAll(): { name: string }[]; delete(name: string): unknown }) {
  // Keep OAuth state, nonce and PKCE cookies. An existing session would tell
  // Auth.js to link the incoming identity to the current browser user.
  for (const { name } of cookies.getAll()) {
    if (/^(?:__Secure-)?authjs\.session-token/.test(name)) cookies.delete(name);
  }
}

export async function detachJudge(db: PrismaClient, providerAccountId: string, userId: string) {
  // Auth.js looks up the provider again after the signIn callback.
  return db.account.deleteMany({
    where: {
      provider: "google", providerAccountId, userId,
      user: { email: { endsWith: "@briefready.invalid" } },
    },
  });
}
