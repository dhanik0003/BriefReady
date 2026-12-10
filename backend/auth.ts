import NextAuth from "next-auth";
import { sessionsConfigured } from "./lib/sessions";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { database } from "./lib/db";
import { judgeConfigured, isJudge } from "./lib/judge";

declare module "next-auth" {
  interface Session {
    user: { id: string; name?: string | null; email?: string | null; image?: string | null };
  }
}

export const authConfigured = () => Boolean(
  sessionsConfigured() && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
);

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: sessionsConfigured() ? PrismaAdapter(database()) : undefined,
  providers: authConfigured() ? [Google] : [],
  session: { strategy: "database" },
  pages: { signIn: "/sign-in" },
  callbacks: {
    session({ session, user }) {
      return {
        expires: new Date(session.expires).toISOString(),
        user: { id: user.id, name: user.name, email: user.email, image: user.image },
      };
    },
  },
}));

export async function currentUser() {
  if (!sessionsConfigured()) return null;
  const user = (await auth())?.user ?? null;
  return isJudge(user?.email) && !judgeConfigured() ? null : user;
}
