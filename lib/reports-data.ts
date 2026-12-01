import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { formatCategoryName, mergeCategoriesWithDefaults } from "@/lib/categories";
import { db } from "@/lib/prisma";
import { buildMonthlyReports, type MonthlyReportItem } from "@/lib/reports";
import { getDashboardPreferences } from "@/lib/dashboard-preferences";

export async function getMonthlyReportsForUser(
  userId: string,
  accountId = "all",
): Promise<MonthlyReportItem[]> {
  const [rawRows, userCategories, preferences, budget] = await Promise.all([
    db.$queryRaw<
      Array<{
        monthKey: string;
        monthLabel: string;
        type: "INCOME" | "EXPENSE";
        category: string;
        amount: unknown;
        transactionCount: unknown;
      }>
    >(Prisma.sql`
      SELECT
        TO_CHAR(DATE_TRUNC('month', "date"), 'YYYY-MM') AS "monthKey",
        TO_CHAR(DATE_TRUNC('month', "date"), 'FMMonth YYYY') AS "monthLabel",
        "type"::text AS "type",
        LOWER("category") AS "category",
        SUM("amount") AS "amount",
        COUNT(*)::integer AS "transactionCount"
      FROM "transactions"
      WHERE "userId" = ${userId}
        AND "status" = 'COMPLETED'
        ${accountId === "all" ? Prisma.empty : Prisma.sql`AND "accountId" = ${accountId}`}
      GROUP BY DATE_TRUNC('month', "date"), "type", LOWER("category")
      ORDER BY DATE_TRUNC('month', "date") DESC
    `),
    db.userCategory.findMany({
      where: { userId },
      select: {
        slug: true,
        name: true,
        type: true,
        color: true,
      },
    }),
    getDashboardPreferences(userId),
    db.budget.findUnique({ where: { userId }, select: { amount: true } }),
  ]);

  let rows = rawRows;

  // Some hosted PostgreSQL adapters can return an empty raw aggregate while
  // regular typed queries still see the same committed rows. Keep the raw SQL
  // path as the production fast path, with this server-only safety net.
  if (rows.length === 0) {
    const transactions = await db.transaction.findMany({
      where: {
        userId,
        status: "COMPLETED",
        ...(accountId === "all" ? {} : { accountId }),
      },
      select: {
        type: true,
        category: true,
        amount: true,
        date: true,
      },
    });

    rows = transactions.map((transaction) => {
      const monthKey = `${transaction.date.getFullYear()}-${String(
        transaction.date.getMonth() + 1,
      ).padStart(2, "0")}`;

      return {
        monthKey,
        monthLabel: transaction.date.toLocaleString("en-US", {
          month: "long",
          year: "numeric",
        }),
        type: transaction.type,
        category: transaction.category,
        amount: Number(transaction.amount),
        transactionCount: 1,
      };
    });
  }

  const categoryNameById = mergeCategoriesWithDefaults(userCategories).reduce<
    Record<string, string>
  >((categories, category) => {
    categories[category.id.toLowerCase()] = category.name;
    return categories;
  }, {});

  const reports = buildMonthlyReports(
    rows.map((row) => ({
      ...row,
      category:
        row.category.trim().toLowerCase() || "uncategorized",
      amount: Number(row.amount),
      transactionCount: Number(row.transactionCount),
    })),
    (categoryId) =>
      categoryNameById[categoryId] ?? formatCategoryName(categoryId),
  );

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  return reports.map((report) => {
    const configuredTarget = Number(preferences.monthlyBudgetTargets[report.monthKey]);
    const currentBudgetTarget =
      report.monthKey === currentMonthKey ? Number(budget?.amount ?? 0) : 0;
    const budgetTarget = configuredTarget > 0 ? configuredTarget : currentBudgetTarget;

    return { ...report, budgetTarget: budgetTarget > 0 ? budgetTarget : null };
  });
}
