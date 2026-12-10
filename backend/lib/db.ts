import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const cache = globalThis as typeof globalThis & { briefReadyDb?: PrismaClient };

export function database() {
  if (!cache.briefReadyDb) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Database connection is unavailable");
    cache.briefReadyDb = new PrismaClient({
      adapter: new PrismaPg({ connectionString, max: 3, connectionTimeoutMillis: 5000 }),
    });
  }
  return cache.briefReadyDb;
}
