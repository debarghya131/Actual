"use server";

import { auth } from "@clerk/nextjs/server";

import { isAnalyticsDateRange } from "@/lib/analytics";
import { getAnalyticsSummaryForUser } from "@/lib/analytics-data";
import { db } from "@/lib/prisma";

export async function getAnalyticsSummary({
  accountId,
  dateRange,
}: {
  accountId: string;
  dateRange: string;
}) {
  const { userId: clerkUserId } = await auth();

  if (!clerkUserId) {
    throw new Error("Unauthorized");
  }

  if (!isAnalyticsDateRange(dateRange)) {
    throw new Error("Invalid analytics date range");
  }

  const user = await db.user.findUnique({
    where: { clerkUserId },
    select: { id: true },
  });

  if (!user) {
    throw new Error("User not found");
  }

  return getAnalyticsSummaryForUser(user.id, { accountId, dateRange });
}

export async function getAnalyticsCategoryTransactions({
  accountId,
  dateRange,
  category,
}: {
  accountId: string;
  dateRange: string;
  category: string;
}) {
  const { userId: clerkUserId } = await auth();
  if (!clerkUserId || !isAnalyticsDateRange(dateRange)) throw new Error("Invalid request");
  const user = await db.user.findUnique({ where: { clerkUserId }, select: { id: true } });
  if (!user) throw new Error("User not found");
  const now = new Date();
  const days = ({ "7D": 7, "1M": 30, "3M": 90, "6M": 180, ALL: null } as const)[dateRange];
  const start = days ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - days) : undefined;
  const rows = await db.transaction.findMany({
    where: { userId: user.id, status: "COMPLETED", category: { equals: category, mode: "insensitive" }, ...(accountId === "all" ? {} : { accountId }), ...(start ? { date: { gte: start, lte: now } } : { date: { lte: now } }) },
    orderBy: { date: "desc" },
    take: 50,
    select: { id: true, date: true, amount: true, description: true, type: true },
  });
  return rows.map((row) => ({ ...row, date: row.date.toISOString(), amount: Number(row.amount) }));
}
