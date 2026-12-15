import type { Profile } from "next-auth";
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

// Construct once per Auth.js request. Only the validated OAuth callback can
// supply proof, and Auth.js links new accounts before creating their session.
export function googleVerification(db: PrismaClient) {
  let proof: { email: string; providerAccountId: string } | undefined;
  return {
    capture(profile: Profile, subject: string) {
      proof = undefined;
      const email = profile.email?.trim().toLowerCase();
      if (!email || email.endsWith("@briefready.invalid") ||
          profile.email_verified !== true || !subject || profile.sub !== subject) return false;
      proof = { email, providerAccountId: subject };
      return true;
    },
    async persist(userId: string) {
      if (!proof) throw new Error("Missing verified Google identity");
      const where = {
        id: userId,
        email: { equals: proof.email, mode: "insensitive" as const },
        accounts: { some: { provider: "google", providerAccountId: proof.providerAccountId } },
      };
      const result = await db.user.updateMany({
        where: { ...where, emailVerified: null },
        data: { emailVerified: new Date() },
      });
      if (!result.count && !await db.user.findFirst({
        where: { ...where, emailVerified: { not: null } }, select: { id: true },
      })) throw new Error("Google identity does not match the session owner");
    },
  };
}
