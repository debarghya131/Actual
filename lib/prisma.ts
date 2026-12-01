import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/lib/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set.");
}

const databaseUrl = new URL(connectionString);

// The pg adapter is stricter about certificate validation than Prisma's
// standard engine path. Supabase pooled/direct URLs can otherwise fail with
// "self-signed certificate in certificate chain" on serverless hosts.
databaseUrl.searchParams.set("sslmode", "no-verify");

const globalForPrisma = globalThis as {
  __financePrisma__?: PrismaClient;
};

const adapter = new PrismaPg(databaseUrl.toString());

const cachedClient = globalForPrisma.__financePrisma__;
const hasLatestModels =
  cachedClient != null &&
  "userCategory" in cachedClient &&
  cachedClient.userCategory != null &&
  "monthlyReportInsight" in cachedClient &&
  cachedClient.monthlyReportInsight != null;

export const db = hasLatestModels ? cachedClient : new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__financePrisma__ = db;
}
