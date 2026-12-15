import { detachJudge, googleVerification } from "./lib/google-login";
import NextAuth from "next-auth";
import { sessionsConfigured } from "./lib/sessions";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { database } from "./lib/db";
import { judgeConfigured, isJudge } from "./lib/judge";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

export const authConfigured = () =>
  Boolean(
    sessionsConfigured() &&
    process.env.AUTH_GOOGLE_ID &&
    process.env.AUTH_GOOGLE_SECRET,
  );

export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const db = sessionsConfigured() ? database() : undefined;
  const adapter = db && PrismaAdapter(db);
  const verification = db && googleVerification(db);
  if (adapter && verification) {
    const createSession = adapter.createSession!;
    adapter.createSession = async (session) => {
      await verification.persist(session.userId);
      return createSession(session);
    };
  }
  return {
    adapter,
    providers: authConfigured()
      ? [Google({ authorization: { params: { prompt: "select_account" } } })]
      : [],
    session: { strategy: "database" },
    pages: { signIn: "/sign-in" },
    callbacks: {
      async signIn({ account, user, profile }) {
        if (account?.provider !== "google") return true;
        if (!profile || !verification?.capture(profile, account.providerAccountId)) return false;
        if (isJudge(user.email)) {
          if (!user.id) return false;
          const result = await detachJudge(
            database(),
            account.providerAccountId,
            user.id,
          );
          return result.count === 1;
        }
        return true;
      },
      session({ session, user }) {
        return {
          expires: new Date(session.expires).toISOString(),
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          },
        };
      },
    },
  };
});

export async function currentUser() {
  if (!sessionsConfigured()) return null;
  const user = (await auth())?.user ?? null;
  return isJudge(user?.email) && !judgeConfigured() ? null : user;
}
