import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";

export function sessionsConfigured() {
  return Boolean(process.env.AUTH_URL && process.env.AUTH_SECRET && process.env.DATABASE_URL);
}

export async function startSession(db: Prisma.TransactionClient, userId: string, path: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const secure = new URL(process.env.AUTH_URL!).protocol === "https:";
  await db.session.create({ data: { sessionToken: token, userId, expires } });
  const response = NextResponse.json({ path }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(secure ? "__Secure-authjs.session-token" : "authjs.session-token", token, {
    httpOnly: true, secure, sameSite: "lax", path: "/", expires,
  });
  return response;
}
