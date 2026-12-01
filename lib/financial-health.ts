import {
  Activity,
  CircleDollarSign,
  PiggyBank,
  Repeat2,
  Wallet,
} from "lucide-react";

import { db } from "@/lib/prisma";

export const SCORE_ITEMS = [
  {
    key: "savings",
    label: "Savings ratio",
    description: "Income kept after expenses this month.",
    icon: PiggyBank,
  },
  {
    key: "spending",
    label: "Spending habits",
    description: "How controlled expenses are against income.",
    icon: CircleDollarSign,
  },
  {
    key: "budget",
    label: "Budget discipline",
    description: "Progress against your monthly budget.",
    icon: Activity,
  },
  {
    key: "recurring",
    label: "Recurring debt",
    description: "Recurring expense pressure on income.",
    icon: Repeat2,
  },
  {
    key: "balance",
    label: "Monthly balance",
    description: "Account balance coverage for monthly expenses.",
    icon: Wallet,
  },
] as const;

export type ScoreKey = (typeof SCORE_ITEMS)[number]["key"];

export type FinancialHealthSnapshot = {
  score: number | null;
  isReady: boolean;
  activity: {
    completedTransactions: number;
    requiredTransactions: number;
  };
  status: {
    label: string;
    className: string;
  };
  scoreParts: Record<ScoreKey, number>;
};

/**
 * A single transaction can make a ratio look perfect (for example, one income
 * entry with no recorded expenses). Wait for a small, completed sample before
 * presenting a financial-health score as meaningful.
 */
export const MINIMUM_COMPLETED_TRANSACTIONS = 3;

type FinancialHealthInput = {
  balances: number[];
  transactions: Array<{
    type: "INCOME" | "EXPENSE";
    amount: number;
    isRecurring: boolean;
    date: Date | string;
  }>;
  budgetAmount: number | null;
  referenceDate: Date;
};

export function calculateFinancialHealthSnapshot({
  balances,
  transactions,
  budgetAmount,
  referenceDate,
}: FinancialHealthInput): FinancialHealthSnapshot {
  const startOfMonth = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    1,
  );
  const monthlyTransactions = transactions.filter((transaction) => {
    const date = new Date(transaction.date);
    return date >= startOfMonth && date <= referenceDate;
  });
  const totalBalance = balances.reduce((total, balance) => total + balance, 0);
  const totalIncome = monthlyTransactions
    .filter((transaction) => transaction.type === "INCOME")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const totalExpenses = monthlyTransactions
    .filter((transaction) => transaction.type === "EXPENSE")
    .reduce((total, transaction) => total + transaction.amount, 0);
  const recurringExpenses = monthlyTransactions
    .filter((transaction) => transaction.type === "EXPENSE" && transaction.isRecurring)
    .reduce((total, transaction) => total + transaction.amount, 0);
  const hasMeaningfulActivity =
    monthlyTransactions.length >= MINIMUM_COMPLETED_TRANSACTIONS;
  const net = totalIncome - totalExpenses;

  const savingsRatio = totalIncome > 0 ? Math.max(net / totalIncome, 0) : 0;
  const expenseRatio = totalIncome > 0 ? totalExpenses / totalIncome : 1;
  const recurringRatio =
    totalIncome > 0 ? recurringExpenses / totalIncome : recurringExpenses > 0 ? 1 : 0;
  const balanceCoverage =
    totalExpenses > 0 ? totalBalance / totalExpenses : totalBalance > 0 ? 3 : 0;
  const budgetUsage =
    budgetAmount && budgetAmount > 0 ? totalExpenses / budgetAmount : null;

  const scoreParts: Record<ScoreKey, number> = {
    savings: clampScore((savingsRatio / 0.2) * 30, 0, 30),
    spending: clampScore((1 - expenseRatio / 0.9) * 25, 0, 25),
    budget:
      budgetUsage === null
        ? 10
        : clampScore((1 - Math.max(budgetUsage - 0.8, 0) / 0.5) * 20, 0, 20),
    recurring: clampScore((1 - recurringRatio / 0.35) * 15, 0, 15),
    balance: clampScore((balanceCoverage / 3) * 10, 0, 10),
  };

  if (!hasMeaningfulActivity) {
    return {
      score: null,
      isReady: false,
      activity: {
        completedTransactions: monthlyTransactions.length,
        requiredTransactions: MINIMUM_COMPLETED_TRANSACTIONS,
      },
      status: getInsufficientDataStatus(),
      scoreParts: { savings: 0, spending: 0, budget: 0, recurring: 0, balance: 0 },
    };
  }

  const score = Math.round(Object.values(scoreParts).reduce((total, part) => total + part, 0));
  return {
    score,
    isReady: true,
    activity: {
      completedTransactions: monthlyTransactions.length,
      requiredTransactions: MINIMUM_COMPLETED_TRANSACTIONS,
    },
    status: getScoreStatus(score),
    scoreParts,
  };
}

export async function getFinancialHealthSnapshot(userId: string) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [accounts, transactions, budget] = await Promise.all([
    db.account.findMany({
      where: { userId },
      select: { balance: true },
    }),
    db.transaction.findMany({
      where: {
        userId,
        status: "COMPLETED",
        date: {
          gte: startOfMonth,
          lte: now,
        },
      },
      select: {
        type: true,
        amount: true,
        isRecurring: true,
        date: true,
      },
    }),
    db.budget.findUnique({
      where: { userId },
      select: { amount: true },
    }),
  ]);

  return calculateFinancialHealthSnapshot({
    balances: accounts.map((account) => Number(account.balance)),
    transactions: transactions.map((transaction) => ({
      type: transaction.type,
      amount: Number(transaction.amount),
      isRecurring: transaction.isRecurring,
      date: transaction.date,
    })),
    budgetAmount: budget ? Number(budget.amount) : null,
    referenceDate: now,
  });
}

export function getMaxScore(key: ScoreKey) {
  const scores: Record<ScoreKey, number> = {
    savings: 30,
    spending: 25,
    budget: 20,
    recurring: 15,
    balance: 10,
  };

  return scores[key];
}

function clampScore(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function getScoreStatus(score: number) {
  if (score >= 80) {
    return { label: "Excellent", className: "text-green-600" };
  }

  if (score >= 65) {
    return { label: "Good", className: "text-emerald-600" };
  }

  if (score >= 45) {
    return { label: "Needs Attention", className: "text-amber-600" };
  }

  return { label: "At Risk", className: "text-red-600" };
}

function getInsufficientDataStatus() {
  return {
    label: "Insufficient Data",
    className: "text-violet-700",
  };
}
