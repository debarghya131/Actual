"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { format, subMonths } from "date-fns";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  ChevronRight,
  Landmark,
  Layers,
  PiggyBank,
  Receipt,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";

type DashboardAccount = {
  id: string;
  name: string;
  isDefault: boolean;
  balance?: number;
};

type DashboardTransaction = {
  id: string;
  accountId: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  description: string | null;
  date: string;
  category: string | null;
  status?: "PENDING" | "COMPLETED" | "FAILED";
  isRecurring?: boolean;
  recurringInterval?: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY" | null;
  nextRecurringDate?: string | null;
};

type DashboardOverviewProps = {
  accounts: DashboardAccount[];
  transactions: DashboardTransaction[];
  preferences: {
    savingsGoalTargets: Record<string, string>;
    categoryTargetsByMonth: Record<string, Record<string, string>>;
  };
  selectedMonth?: string;
  selectedMonthLabel?: string;
  referenceMonthKey?: string;
  budgetTarget?: number;
};

type ExpenseBreakdown = {
  category: string;
  label: string;
  amount: number;
  target: number;
};

function normalizeCategoryKey(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase() || "uncategorized";
}

function monthDate(monthKey: string) {
  return new Date(`${monthKey}-01T12:00:00`);
}

function isCompleted(transaction: DashboardTransaction) {
  return (transaction.status ?? "COMPLETED") === "COMPLETED";
}

export function DashboardOverview({
  accounts,
  transactions,
  preferences,
  selectedMonth,
  selectedMonthLabel,
  referenceMonthKey,
  budgetTarget = 0,
}: DashboardOverviewProps) {
  const activeMonth = selectedMonth ?? referenceMonthKey ?? format(new Date(), "yyyy-MM");
  const activeMonthLabel = selectedMonthLabel ?? format(monthDate(activeMonth), "MMMM yyyy");
  const [selectedAccountId, setSelectedAccountId] = useState(
    accounts.find((account) => account.isDefault)?.id ?? accounts[0]?.id ?? "",
  );
  const [today] = useState(() => new Date());
  const completedTransactions = useMemo(
    () => transactions.filter(isCompleted),
    [transactions],
  );
  const monthTransactions = useMemo(
    () => completedTransactions.filter(
      (transaction) => format(new Date(transaction.date), "yyyy-MM") === activeMonth,
    ),
    [activeMonth, completedTransactions],
  );
  const { income, expenses } = useMemo(
    () => monthTransactions.reduce(
      (totals, transaction) => ({
        income: totals.income + (transaction.type === "INCOME" ? transaction.amount : 0),
        expenses: totals.expenses + (transaction.type === "EXPENSE" ? transaction.amount : 0),
      }),
      { income: 0, expenses: 0 },
    ),
    [monthTransactions],
  );
  const savings = Math.max(income - expenses, 0);
  const savingsRate = income > 0 ? Math.max(((income - expenses) / income) * 100, 0) : 0;
  const savingsGoal = Number(preferences.savingsGoalTargets[activeMonth] || 0);
  const goalProgress = savingsGoal > 0 ? Math.min((savings / savingsGoal) * 100, 100) : 0;
  const categoryTargets = useMemo(
    () => preferences.categoryTargetsByMonth[activeMonth] ?? {},
    [activeMonth, preferences.categoryTargetsByMonth],
  );
  const netWorth = accounts.reduce((total, account) => total + Number(account.balance ?? 0), 0);

  const recentTransactions = useMemo(
    () => monthTransactions
      .filter((transaction) => !selectedAccountId || transaction.accountId === selectedAccountId)
      .sort((left, right) => new Date(right.date).getTime() - new Date(left.date).getTime())
      .slice(0, 8),
    [monthTransactions, selectedAccountId],
  );

  const expenseBreakdown = useMemo<ExpenseBreakdown[]>(() => {
    const amountByCategory: Record<string, number> = {};
    const labelByCategory: Record<string, string> = {};
    for (const transaction of monthTransactions) {
      if (transaction.type !== "EXPENSE") continue;
      const category = normalizeCategoryKey(transaction.category);
      amountByCategory[category] = (amountByCategory[category] ?? 0) + transaction.amount;
      labelByCategory[category] ||= transaction.category ?? "Uncategorized";
    }

    const targetByCategory = Object.fromEntries(
      Object.entries(categoryTargets).flatMap(([category, value]) => {
        const target = Number(value);
        return Number.isFinite(target) && target > 0
          ? [[normalizeCategoryKey(category), target]]
          : [];
      }),
    ) as Record<string, number>;

    return Object.entries(amountByCategory)
      .map(([category, amount]) => ({
        category,
        label: labelByCategory[category] ?? category,
        amount,
        target: targetByCategory[category] ?? 0,
      }))
      .sort((left, right) => right.amount - left.amount);
  }, [categoryTargets, monthTransactions]);

  const trend = useMemo(() => {
    const start = monthDate(activeMonth);
    return Array.from({ length: 6 }, (_, index) => {
      const date = subMonths(start, 5 - index);
      const key = format(date, "yyyy-MM");
      const totals = completedTransactions.reduce(
        (value, transaction) => {
          if (format(new Date(transaction.date), "yyyy-MM") !== key) return value;
          if (transaction.type === "INCOME") value.income += transaction.amount;
          else value.expenses += transaction.amount;
          return value;
        },
        { income: 0, expenses: 0 },
      );
      return { key, label: format(date, "MMM"), ...totals };
    });
  }, [activeMonth, completedTransactions]);
  const trendMaximum = Math.max(1, ...trend.flatMap((month) => [month.income, month.expenses]));

  const upcomingRecurring = useMemo(
    () => transactions
      .filter((transaction) => transaction.isRecurring && transaction.nextRecurringDate)
      .filter((transaction) => new Date(transaction.nextRecurringDate!).getTime() >= today.getTime())
      .sort((left, right) => new Date(left.nextRecurringDate!).getTime() - new Date(right.nextRecurringDate!).getTime())
      .slice(0, 4),
    [today, transactions],
  );

  const alerts = useMemo(() => {
    const nextAlerts: Array<{ title: string; detail: string; tone: "rose" | "amber" | "violet" }> = [];
    if (budgetTarget > 0 && expenses >= budgetTarget) {
      nextAlerts.push({
        title: "Monthly budget exceeded",
        detail: `${formatCurrency(expenses - budgetTarget)} over your ${activeMonthLabel} limit.`,
        tone: "rose",
      });
    } else if (budgetTarget > 0 && expenses / budgetTarget >= 0.8) {
      nextAlerts.push({
        title: "Budget limit approaching",
        detail: `${((expenses / budgetTarget) * 100).toFixed(0)}% of this month’s budget is used.`,
        tone: "amber",
      });
    }

    const overspentCategory = expenseBreakdown.find(
      (expense) => expense.target > 0 && expense.amount > expense.target,
    );
    if (overspentCategory) {
      nextAlerts.push({
        title: `${overspentCategory.label} is over plan`,
        detail: `${formatCurrency(overspentCategory.amount - overspentCategory.target)} above its category cap.`,
        tone: "rose",
      });
    }

    const negativeAccount = accounts.find((account) => Number(account.balance ?? 0) < 0);
    if (negativeAccount) {
      nextAlerts.push({
        title: `${negativeAccount.name} has a negative balance`,
        detail: `Current balance: ${formatCurrency(Number(negativeAccount.balance))}.`,
        tone: "amber",
      });
    }

    if (nextAlerts.length === 0) {
      nextAlerts.push({
        title: "Finances are on track",
        detail: "No budget or balance alerts for the selected month.",
        tone: "violet",
      });
    }
    return nextAlerts.slice(0, 3);
  }, [accounts, activeMonthLabel, budgetTarget, expenseBreakdown, expenses]);

  return (
    <section className="space-y-3.5 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-violet-600" />
          <h2 className="text-xs font-semibold uppercase tracking-tight text-slate-900">{activeMonthLabel} overview</h2>
        </div>
        <p className="rounded-full border border-violet-100 bg-violet-50 px-2.5 py-1 text-[10px] font-semibold text-violet-700">All figures use this month</p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-5">
        <StatCard title="Income" icon={TrendingUp} iconClassName="bg-emerald-50 text-emerald-600" value={formatCurrency(income)} detail="Monthly inflow" />
        <StatCard title="Expenses" icon={TrendingDown} iconClassName="bg-rose-50 text-rose-600" value={formatCurrency(expenses)} detail="Monthly outflow" />
        <StatCard title="Saving rate" icon={PiggyBank} iconClassName="bg-violet-50 text-violet-700" value={`${savingsRate.toFixed(1)}%`} detail={savingsRate >= 20 ? "Healthy reserve" : "Needs attention"} />
        <StatCard title="Goal progress" icon={Target} iconClassName="bg-fuchsia-50 text-fuchsia-600" value={`${goalProgress.toFixed(1)}%`} detail={savingsGoal > 0 ? `${formatCurrency(Math.max(savingsGoal - savings, 0))} remaining` : "Set in Budget"} />
        <StatCard title="Net worth" icon={Landmark} iconClassName="bg-sky-50 text-sky-600" value={formatCurrency(netWorth)} detail={`${accounts.length} account${accounts.length === 1 ? "" : "s"}`} className="col-span-2 xl:col-span-1" />
      </div>

      <details className="group rounded-2xl border border-violet-100 bg-white/95 lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-slate-900 marker:hidden">
          More insights for {activeMonthLabel}
          <ChevronRight className="h-4 w-4 text-violet-700 transition group-open:rotate-90" />
        </summary>
        <div className="space-y-3 border-t border-violet-50 p-3">
          <div className="rounded-xl bg-violet-50/55 p-3">
            <p className="text-xs font-semibold text-slate-900">Cash-flow snapshot</p>
            <p className="mt-1 text-[11px] text-slate-500">Income {formatCurrency(income)} · Expenses {formatCurrency(expenses)}</p>
          </div>
          <div className="space-y-2">
            {alerts.map((alert) => <AlertItem key={alert.title} {...alert} />)}
          </div>
          <div className="rounded-xl bg-violet-50/55 p-3">
            <p className="text-xs font-semibold text-slate-900">Upcoming recurring payments</p>
            <p className="mt-1 text-[11px] text-slate-500">{upcomingRecurring.length > 0 ? `${upcomingRecurring.length} scheduled item${upcomingRecurring.length === 1 ? "" : "s"} coming up.` : "No recurring payments scheduled."}</p>
          </div>
        </div>
      </details>

      <div className="hidden gap-3.5 lg:grid lg:grid-cols-2 xl:grid-cols-3">
        <Card className="border-violet-100 bg-white/95 xl:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between px-4 py-3.5 space-y-0">
            <div>
              <CardTitle className="text-sm text-slate-900">Six-month cash flow</CardTitle>
              <p className="mt-0.5 text-[11px] text-slate-500">Income versus expenses through {activeMonthLabel}</p>
            </div>
            <span className="rounded-full bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-700">Last 6 months</span>
          </CardHeader>
          <CardContent className="px-4 pb-4 pt-1">
            <div className="flex h-36 items-end justify-between gap-2 sm:h-44 sm:gap-3">
              {trend.map((month) => (
                <div key={month.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                  <div className="flex h-full w-full items-end justify-center gap-1 sm:gap-1.5">
                    <div className="w-full max-w-4 rounded-t bg-rose-400/85" style={{ height: `${Math.max(month.expenses ? 6 : 0, (month.expenses / trendMaximum) * 100)}%` }} title={`Expenses ${formatCurrency(month.expenses)}`} />
                    <div className="w-full max-w-4 rounded-t bg-emerald-500/90" style={{ height: `${Math.max(month.income ? 6 : 0, (month.income / trendMaximum) * 100)}%` }} title={`Income ${formatCurrency(month.income)}`} />
                  </div>
                  <span className={cn("text-[10px] font-medium", month.key === activeMonth ? "text-violet-700" : "text-slate-400")}>{month.label}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-center gap-4 text-[10px] font-medium text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-rose-400" />Expenses</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-emerald-500" />Income</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-violet-100 bg-white/95">
          <CardHeader className="flex flex-row items-center gap-2 px-4 py-3.5 space-y-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600"><BellRing className="h-3.5 w-3.5" /></div>
            <div><CardTitle className="text-sm text-slate-900">Spending alerts</CardTitle><p className="text-[11px] text-slate-500">Personalized for this period</p></div>
          </CardHeader>
          <CardContent className="space-y-2 px-4 pb-4 pt-0">
            {alerts.map((alert) => <AlertItem key={alert.title} {...alert} />)}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3.5 xl:grid-cols-5">
        <Card className="flex min-w-0 flex-col overflow-hidden border-violet-100 bg-white/95 xl:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between border-b border-violet-50 px-4 py-3.5 space-y-0">
            <div className="flex items-center gap-2"><div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Receipt className="h-3.5 w-3.5" /></div><div><CardTitle className="text-sm text-slate-900">Recent transactions</CardTitle><p className="text-[11px] text-slate-500">{recentTransactions.length} in {activeMonthLabel}</p></div></div>
            <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
              <SelectTrigger className="data-[size=default]:!h-8 h-8 min-w-[124px] rounded-full border-violet-200 bg-violet-50/60 text-xs font-semibold text-violet-800"><SelectValue placeholder="All accounts" /></SelectTrigger>
              <SelectContent>{accounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>)}</SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="p-2 sm:p-3">
            {recentTransactions.length === 0 ? <EmptyState icon={Receipt} title="No transactions this month" detail="Choose a month with activity or add a transaction." href="/dashboard/transaction/create" action="Add transaction" /> : (
              <div className="space-y-1.5">
                {recentTransactions.map((transaction, index) => <Link key={transaction.id} href={`/dashboard/transaction/create?edit=${transaction.id}`} className={cn("group flex items-center justify-between gap-3 rounded-xl p-2.5 transition hover:bg-violet-50/70", index >= 4 && "hidden sm:flex")}>
                  <div className="flex min-w-0 items-center gap-2.5"><div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", transaction.type === "EXPENSE" ? "bg-rose-50 text-rose-500" : "bg-emerald-50 text-emerald-600")}>{transaction.type === "EXPENSE" ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</div><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{transaction.description || "Untitled transaction"}</p><p className="mt-0.5 truncate text-[11px] text-slate-500">{transaction.category || "Uncategorized"} · {format(new Date(transaction.date), "MMM d · h:mm a")}</p></div></div>
                  <div className={cn("shrink-0 text-sm font-bold", transaction.type === "EXPENSE" ? "text-rose-500" : "text-emerald-600")}>{transaction.type === "EXPENSE" ? "-" : "+"}{formatCurrency(transaction.amount)}</div>
                </Link>)}
              </div>
            )}
            <Button asChild variant="ghost" className="mt-2 h-9 w-full text-xs text-violet-700 hover:bg-violet-50 hover:text-violet-900"><Link href="/dashboard/transaction/create">View all transactions <ChevronRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
          </CardContent>
        </Card>

        <Card className="flex min-w-0 flex-col overflow-hidden border-violet-100 bg-white/95 xl:col-span-2">
          <CardHeader className="flex flex-row items-center gap-2 border-b border-violet-50 px-4 py-3.5 space-y-0"><div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Layers className="h-3.5 w-3.5" /></div><div><CardTitle className="text-sm text-slate-900">Expense breakdown</CardTitle><p className="text-[11px] text-slate-500">{expenseBreakdown.length} categories in {activeMonthLabel}</p></div></CardHeader>
          <CardContent className="p-2 sm:p-3">
            {expenseBreakdown.length === 0 ? <EmptyState icon={Wallet} title="No expenses recorded" detail="Choose a month with activity or add an expense." href="/dashboard/transaction/create?type=EXPENSE" action="Add expense" /> : <div className="space-y-2">
              {expenseBreakdown.slice(0, 6).map((expense, index) => <div key={expense.category} className={index >= 4 ? "hidden sm:block" : undefined}><ExpenseItem expense={expense} /></div>)}
            </div>}
          </CardContent>
        </Card>
      </div>

      <div className="hidden gap-3.5 lg:grid lg:grid-cols-2">
        <Card className="border-violet-100 bg-white/95"><CardHeader className="flex flex-row items-center gap-2 px-4 py-3.5 space-y-0"><div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600"><CalendarClock className="h-3.5 w-3.5" /></div><div><CardTitle className="text-sm text-slate-900">Upcoming recurring payments</CardTitle><p className="text-[11px] text-slate-500">Your next scheduled income and expenses</p></div></CardHeader><CardContent className="px-4 pb-4 pt-0">
          {upcomingRecurring.length === 0 ? <p className="rounded-xl border border-dashed border-violet-200 px-3 py-5 text-center text-xs text-slate-500">No upcoming recurring transactions. Add one from a transaction’s schedule.</p> : <div className="space-y-2">{upcomingRecurring.map((transaction) => <div key={transaction.id} className="flex items-center justify-between gap-3 rounded-xl bg-violet-50/55 px-3 py-2.5"><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-900">{transaction.description || transaction.category || "Recurring transaction"}</p><p className="mt-0.5 text-[11px] text-slate-500">Due {format(new Date(transaction.nextRecurringDate!), "MMM d, yyyy · h:mm a")} · {transaction.recurringInterval?.toLowerCase()}</p></div><span className={cn("shrink-0 text-xs font-bold", transaction.type === "EXPENSE" ? "text-rose-500" : "text-emerald-600")}>{transaction.type === "EXPENSE" ? "-" : "+"}{formatCurrency(transaction.amount)}</span></div>)}</div>}
        </CardContent></Card>
        <Card className="border-violet-100 bg-white/95"><CardHeader className="flex flex-row items-center gap-2 px-4 py-3.5 space-y-0"><div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600"><Landmark className="h-3.5 w-3.5" /></div><div><CardTitle className="text-sm text-slate-900">Account balances</CardTitle><p className="text-[11px] text-slate-500">Total net worth {formatCurrency(netWorth)}</p></div></CardHeader><CardContent className="px-4 pb-4 pt-0"><div className="grid gap-2 sm:grid-cols-2">{accounts.map((account) => <div key={account.id} className="rounded-xl border border-violet-100 bg-violet-50/45 px-3 py-2.5"><p className="truncate text-xs font-semibold text-slate-900">{account.name}</p><p className={cn("mt-1 text-sm font-bold", Number(account.balance ?? 0) < 0 ? "text-rose-500" : "text-slate-900")}>{formatCurrency(Number(account.balance ?? 0))}</p></div>)}</div></CardContent></Card>
      </div>
    </section>
  );
}

function StatCard({ title, icon: Icon, iconClassName, value, detail, className }: { title: string; icon: LucideIcon; iconClassName: string; value: string; detail: string; className?: string }) {
  return <Card className={cn("border-violet-100 bg-white/95", className)}><CardContent className="min-w-0 p-3 sm:p-3.5"><div className="flex items-center gap-2"><div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", iconClassName)}><Icon className="h-3.5 w-3.5" /></div><span className="truncate text-xs font-semibold text-slate-700">{title}</span></div><p className="mt-3 truncate text-lg font-bold tracking-tight text-slate-950 sm:text-xl">{value}</p><p className="mt-1 truncate text-[11px] font-medium text-slate-500">{detail}</p></CardContent></Card>;
}

function AlertItem({ title, detail, tone }: { title: string; detail: string; tone: "rose" | "amber" | "violet" }) {
  const toneClass = { rose: "border-rose-200 bg-rose-50 text-rose-800", amber: "border-amber-200 bg-amber-50 text-amber-800", violet: "border-violet-200 bg-violet-50 text-violet-800" }[tone];
  return <div className={cn("flex gap-2 rounded-xl border p-2.5", toneClass)}><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><div className="min-w-0"><p className="text-xs font-semibold">{title}</p><p className="mt-0.5 text-[11px] leading-4 opacity-80">{detail}</p></div></div>;
}

function ExpenseItem({ expense }: { expense: ExpenseBreakdown }) {
  const usage = expense.target > 0 ? (expense.amount / expense.target) * 100 : 0;
  const overTarget = expense.target > 0 && usage > 100;
  return <div className="rounded-xl bg-violet-50/45 p-2.5"><div className="flex items-center justify-between gap-2 text-xs"><span className="truncate font-semibold capitalize text-slate-800">{expense.label}</span><span className="shrink-0 font-bold text-slate-900">{formatCurrency(expense.amount)}</span></div><Progress value={expense.target > 0 ? Math.min(usage, 100) : 100} className="mt-2 h-1.5 bg-slate-100" extraStyles={overTarget ? "bg-rose-500" : usage >= 80 ? "bg-amber-500" : "bg-emerald-500"} /><div className="mt-1 flex justify-between gap-2 text-[10px] text-slate-500"><span>{expense.target > 0 ? `Target ${formatCurrency(expense.target)}` : "No category target"}</span><span>{expense.target > 0 ? `${usage.toFixed(0)}% used` : "Tracked"}</span></div></div>;
}

function EmptyState({ icon: Icon, title, detail, href, action }: { icon: LucideIcon; title: string; detail: string; href: string; action: string }) {
  return <div className="flex min-h-44 flex-col items-center justify-center px-4 py-6 text-center"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-50 text-violet-400"><Icon className="h-5 w-5" /></div><p className="mt-3 text-sm font-semibold text-slate-700">{title}</p><p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">{detail}</p><Button asChild variant="outline" className="mt-3 h-8 border-violet-200 text-xs text-violet-800 hover:bg-violet-50"><Link href={href}>{action}</Link></Button></div>;
}

export default DashboardOverview;
