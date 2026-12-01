import { redirect } from "next/navigation";

import BudgetPlanningBoard from "@/app/(main)/dashboard/_components/budget-planning-board";
import { mergeCategoriesWithDefaults } from "@/lib/categories";
import { summarizeMonthlyCategorySpending } from "@/lib/budget-summary";
import { checkUser } from "@/lib/checkUser";
import {
  EMPTY_DASHBOARD_PREFERENCES,
  getDashboardPreferences,
} from "@/lib/dashboard-preferences";
import { db } from "@/lib/prisma";

export default async function BudgetsPage() {
  const user = await checkUser();

  if (!user) {
    redirect("/sign-in");
  }

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const currentMonthStart = new Date(currentYear, currentMonth, 1);
  const nextMonthStart = new Date(currentYear, currentMonth + 1, 1);
  const timelineEnd = new Date(currentYear, currentMonth + 13, 1);

  const [
    budget,
    currentMonthTotals,
    categoryTransactions,
    dashboardPreferences,
    userCategories,
    completedTransaction,
  ] = await Promise.all([
    db.budget.findUnique({
      where: { userId: user.id },
    }),
    db.transaction.groupBy({
      by: ["type"],
      where: {
        userId: user.id,
        status: "COMPLETED",
        date: {
          gte: currentMonthStart,
          lt: nextMonthStart,
        },
      },
      _sum: { amount: true },
    }),
    db.transaction.findMany({
      where: {
        userId: user.id,
        status: "COMPLETED",
        type: "EXPENSE",
        date: {
          gte: currentMonthStart,
          lt: timelineEnd,
        },
      },
      select: {
        amount: true,
        category: true,
        date: true,
      },
    }),
    getDashboardPreferences(user.id),
    db.userCategory.findMany({
      where: {
        userId: user.id,
        type: "EXPENSE",
      },
      orderBy: { createdAt: "asc" },
    }),
    db.transaction.findFirst({
      where: {
        userId: user.id,
        status: "COMPLETED",
      },
      select: { id: true },
    }),
  ]);

  const currentExpenses = Number(
    currentMonthTotals.find((total) => total.type === "EXPENSE")?._sum.amount ?? 0,
  );
  const currentIncome = Number(
    currentMonthTotals.find((total) => total.type === "INCOME")?._sum.amount ?? 0,
  );
  const monthlyCategorySpending = summarizeMonthlyCategorySpending(
    categoryTransactions.map((transaction) => ({
      type: "EXPENSE" as const,
      amount: Number(transaction.amount),
      category: transaction.category,
      date: transaction.date,
    })),
  );

  const expenseCategories = mergeCategoriesWithDefaults(userCategories).filter(
    (category) => category.type === "EXPENSE"
  );
  const isFreshBudgetExperience = !budget && !completedTransaction;

  const savingsGoalSeed = currentIncome > 0 ? Math.max(currentIncome * 0.2, 5000) : 0;

  return (
    <div className="flex h-full min-h-full w-full flex-1 flex-col min-w-0 lg:min-h-0">
      <BudgetPlanningBoard
        initialBudget={
          budget
            ? {
                id: budget.id,
                amount: Number(budget.amount),
              }
            : null
        }
        currentExpenses={currentExpenses}
        currentIncome={currentIncome}
        savingsGoalSeed={savingsGoalSeed}
        categoryDefinitions={expenseCategories.map((category) => ({
          id: category.id,
          category: category.name,
          color: category.color,
        }))}
        monthlyCategorySpending={monthlyCategorySpending}
        initialPreferences={
          isFreshBudgetExperience
            ? EMPTY_DASHBOARD_PREFERENCES
            : dashboardPreferences
        }
        referenceDate={new Date(
          Date.UTC(currentYear, currentMonth, 1, 12),
        ).toISOString()}
      />
    </div>
  );
}
