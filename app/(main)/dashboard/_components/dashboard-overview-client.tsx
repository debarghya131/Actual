"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { CalendarDays, CirclePlus, List, TrendingUp } from "lucide-react";

import BudgetProgress from "./budget-progress";
import DashboardOverview from "./transaction-overview";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DashboardPreferences } from "@/lib/dashboard-preferences";

type DashboardOverviewClientProps = {
  budget: {
    id: string;
    amount: number;
  } | null;
  accounts: {
    id: string;
    name: string;
    type: "CURRENT" | "SAVINGS" | "CASH";
    balance: number;
    isDefault: boolean;
  }[];
  transactions: {
    id: string;
    accountId: string;
    type: "INCOME" | "EXPENSE";
    amount: number;
    description: string | null;
    date: string;
    category: string | null;
    status: "PENDING" | "COMPLETED" | "FAILED";
    isRecurring: boolean;
    recurringInterval: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY" | null;
    nextRecurringDate: string | null;
  }[];
  preferences: DashboardPreferences;
};

export default function DashboardOverviewClient({
  budget,
  accounts,
  transactions,
  preferences,
}: DashboardOverviewClientProps) {
  const currentMonthKey = format(new Date(), "yyyy-MM");
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const monthOptions = useMemo(() => {
    const monthKeys = new Set([currentMonthKey, selectedMonth]);
    for (const transaction of transactions) {
      monthKeys.add(format(new Date(transaction.date), "yyyy-MM"));
    }

    return Array.from(monthKeys)
      .sort((left, right) => right.localeCompare(left))
      .map((value) => ({
        value,
        label: format(new Date(`${value}-01T12:00:00`), "MMMM yyyy"),
      }));
  }, [currentMonthKey, selectedMonth, transactions]);
  const selectedMonthLabel = monthOptions.find((month) => month.value === selectedMonth)?.label ?? selectedMonth;
  const monthExpenses = useMemo(
    () =>
      transactions
        .filter(
          (transaction) =>
            transaction.status === "COMPLETED" &&
            transaction.type === "EXPENSE" &&
            format(new Date(transaction.date), "yyyy-MM") === selectedMonth,
        )
        .reduce((total, transaction) => total + transaction.amount, 0),
    [selectedMonth, transactions],
  );
  const configuredTarget = Number(preferences.monthlyBudgetTargets[selectedMonth]);
  const budgetAmount = Number.isFinite(configuredTarget) && configuredTarget > 0
    ? configuredTarget
    : budget?.amount ?? 0;

  return (
    <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:min-h-0 space-y-3.5 sm:space-y-4">
      <section className="flex flex-col gap-3 rounded-2xl border border-violet-100 bg-white/90 p-3 shadow-[0_12px_32px_-24px_rgba(109,40,217,0.2)] sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
            <CalendarDays className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900">Dashboard period</p>
            <p className="truncate text-[11px] text-slate-500">Every summary, alert, and breakdown follows this month.</p>
          </div>
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="data-[size=default]:!h-10 h-10 w-full min-w-[148px] rounded-xl border-violet-200 bg-violet-50/60 text-xs font-semibold text-violet-800 min-[440px]:w-auto">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((month) => (
                <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex">
          <Button asChild variant="outline" className="h-9 rounded-xl border-violet-200 text-xs text-violet-800 hover:bg-violet-50">
            <Link href="/dashboard/transaction/create?type=EXPENSE"><CirclePlus className="mr-1.5 h-3.5 w-3.5" />Expense</Link>
          </Button>
          <Button asChild variant="outline" className="h-9 rounded-xl border-violet-200 text-xs text-violet-800 hover:bg-violet-50">
            <Link href="/dashboard/transaction/create?type=INCOME"><TrendingUp className="mr-1.5 h-3.5 w-3.5" />Income</Link>
          </Button>
          <Button asChild variant="outline" className="h-9 rounded-xl border-violet-200 text-xs text-violet-800 hover:bg-violet-50">
            <Link href="/dashboard/transaction/create"><List className="mr-1.5 h-3.5 w-3.5" />History</Link>
          </Button>
        </div>
      </section>
      <BudgetProgress
        initialBudget={budgetAmount > 0 ? { id: budget?.id ?? "planned-budget", amount: budgetAmount } : null}
        currentExpenses={monthExpenses}
        monthLabel={selectedMonthLabel}
      />

      <DashboardOverview
        accounts={accounts}
        transactions={transactions}
        preferences={preferences}
        selectedMonth={selectedMonth}
        selectedMonthLabel={selectedMonthLabel}
        budgetTarget={budgetAmount}
      />
    </div>
  );
}
