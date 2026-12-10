import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { AppError } from "./analysis";
import { database } from "./db";
import { sessionsConfigured, startSession } from "./sessions";

const derive = promisify<string, string, number, Parameters<typeof scrypt>[3], Buffer>(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).refine(email => !email.endsWith(".invalid")),
  password: z.string().min(12).max(128),
});

export async function passwordLogin({ email, password }: z.infer<typeof credentials>, create: boolean) {
  if (!sessionsConfigured()) throw new AppError(503, "Email sign-in is unavailable.");

  if (create) {
    const salt = randomBytes(16).toString("hex");
    const hash = (await derive(password, salt, 64, options)).toString("hex");
    try {
      return await database().$transaction(async tx => {
        const user = await tx.user.create({ data: { email, passwordHash: `${salt}:${hash}` }, select: { id: true } });
        return startSession(tx, user.id, "/projects");
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new AppError(409, "This email already has an account. Use its existing sign-in method.");
      }
      throw error;
    }
  }
  const user = await database().user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
  const [salt, hash] = user?.passwordHash?.split(":") ?? ["0".repeat(32), "0".repeat(128)];
  const actual = await derive(password, salt, 64, options);
  const expected = Buffer.from(hash, "hex");
  if (!user?.passwordHash || expected.length !== actual.length || !timingSafeEqual(actual, expected)) {
    throw new AppError(401, "Invalid email or password.");
  }
  return startSession(database(), user.id, "/projects");
}
