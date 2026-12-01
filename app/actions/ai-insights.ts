"use server";

import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { addMonths, format, subMonths } from "date-fns";

import { defaultCategories } from "@/data/categories";
import { enforceRateLimit } from "@/lib/arcjet";
import { getDashboardPreferences } from "@/lib/dashboard-preferences";
import { db } from "@/lib/prisma";

type KuberaChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const MAX_KUBERA_MESSAGE_LENGTH = 1_600;
const MAX_KUBERA_HISTORY_MESSAGES = 6;
const MAX_KUBERA_HISTORY_MESSAGE_LENGTH = 800;

type FinanceSnapshot = {
  monthKey: string;
  rangeLabel: string;
  accountName: string | null;
  transactionCount: number;
  currentMonthIncome: number;
  currentMonthExpenses: number;
  currentMonthNet: number;
  recentIncome: number;
  recentExpenses: number;
  recentNet: number;
  totalBalance: number;
  topExpenseCategories: Array<{ category: string; amount: number }>;
  currentMonthTopExpenseCategories: Array<{ category: string; amount: number }>;
  topIncomeCategories: Array<{ category: string; amount: number }>;
};

export type KuberaContextInput = {
  monthKey?: string;
  accountId?: string;
};

export type KuberaInsightsResult = {
  context: {
    monthKey: string;
    rangeLabel: string;
    accountName: string | null;
    transactionCount: number;
  };
  isEmpty: boolean;
  insights: Array<{
    id: "spending" | "budget" | "savings" | "comparison";
    title: string;
    value: string;
    detail: string;
    tone: "rose" | "amber" | "emerald" | "violet";
  }>;
};

const categoryNameById = defaultCategories.reduce<Record<string, string>>(
  (acc, category) => {
    acc[category.id] = category.name;
    return acc;
  },
  {}
);

function toCategoryLabel(categoryId: string | null | undefined) {
  const normalized = (categoryId ?? "").trim().toLowerCase();

  if (!normalized) {
    return "Uncategorized";
  }

  return categoryNameById[normalized] ?? normalized
    .replace(/-/g, " ")
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatCategorySummary(items: Array<{ category: string; amount: number }>) {
  if (items.length === 0) {
    return "None";
  }

  return items
    .map((item) => `${item.category}: INR ${item.amount.toFixed(2)}`)
    .join(", ");
}

function getFallbackKuberaReply(message: string, snapshot: FinanceSnapshot) {
  const lowerMessage = message.toLowerCase();
  const highestExpense = snapshot.topExpenseCategories[0];

  if (lowerMessage.includes("save")) {
    return `Your recent net cash flow is INR ${snapshot.recentNet.toFixed(
      2
    )}. To strengthen savings, protect your monthly surplus first and review ${
      highestExpense?.category ?? "your top expense categories"
    } for the easiest reduction opportunity.`;
  }

  if (
    lowerMessage.includes("overspend") ||
    lowerMessage.includes("expense") ||
    lowerMessage.includes("spend")
  ) {
    return highestExpense
      ? `${highestExpense.category} is your highest recent expense category at INR ${highestExpense.amount.toFixed(
          2
        )}. Start there if you want the fastest spending improvement.`
      : `Your recent expenses total INR ${snapshot.recentExpenses.toFixed(
          2
        )}. I can help you break down where that money is going.`;
  }

  if (lowerMessage.includes("budget")) {
    return `Your current month net is INR ${snapshot.currentMonthNet.toFixed(
      2
    )}. A practical budget move is to cap ${
      highestExpense?.category ?? "your largest expense area"
    } first, then protect a fixed savings amount before other discretionary spending.`;
  }

  return `You currently have INR ${snapshot.totalBalance.toFixed(
    2
  )} across accounts and a recent net cash flow of INR ${snapshot.recentNet.toFixed(
    2
  )}. Ask me about spending, savings, budget planning, or category-wise analysis and I will guide you.`;
}

async function resolveKuberaContext(userId: string, input?: KuberaContextInput) {
  const fallbackMonthKey = format(new Date(), "yyyy-MM");
  const monthKey = typeof input?.monthKey === "string" && /^\d{4}-\d{2}$/.test(input.monthKey)
    ? input.monthKey
    : fallbackMonthKey;
  const monthStart = new Date(`${monthKey}-01T00:00:00.000Z`);

  if (Number.isNaN(monthStart.getTime())) {
    throw new Error("Choose a valid month.");
  }

  const rawAccountId = typeof input?.accountId === "string" ? input.accountId : "all";
  if (rawAccountId === "all") {
    return { monthKey, monthStart, accountId: undefined, accountName: null };
  }

  const account = await db.account.findFirst({
    where: { id: rawAccountId, userId },
    select: { id: true, name: true },
  });

  if (!account) {
    throw new Error("Selected account is unavailable.");
  }

  return { monthKey, monthStart, accountId: account.id, accountName: account.name };
}

async function getFinanceSnapshot(
  userId: string,
  contextInput?: KuberaContextInput,
): Promise<FinanceSnapshot> {
  const context = await resolveKuberaContext(userId, contextInput);
  const monthEnd = addMonths(context.monthStart, 1);
  const recentStart = subMonths(context.monthStart, 2);
  const transactionAccountFilter = context.accountId ? { accountId: context.accountId } : {};
  const accountFilter = context.accountId ? { id: context.accountId } : {};

  const [accountBalance, recentBreakdown, currentMonthTotals, currentMonthBreakdown, transactionCount] = await Promise.all([
    db.account.aggregate({
      where: { userId, ...accountFilter },
      _sum: { balance: true },
    }),
    db.transaction.groupBy({
      by: ["type", "category"],
      where: {
        userId,
        ...transactionAccountFilter,
        status: "COMPLETED",
        date: {
          gte: recentStart,
          lt: monthEnd,
        },
      },
      _sum: { amount: true },
    }),
    db.transaction.groupBy({
      by: ["type"],
      where: {
        userId,
        ...transactionAccountFilter,
        status: "COMPLETED",
        date: {
          gte: context.monthStart,
          lt: monthEnd,
        },
      },
      _sum: { amount: true },
    }),
    db.transaction.groupBy({
      by: ["type", "category"],
      where: {
        userId,
        ...transactionAccountFilter,
        status: "COMPLETED",
        date: {
          gte: context.monthStart,
          lt: monthEnd,
        },
      },
      _sum: { amount: true },
    }),
    db.transaction.count({
      where: {
        userId,
        ...transactionAccountFilter,
        status: "COMPLETED",
        date: { gte: context.monthStart, lt: monthEnd },
      },
    }),
  ]);

  const totalBalance = Number(accountBalance._sum.balance ?? 0);
  const recentIncome = recentBreakdown
    .filter((transaction) => transaction.type === "INCOME")
    .reduce(
      (sum, transaction) => sum + Number(transaction._sum.amount ?? 0),
      0,
    );
  const recentExpenses = recentBreakdown
    .filter((transaction) => transaction.type === "EXPENSE")
    .reduce(
      (sum, transaction) => sum + Number(transaction._sum.amount ?? 0),
      0,
  );
  const currentMonthIncome = Number(
    currentMonthTotals.find((transaction) => transaction.type === "INCOME")
      ?._sum.amount ?? 0,
  );
  const currentMonthExpenses = Number(
    currentMonthTotals.find((transaction) => transaction.type === "EXPENSE")
      ?._sum.amount ?? 0,
  );

  const topExpenseCategories = recentBreakdown
    .filter((transaction) => transaction.type === "EXPENSE")
    .map((transaction) => ({
      category: toCategoryLabel(transaction.category),
      amount: Number(transaction._sum.amount ?? 0),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const topIncomeCategories = recentBreakdown
    .filter((transaction) => transaction.type === "INCOME")
    .map((transaction) => ({
      category: toCategoryLabel(transaction.category),
      amount: Number(transaction._sum.amount ?? 0),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  const currentMonthTopExpenseCategories = currentMonthBreakdown
    .filter((transaction) => transaction.type === "EXPENSE")
    .map((transaction) => ({
      category: toCategoryLabel(transaction.category),
      amount: Number(transaction._sum.amount ?? 0),
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  return {
    monthKey: context.monthKey,
    rangeLabel: format(context.monthStart, "MMMM yyyy"),
    accountName: context.accountName,
    transactionCount,
    currentMonthIncome,
    currentMonthExpenses,
    currentMonthNet: currentMonthIncome - currentMonthExpenses,
    recentIncome,
    recentExpenses,
    recentNet: recentIncome - recentExpenses,
    totalBalance,
    topExpenseCategories,
    currentMonthTopExpenseCategories,
    topIncomeCategories,
  };
}

export async function getKuberaInsights(
  contextInput?: KuberaContextInput,
): Promise<KuberaInsightsResult> {
  const { userId: clerkUserId } = await auth();
  if (!clerkUserId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({ where: { clerkUserId } });
  if (!user) throw new Error("User not found");

  const [snapshot, preferences, budget] = await Promise.all([
    getFinanceSnapshot(user.id, contextInput),
    getDashboardPreferences(user.id),
    db.budget.findUnique({ where: { userId: user.id }, select: { amount: true } }),
  ]);
  const selectedBudget = Number(preferences.monthlyBudgetTargets[snapshot.monthKey] ?? budget?.amount ?? 0);
  const topExpense = snapshot.currentMonthTopExpenseCategories[0];
  const expenseShare = snapshot.currentMonthExpenses > 0 && topExpense
    ? (topExpense.amount / snapshot.currentMonthExpenses) * 100
    : 0;
  const savingsRate = snapshot.currentMonthIncome > 0
    ? Math.max((snapshot.currentMonthNet / snapshot.currentMonthIncome) * 100, 0)
    : 0;
  const budgetUsage = selectedBudget > 0
    ? (snapshot.currentMonthExpenses / selectedBudget) * 100
    : 0;

  return {
    context: {
      monthKey: snapshot.monthKey,
      rangeLabel: snapshot.rangeLabel,
      accountName: snapshot.accountName,
      transactionCount: snapshot.transactionCount,
    },
    isEmpty: snapshot.transactionCount === 0,
    insights: [
      {
        id: "spending",
        title: "Top spending category",
        value: topExpense ? `₹${topExpense.amount.toFixed(0)}` : "No expenses",
        detail: topExpense
          ? `${topExpense.category} represents ${expenseShare.toFixed(0)}% of recorded expenses.`
          : "Add expenses to reveal category patterns.",
        tone: "rose",
      },
      {
        id: "budget",
        title: "Budget usage",
        value: selectedBudget > 0 ? `${budgetUsage.toFixed(0)}%` : "Not set",
        detail: selectedBudget > 0
          ? `₹${Math.max(selectedBudget - snapshot.currentMonthExpenses, 0).toFixed(0)} remains from your budget.`
          : "Set a monthly budget to monitor usage.",
        tone: budgetUsage >= 100 ? "rose" : budgetUsage >= 80 ? "amber" : "violet",
      },
      {
        id: "savings",
        title: "Savings pace",
        value: `${savingsRate.toFixed(1)}%`,
        detail: snapshot.currentMonthIncome > 0
          ? `Net cash flow is ₹${snapshot.currentMonthNet.toFixed(0)} for ${snapshot.rangeLabel}.`
          : "Record income to calculate a savings rate.",
        tone: savingsRate >= 20 ? "emerald" : "amber",
      },
      {
        id: "comparison",
        title: "Three-month context",
        value: `₹${snapshot.recentExpenses.toFixed(0)}`,
        detail: `Expenses across the selected month and prior two months.`,
        tone: "violet",
      },
    ],
  };
}

export async function chatWithKubera({
  message,
  history,
  context,
}: {
  message: string;
  history: KuberaChatMessage[];
  context?: KuberaContextInput;
}) {
  if (typeof message !== "string") {
    throw new Error("Please enter a valid message.");
  }

  const trimmedMessage = message.trim();

  if (!trimmedMessage) {
    throw new Error("Please enter a message.");
  }

  if (trimmedMessage.length > MAX_KUBERA_MESSAGE_LENGTH) {
    throw new Error("Please keep your message under 1,600 characters.");
  }

  const recentHistory = (Array.isArray(history) ? history : [])
    .filter(
      (entry): entry is KuberaChatMessage =>
        typeof entry?.content === "string" &&
        (entry.role === "user" || entry.role === "assistant"),
    )
    .slice(-MAX_KUBERA_HISTORY_MESSAGES)
    .map((entry) => ({
      role: entry.role,
      content: entry.content.trim().slice(0, MAX_KUBERA_HISTORY_MESSAGE_LENGTH),
    }))
    .filter((entry) => entry.content.length > 0);

  const { userId: clerkUserId } = await auth();
  if (!clerkUserId) {
    throw new Error("Unauthorized");
  }

  await enforceRateLimit("chatWithKubera", clerkUserId);

  const user = await db.user.findUnique({
    where: { clerkUserId },
  });

  if (!user) {
    throw new Error("User not found");
  }

  const snapshot = await getFinanceSnapshot(user.id, context);
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return {
      reply: getFallbackKuberaReply(trimmedMessage, snapshot),
    };
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || "gemini-2.0-flash",
  });

  const accountContext = snapshot.accountName ? `Account: ${snapshot.accountName}` : "All accounts";
  const recentConversation = recentHistory
    .map((entry) =>
      `${entry.role === "user" ? "User" : "Kubera"}: ${entry.content}`
    )
    .join("\n");

  const prompt = `
You are Kubera, a calm personal finance guide inside a finance dashboard.
Stay focused on savings, budgeting, cash flow, categories, and financial decisions.
Do not drift into unrelated life coaching topics.
Use simple language, mention INR, and keep the response under 140 words.
If helpful, use at most 3 short bullet points.

Current user financial snapshot:
- Selected month: ${snapshot.rangeLabel}
- Scope: ${accountContext}
- Data source: ${snapshot.transactionCount} completed transactions
- Current month income: INR ${snapshot.currentMonthIncome.toFixed(2)}
- Current month expenses: INR ${snapshot.currentMonthExpenses.toFixed(2)}
- Current month net: INR ${snapshot.currentMonthNet.toFixed(2)}
- Last 90 days income: INR ${snapshot.recentIncome.toFixed(2)}
- Last 90 days expenses: INR ${snapshot.recentExpenses.toFixed(2)}
- Last 90 days net: INR ${snapshot.recentNet.toFixed(2)}
- Total account balance: INR ${snapshot.totalBalance.toFixed(2)}
- Top expense categories: ${formatCategorySummary(snapshot.topExpenseCategories)}
- Top income categories: ${formatCategorySummary(snapshot.topIncomeCategories)}

Recent conversation:
${recentConversation || "No previous messages."}

Latest user message:
${trimmedMessage}
`;

  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();

    return {
      reply: text || getFallbackKuberaReply(trimmedMessage, snapshot),
    };
  } catch (error) {
    console.error("Kubera chat failed:", error);

    return {
      reply: getFallbackKuberaReply(trimmedMessage, snapshot),
    };
  }
}
