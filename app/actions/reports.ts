"use server";

import { auth } from "@clerk/nextjs/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

import { enforceRateLimit } from "@/lib/arcjet";
import { db } from "@/lib/prisma";
import { getMonthlyReportsForUser } from "@/lib/reports-data";

async function getAuthenticatedUser() {
  const { userId: clerkUserId } = await auth();
  if (!clerkUserId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId },
    select: { id: true },
  });
  if (!user) throw new Error("User not found");
  return { user, clerkUserId };
}

export async function getReportsForAccount(accountId: string) {
  const { user } = await getAuthenticatedUser();

  if (accountId !== "all") {
    const account = await db.account.findFirst({
      where: { id: accountId, userId: user.id },
      select: { id: true },
    });
    if (!account) throw new Error("Account not found");
  }

  return getMonthlyReportsForUser(user.id, accountId);
}

export async function generateMonthlyReportInsight({
  monthKey,
  accountId = "all",
}: {
  monthKey: string;
  accountId?: string;
}) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new Error("Invalid report month");

  const { user, clerkUserId } = await getAuthenticatedUser();
  await enforceRateLimit("generateMonthlyReportInsight", clerkUserId);

  const reports = await getMonthlyReportsForUser(user.id, accountId);
  const report = reports.find((item) => item.monthKey === monthKey);
  if (!report) throw new Error("Report not found");

  const fingerprint = JSON.stringify(report);
  const scopeId = accountId || "all";
  const cached = await db.monthlyReportInsight.findUnique({
    where: { userId_scopeId_monthKey: { userId: user.id, scopeId, monthKey } },
  });

  if (cached?.fingerprint === fingerprint) return { summary: cached.summary, cached: true };

  const fallback = `${report.monthLabel}: income was ₹${report.totalIncome.toFixed(2)}, expenses were ₹${report.totalExpenses.toFixed(2)}, leaving a net of ₹${(report.totalIncome - report.totalExpenses).toFixed(2)}. Focus first on ${report.categories[0]?.category ?? "your largest expense category"}.`;
  const apiKey = process.env.GEMINI_API_KEY;
  let summary = fallback;

  if (apiKey) {
    try {
      const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({
        model: process.env.GEMINI_MODEL || "gemini-2.0-flash",
      });
      const response = await model.generateContent(`You are a concise personal finance analyst. Write one actionable summary under 85 words using INR. Month: ${report.monthLabel}. Income: ₹${report.totalIncome}. Expenses: ₹${report.totalExpenses}. Net: ₹${report.totalIncome - report.totalExpenses}. Budget: ${report.budgetTarget ? `₹${report.budgetTarget}` : "not set"}. Expense categories: ${report.categories.slice(0, 5).map((item) => `${item.category} ₹${item.amount}`).join(", ")}.`);
      summary = response.response.text().trim() || fallback;
    } catch {
      summary = fallback;
    }
  }

  await db.monthlyReportInsight.upsert({
    where: { userId_scopeId_monthKey: { userId: user.id, scopeId, monthKey } },
    update: { fingerprint, summary },
    create: { userId: user.id, scopeId, monthKey, fingerprint, summary },
  });

  return { summary, cached: false };
}
