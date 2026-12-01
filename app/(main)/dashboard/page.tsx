import { redirect } from "next/navigation";

import DashboardOverviewClient from "./_components/dashboard-overview-client";
import { checkUser } from "@/lib/checkUser";
import { getCachedUserAccounts } from "@/lib/dashboard-data";
import {
  EMPTY_DASHBOARD_PREFERENCES,
  getDashboardPreferences,
} from "@/lib/dashboard-preferences";
import { db } from "@/lib/prisma";

export default async function DashboardPage() {
  const user = await checkUser();

  if (!user) {
    redirect("/sign-in");
  }

  const now = new Date();
  const dashboardWindowStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);

  const [accounts, rawTransactions, rawBudget, dashboardPreferences] = await Promise.all([
    getCachedUserAccounts(user.id),
    db.transaction.findMany({
      where: {
        userId: user.id,
        status: "COMPLETED",
        OR: [
          { date: { gte: dashboardWindowStart } },
          { isRecurring: true },
        ],
      },
      orderBy: { date: "desc" },
      select: {
        id: true,
        accountId: true,
        type: true,
        amount: true,
        description: true,
        date: true,
        category: true,
        status: true,
        isRecurring: true,
        recurringInterval: true,
        nextRecurringDate: true,
      },
    }),
    db.budget.findUnique({
      where: { userId: user.id },
      select: {
        id: true,
        amount: true,
      },
    }),
    getDashboardPreferences(user.id),
  ]);

  const transactions = rawTransactions.map((transaction) => ({
    id: transaction.id,
    accountId: transaction.accountId,
    type: transaction.type,
    amount: Number(transaction.amount),
    description: transaction.description,
    date: transaction.date.toISOString(),
    category: transaction.category,
    status: transaction.status,
    isRecurring: transaction.isRecurring,
    recurringInterval: transaction.recurringInterval,
    nextRecurringDate: transaction.nextRecurringDate?.toISOString() ?? null,
  }));

  const hasCompletedTransactions = rawTransactions.some(
    (transaction) => transaction.status === "COMPLETED",
  );

  const budget = rawBudget
    ? {
        id: rawBudget.id,
        amount: Number(rawBudget.amount),
      }
    : null;
  const isFreshBudgetExperience = !budget && !hasCompletedTransactions;

  return (
    <DashboardOverviewClient
      budget={budget}
      accounts={accounts}
      transactions={transactions}
      preferences={
        isFreshBudgetExperience
          ? EMPTY_DASHBOARD_PREFERENCES
          : dashboardPreferences
      }
    />
  );
}
