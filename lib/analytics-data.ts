import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import {
  ANALYTICS_DATE_RANGES,
  buildAnalyticsSummary,
  type AnalyticsDateRange,
  type AnalyticsSummary,
} from "@/lib/analytics";
import { db } from "@/lib/prisma";
import { getDashboardPreferences } from "@/lib/dashboard-preferences";

type AnalyticsQuery = {
  accountId: string;
  dateRange: AnalyticsDateRange;
  referenceDate?: Date;
};

function getRangeStart(dateRange: AnalyticsDateRange, referenceDate: Date) {
  const days = ANALYTICS_DATE_RANGES[dateRange].days;

  if (!days) {
    return null;
  }

  const start = new Date(referenceDate);
  start.setDate(start.getDate() - days);
  start.setHours(0, 0, 0, 0);
  return start;
}

export async function getAnalyticsSummaryForUser(
  userId: string,
  { accountId, dateRange, referenceDate = new Date() }: AnalyticsQuery,
): Promise<AnalyticsSummary> {
  if (accountId !== "all") {
    const account = await db.account.findFirst({
      where: { id: accountId, userId },
      select: { id: true },
    });

    if (!account) {
      throw new Error("Account not found");
    }
  }

  const filters = [Prisma.sql`"userId" = ${userId}`, Prisma.sql`"status" = 'COMPLETED'`];
  const rangeStart = getRangeStart(dateRange, referenceDate);

  if (accountId !== "all") {
    filters.push(Prisma.sql`"accountId" = ${accountId}`);
  }

  if (rangeStart) {
    filters.push(Prisma.sql`"date" >= ${rangeStart}`);
  }

  filters.push(Prisma.sql`"date" <= ${referenceDate}`);

  const grouping = dateRange === "ALL" ? "month" : dateRange === "3M" || dateRange === "6M" ? "week" : "day";
  const dateGrouping = Prisma.raw(`DATE_TRUNC('${grouping}', "date")`);
  const previousStart = rangeStart
    ? new Date(rangeStart.getTime() - (referenceDate.getTime() - rangeStart.getTime()))
    : null;
  const previousFilters = previousStart
    ? [
        Prisma.sql`"userId" = ${userId}`,
        Prisma.sql`"status" = 'COMPLETED'`,
        ...(accountId === "all" ? [] : [Prisma.sql`"accountId" = ${accountId}`]),
        Prisma.sql`"date" >= ${previousStart}`,
        Prisma.sql`"date" < ${rangeStart!}`,
      ]
    : [];

  const [rows, previousRows, preferences, budget, currentMonthExpenses] = await Promise.all([
    db.$queryRaw<
    Array<{
      date: string;
      type: "INCOME" | "EXPENSE";
      category: string;
      amount: unknown;
    }>
    >(Prisma.sql`
    SELECT
      TO_CHAR(${dateGrouping}, 'YYYY-MM-DD') AS "date",
      "type"::text AS "type",
      LOWER("category") AS "category",
      SUM("amount") AS "amount"
    FROM "transactions"
    WHERE ${Prisma.join(filters, " AND ")}
    GROUP BY ${dateGrouping}, "type", LOWER("category")
    ORDER BY ${dateGrouping} ASC
  `),
    previousFilters.length
      ? db.$queryRaw<Array<{ type: "INCOME" | "EXPENSE"; category: string; amount: unknown }>>(Prisma.sql`
          SELECT "type"::text AS "type", LOWER("category") AS "category", SUM("amount") AS "amount"
          FROM "transactions" WHERE ${Prisma.join(previousFilters, " AND ")}
          GROUP BY "type", LOWER("category")
        `)
      : Promise.resolve([]),
    getDashboardPreferences(userId),
    db.budget.findUnique({ where: { userId }, select: { amount: true } }),
    db.transaction.aggregate({
      where: { userId, status: "COMPLETED", type: "EXPENSE", date: { gte: new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1), lte: referenceDate } },
      _sum: { amount: true },
    }),
  ]);

  const summary = buildAnalyticsSummary(
    rows.map((row) => ({
      ...row,
      amount: Number(row.amount),
    })),
  );
  const previousByType = { income: 0, expense: 0 };
  const previousByCategory = new Map<string, number>();
  for (const row of previousRows) {
    const amount = Number(row.amount);
    if (row.type === "INCOME") previousByType.income += amount;
    else previousByType.expense += amount;
    previousByCategory.set(`${row.type}:${row.category.trim().toLowerCase()}`, amount);
  }
  const currentMonthKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, "0")}`;
  const configuredBudget = Number(preferences.monthlyBudgetTargets[currentMonthKey] || 0);
  const budgetTarget = configuredBudget > 0 ? configuredBudget : Number(budget?.amount ?? 0);

  return {
    ...summary,
    categoryTotals: summary.categoryTotals.map((item) => {
      const previousAmount = previousByCategory.get(`${item.type}:${item.category}`) ?? 0;
      return { ...item, previousAmount, isAnomaly: item.type === "EXPENSE" && previousAmount > 0 && item.amount >= previousAmount * 1.25 };
    }),
    comparison: previousRows.length ? previousByType : null,
    savingsRate: summary.totals.income > 0 ? ((summary.totals.income - summary.totals.expense) / summary.totals.income) * 100 : 0,
    budget: budgetTarget > 0 ? { target: budgetTarget, spent: Number(currentMonthExpenses._sum.amount ?? 0) } : null,
  };
}
