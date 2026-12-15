import { detachJudge } from "./lib/google-login";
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

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: sessionsConfigured() ? PrismaAdapter(database()) : undefined,
  providers: authConfigured()
    ? [Google({ authorization: { params: { prompt: "select_account" } } })]
    : [],
  session: { strategy: "database" },
  pages: { signIn: "/sign-in" },
  events: {
    async signIn({ user, account, profile }) {
      if (
        account?.provider === "google" &&
        profile?.email_verified === true &&
        user.id &&
        user.email &&
        profile.email === user.email &&
        !isJudge(user.email)
      )
        await database().user.updateMany({
          where: { id: user.id, email: user.email, emailVerified: null },
          data: { emailVerified: new Date() },
        });
    },
  },
  callbacks: {
    async signIn({ account, user, profile }) {
      if (account?.provider !== "google") return true;
      if (
        !profile?.email ||
        profile.email_verified !== true ||
        isJudge(profile.email)
      )
        return false;
      if (isJudge(user.email)) {
        if (!user.id || profile.sub !== account.providerAccountId) return false;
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
}));

export async function currentUser() {
  if (!sessionsConfigured()) return null;
  const user = (await auth())?.user ?? null;
  return isJudge(user?.email) && !judgeConfigured() ? null : user;
}
