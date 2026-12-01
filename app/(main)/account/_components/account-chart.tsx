"use client";

import dynamic from "next/dynamic";
import { useMemo, useRef, useState } from "react";
import { BarChart3, Download, List, Printer, X } from "lucide-react";
import { getAnalyticsCategoryTransactions, getAnalyticsSummary } from "@/app/actions/analytics";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { defaultCategories } from "@/data/categories";
import { getFallbackCategoryColor } from "@/lib/categories";
import { formatCurrency } from "@/lib/currency";
import {
  ANALYTICS_DATE_RANGES,
  buildAnalyticsSummary,
  type AnalyticsDateRange,
  type AnalyticsSummary,
} from "@/lib/analytics";
import useFetch from "@/hooks/use-fetch";

const TransactionBarChart = dynamic(
  () => import("./analytics-charts").then((module) => module.TransactionBarChart),
  {
    ssr: false,
    loading: () => <div className="h-full rounded-xl border border-violet-100 bg-violet-50/40 animate-pulse" />,
  },
);

const CategoryDonutChart = dynamic(
  () => import("./analytics-charts").then((module) => module.CategoryDonutChart),
  {
    ssr: false,
    loading: () => <div className="h-full rounded-full border border-violet-100 bg-violet-50/60 animate-pulse" />,
  },
);

type AccountChartTransaction = {
  accountId?: string;
  date: Date | string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  category?: string | null;
};

type AccountChartAccount = {
  id: string;
  name: string;
};

type CategoryBreakdownItem = {
  id: string;
  category: string;
  amount: number;
  share: number;
  color: string;
  isAnomaly?: boolean;
};

const categoryLookup = defaultCategories.reduce<
  Record<
    string,
    {
      id: string;
      name: string;
      type: "INCOME" | "EXPENSE";
      color: string;
    }
  >
>((acc, category) => {
  acc[category.id] = {
    id: category.id,
    name: category.name,
    type: category.type as "INCOME" | "EXPENSE",
    color: category.color,
  };
  return acc;
}, {});

function getFallbackCategoryLabel(category?: string | null) {
  const value = (category ?? "").trim().replace(/-/g, " ");
  if (!value) {
    return "Uncategorized";
  }

  return value
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

export function AccountChart({
  accounts = [],
  initialData,
  referenceDate,
  customCategories = [],
  localTransactions,
}: {
  accounts?: AccountChartAccount[];
  initialData: AnalyticsSummary;
  referenceDate?: string;
  customCategories?: Array<{
    id: string;
    name: string;
    type: "INCOME" | "EXPENSE";
    color: string;
  }>;
  localTransactions?: AccountChartTransaction[];
}) {
  const [accountId, setAccountId] = useState("all");
  const [dateRange, setDateRange] = useState<AnalyticsDateRange>("3M");
  const [analyticsData, setAnalyticsData] = useState(initialData);
  const [selectedCategory, setSelectedCategory] = useState<CategoryBreakdownItem | null>(null);
  const [categoryTransactions, setCategoryTransactions] = useState<Array<{ id: string; date: string; amount: number; description: string | null; type: "INCOME" | "EXPENSE" }>>([]);
  const [mobileAnalyticsSection, setMobileAnalyticsSection] = useState<
    "overview" | "categories"
  >("overview");
  const requestId = useRef(0);
  const { loading: isRefreshing, fn: fetchAnalytics } = useFetch(getAnalyticsSummary);
  const { loading: isLoadingCategory, fn: fetchCategoryTransactions } = useFetch(getAnalyticsCategoryTransactions);

  const getLocalSummary = (
    nextAccountId: string,
    nextDateRange: AnalyticsDateRange,
  ) => {
    const now = referenceDate ? new Date(referenceDate) : new Date();
    const startDate = new Date(now);
    const days = ANALYTICS_DATE_RANGES[nextDateRange].days;

    if (days) {
      startDate.setDate(startDate.getDate() - days);
      startDate.setHours(0, 0, 0, 0);
    }

    return buildAnalyticsSummary(
      (localTransactions ?? [])
        .filter((transaction) => {
          const transactionDate = new Date(transaction.date);
          return (
            (nextAccountId === "all" || transaction.accountId === nextAccountId) &&
            transactionDate <= now &&
            (!days || transactionDate >= startDate)
          );
        })
        .map((transaction) => ({
          date: new Date(transaction.date).toISOString().slice(0, 10),
          type: transaction.type,
          category: transaction.category ?? "uncategorized",
          amount: transaction.amount,
        })),
    );
  };

  const updateFilters = (nextAccountId: string, nextDateRange: AnalyticsDateRange) => {
    setAccountId(nextAccountId);
    setDateRange(nextDateRange);

    if (localTransactions) {
      setAnalyticsData(getLocalSummary(nextAccountId, nextDateRange));
      return;
    }

    const currentRequestId = requestId.current + 1;
    requestId.current = currentRequestId;

    void fetchAnalytics({ accountId: nextAccountId, dateRange: nextDateRange })
      .then((nextData) => {
        if (requestId.current === currentRequestId) {
          setAnalyticsData(nextData);
        }
      })
      .catch(() => undefined);
  };

  const exportCurrentView = () => {
    const rows = [["Period", "Income", "Expenses", "Net", "Savings rate"], [dateRange, analyticsData.totals.income.toFixed(2), analyticsData.totals.expense.toFixed(2), (analyticsData.totals.income - analyticsData.totals.expense).toFixed(2), `${analyticsData.savingsRate.toFixed(1)}%`], [], ["Category", "Type", "Amount", "Previous period"]];
    analyticsData.categoryTotals.forEach((item) => rows.push([item.category, item.type, item.amount.toFixed(2), (item.previousAmount ?? 0).toFixed(2)]));
    const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `actual-analytics-${dateRange}.csv`; link.click(); URL.revokeObjectURL(url);
  };

  const openCategory = async (item: CategoryBreakdownItem) => {
    setSelectedCategory(item); setCategoryTransactions([]);
    if (localTransactions) return;
    try { setCategoryTransactions(await fetchCategoryTransactions({ accountId, dateRange, category: item.id })); } catch { setCategoryTransactions([]); }
  };

  const mergedCategoryLookup = useMemo(() => {
    const next = { ...categoryLookup };
    for (const custom of customCategories) {
      const key = custom.id.trim().toLowerCase();
      if (!next[key]) {
        next[key] = {
          id: custom.id,
          name: custom.name,
          type: custom.type,
          color: custom.color,
        };
      }
    }
    return next;
  }, [customCategories]);

  const categoryBreakdown = useMemo(() => {
    const mapCategoryEntries = (
      type: "INCOME" | "EXPENSE",
      totalAmount: number
    ): CategoryBreakdownItem[] =>
      analyticsData.categoryTotals
        .filter((item) => item.type === type)
        .map(({ category: categoryId, amount, isAnomaly }) => {
          const categoryMeta = mergedCategoryLookup[categoryId];
          return {
            id: categoryId,
            category:
              categoryMeta && categoryMeta.type === type
                ? categoryMeta.name
                : getFallbackCategoryLabel(categoryId),
            amount,
            share: totalAmount > 0 ? (amount / totalAmount) * 100 : 0,
            color:
              categoryMeta && categoryMeta.type === type
                ? categoryMeta.color
                : getFallbackCategoryColor(categoryId),
            isAnomaly,
          };
        })
        .sort((a, b) => b.amount - a.amount);

    return {
      income: mapCategoryEntries("INCOME", analyticsData.totals.income),
      expense: mapCategoryEntries("EXPENSE", analyticsData.totals.expense),
    };
  }, [analyticsData, mergedCategoryLookup]);

  return (
    <>
      <div
        className="flex flex-1 min-h-0 min-w-0 flex-col gap-4 xl:grid xl:grid-cols-2 xl:gap-5 xl:h-full"
      >
        {/* Mobile tab switcher */}
        <div className="col-span-full grid grid-cols-2 gap-1 rounded-2xl border border-violet-100 bg-white/90 p-1 shadow-sm xl:hidden shrink-0">
          {([
            ["overview", "Overview", BarChart3],
            ["categories", "Categories", List],
          ] as const).map(([section, label, Icon]) => (
            <button
              key={section}
              type="button"
              aria-pressed={mobileAnalyticsSection === section}
              onClick={() => setMobileAnalyticsSection(section)}
              className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 text-sm font-medium transition ${
                mobileAnalyticsSection === section
                  ? "bg-violet-700 text-white shadow-sm"
                  : "text-violet-800 hover:bg-violet-50"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Card 1 — Transaction Overview (bar chart) */}
        <div
          className={`min-w-0 xl:h-full xl:min-h-0 flex flex-col ${mobileAnalyticsSection === "overview" ? "flex" : "hidden xl:flex"}`}
        >
          <Card className="flex flex-1 min-h-0 flex-col overflow-hidden border border-violet-100/90 bg-white/95 shadow-[0_16px_40px_-24px_rgba(109,40,217,0.18)] backdrop-blur-md rounded-2xl sm:rounded-3xl transition duration-300 hover:border-violet-200">
            <CardHeader className="flex flex-col gap-3 border-b border-violet-50/90 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-3.5 shrink-0 space-y-0">
              <div className="min-w-0">
                <CardTitle className="text-xs sm:text-sm font-semibold text-slate-900 leading-tight">
                  Transaction Overview
                </CardTitle>
                <p className="mt-0.5 text-[11px] text-slate-500 font-medium">
                  Income vs expenses across the selected period.
                </p>
              </div>
              <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto sm:justify-end shrink-0">
                {isRefreshing ? (
                  <span className="self-center text-[10px] font-medium text-violet-600">
                    Updating…
                  </span>
                ) : null}
                <Button type="button" variant="ghost" size="icon-sm" onClick={exportCurrentView} aria-label="Download analytics CSV"><Download className="h-3.5 w-3.5" /></Button>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => window.print()} aria-label="Print analytics"><Printer className="h-3.5 w-3.5" /></Button>
                {accounts.length > 1 ? (
                  <Select
                    value={accountId}
                    onValueChange={(value) => updateFilters(value, dateRange)}
                  >
                    <SelectTrigger className="h-8 w-full text-xs sm:w-[9rem] bg-violet-50/50 border-violet-200 rounded-xl">
                      <SelectValue placeholder="All Accounts" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Accounts</SelectItem>
                      {accounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
                <Select
                  value={dateRange}
                  onValueChange={(value) =>
                    updateFilters(accountId, value as AnalyticsDateRange)
                  }
                >
                  <SelectTrigger className="h-8 w-full text-xs sm:w-[8.5rem] bg-violet-50/50 border-violet-200 rounded-xl">
                    <SelectValue placeholder="Select range" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ANALYTICS_DATE_RANGES).map(([key, { label }]) => (
                      <SelectItem key={key} value={key} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 min-h-0 flex-col p-3 sm:p-4 gap-3 overflow-hidden">
              {/* Summary stat tiles */}
              <div className="grid grid-cols-2 gap-2 shrink-0 sm:grid-cols-3">
                <div className="min-w-0 rounded-xl border border-violet-100 bg-violet-50/55 px-1.5 py-2 text-center min-[420px]:px-2.5">
                  <p className="truncate text-[9px] font-medium uppercase tracking-wide text-violet-700/80 min-[420px]:text-[10px]">Income</p>
                  <p className="mt-0.5 whitespace-nowrap text-[clamp(0.625rem,3.2vw,0.875rem)] font-bold leading-tight tracking-tight text-emerald-600">
                    {formatCurrency(analyticsData.totals.income)}
                  </p>
                </div>
                <MetricTile label="Savings rate" value={`${analyticsData.savingsRate.toFixed(1)}%`} tone={analyticsData.savingsRate >= 0 ? "text-emerald-600" : "text-rose-600"} />
                <MetricTile label="Vs prior" value={analyticsData.comparison ? `${analyticsData.totals.expense >= analyticsData.comparison.expense ? "+" : "−"}${formatCurrency(Math.abs(analyticsData.totals.expense - analyticsData.comparison.expense))}` : "—"} tone={analyticsData.comparison && analyticsData.totals.expense > analyticsData.comparison.expense ? "text-rose-600" : "text-emerald-600"} />
                <MetricTile label={dateRange === "ALL" ? "Current budget" : "Budget used"} value={analyticsData.budget ? `${((analyticsData.budget.spent / analyticsData.budget.target) * 100).toFixed(0)}%` : "Not set"} tone={analyticsData.budget && analyticsData.budget.spent > analyticsData.budget.target ? "text-rose-600" : "text-emerald-600"} />
                <div className="min-w-0 rounded-xl border border-violet-100 bg-violet-50/55 px-1.5 py-2 text-center min-[420px]:px-2.5">
                  <p className="truncate text-[9px] font-medium uppercase tracking-wide text-violet-700/80 min-[420px]:text-[10px]">Expenses</p>
                  <p className="mt-0.5 whitespace-nowrap text-[clamp(0.625rem,3.2vw,0.875rem)] font-bold leading-tight tracking-tight text-rose-600">
                    {formatCurrency(analyticsData.totals.expense)}
                  </p>
                </div>
                <div className="min-w-0 rounded-xl border border-violet-100 bg-violet-50/55 px-1.5 py-2 text-center min-[420px]:px-2.5">
                  <p className="truncate text-[9px] font-medium uppercase tracking-wide text-violet-700/80 min-[420px]:text-[10px]">Net</p>
                  <p className={`mt-0.5 whitespace-nowrap text-[clamp(0.625rem,3.2vw,0.875rem)] font-bold leading-tight tracking-tight ${analyticsData.totals.income - analyticsData.totals.expense >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {formatCurrency(analyticsData.totals.income - analyticsData.totals.expense)}
                  </p>
                </div>
              </div>

              {/* Bar chart — fills remaining card height using absolute fill pattern */}
              <div className="relative flex-1 min-h-[16rem]">
                <div className="absolute inset-0 overflow-x-auto overflow-y-hidden">
                  <div className="h-full min-w-[26rem] sm:min-w-[36rem] xl:min-w-0">
                    <TransactionBarChart data={analyticsData.daily} />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Card 2 — Income & Expenses by Category */}
        <div
          className={`min-w-0 xl:h-full xl:min-h-0 flex flex-col ${mobileAnalyticsSection === "categories" ? "flex" : "hidden xl:flex"}`}
        >
          <Card className="flex flex-1 min-h-0 flex-col overflow-hidden border border-violet-100/90 bg-white/95 shadow-[0_16px_40px_-24px_rgba(109,40,217,0.18)] backdrop-blur-md rounded-2xl sm:rounded-3xl transition duration-300 hover:border-violet-200">
            <CardHeader className="border-b border-violet-50/90 px-3.5 py-3 sm:px-4 sm:py-3.5 shrink-0 space-y-0">
              <CardTitle className="text-xs sm:text-sm font-semibold text-slate-900 leading-tight">
                Income &amp; Expenses by Category
              </CardTitle>
              <p className="mt-0.5 text-[11px] text-slate-500 font-medium">
                Category breakdown for the selected period.
              </p>
            </CardHeader>
            <CardContent className="flex flex-1 min-h-0 flex-col p-3 sm:p-4 overflow-hidden">
              {/* Always side-by-side from sm+, stacked on mobile */}
              <div className="grid flex-1 min-h-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                <div className="flex flex-col min-h-[16rem] sm:min-h-0">
                  <CategoryBreakdownColumn
                    title="Income Categories"
                    emptyMessage="No income categories for this range"
                    items={categoryBreakdown.income}
                    valueClassName="text-green-600"
                    onSelect={openCategory}
                  />
                </div>
                <div className="flex flex-col min-h-[16rem] sm:min-h-0">
                  <CategoryBreakdownColumn
                    title="Expense Categories"
                    emptyMessage="No expense categories for this range"
                    items={categoryBreakdown.expense}
                    valueClassName="text-red-600"
                    onSelect={openCategory}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      {selectedCategory ? <CategoryDialog category={selectedCategory} transactions={categoryTransactions} loading={isLoadingCategory} onClose={() => setSelectedCategory(null)} /> : null}
    </>
  );
}

function MetricTile({ label, value, tone }: { label: string; value: string; tone: string }) { return <div className="min-w-0 rounded-xl border border-violet-100 bg-violet-50/55 px-1.5 py-2 text-center min-[420px]:px-2.5"><p className="truncate text-[9px] font-medium uppercase tracking-wide text-violet-700/80 min-[420px]:text-[10px]">{label}</p><p className={`mt-0.5 whitespace-nowrap text-[clamp(0.625rem,3.2vw,0.875rem)] font-bold leading-tight tracking-tight ${tone}`}>{value}</p></div>; }

function CategoryBreakdownColumn({
  title,
  emptyMessage,
  items,
  valueClassName,
  onSelect,
}: {
  title: string;
  emptyMessage: string;
  items: CategoryBreakdownItem[];
  valueClassName: string;
  onSelect: (item: CategoryBreakdownItem) => void;
}) {
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  const totalLabel = title.toLowerCase().includes("income")
    ? "Total Income"
    : "Total Expenses";

  return (
    <div className="h-full flex flex-col min-w-0 rounded-2xl border border-violet-100/80 bg-violet-50/30 p-2.5 sm:p-3 overflow-hidden">
      <div className="mb-2.5 flex min-w-0 items-center justify-between gap-2 shrink-0">
        <p className="min-w-0 truncate text-xs font-semibold text-slate-900">{title}</p>
        <p className="shrink-0 rounded-full border border-violet-100 bg-white px-2 py-0.5 text-[10px] font-medium text-violet-700">
          {items.length} {items.length === 1 ? "category" : "categories"}
        </p>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-violet-200 bg-white/60 px-4 py-6 text-center">
          <p className="text-xs text-slate-400">{emptyMessage}</p>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 flex-col gap-2.5 overflow-hidden">
          {/* Donut chart + totals row */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="h-[6rem] w-[6rem] shrink-0">
              <CategoryDonutChart items={items} />
            </div>
            <div className="flex flex-1 min-w-0 flex-col gap-1.5">
              <div className="min-w-0 rounded-xl border border-violet-100 bg-white px-2.5 py-1.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-violet-700/70">{totalLabel}</p>
                <p className={`mt-0.5 break-words text-sm font-bold leading-tight ${valueClassName}`}>
                  {formatCurrency(totalAmount)}
                </p>
              </div>
              <div className="min-w-0 rounded-xl border border-violet-100 bg-white px-2.5 py-1.5">
                <p className="text-[10px] font-medium uppercase tracking-wider text-violet-700/70">Categories</p>
                <p className="mt-0.5 text-sm font-bold leading-tight text-slate-900">{items.length}</p>
              </div>
            </div>
          </div>

          {/* Category list — scrollable */}
          <div className="flex-1 min-h-0 overflow-y-auto modern-scrollbar space-y-1.5 pr-0.5">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item)}
                className="min-w-0 space-y-1 rounded-xl px-2 py-1.5 transition duration-200 hover:bg-violet-100/50"
              >
                <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="min-w-0 truncate font-medium text-slate-900">
                      {item.category}
                    </span>
                    {item.isAnomaly ? <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">Higher than prior</span> : null}
                  </div>
                  <span className={`shrink-0 font-semibold ${valueClassName}`}>
                    {formatCurrency(item.amount)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-violet-100/60">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(item.share, 100)}%`,
                      backgroundColor: item.color,
                      boxShadow: `0 0 10px ${item.color}44`,
                    }}
                  />
                </div>
                <p className="text-[10px] text-violet-700/60 font-medium">
                  {item.share.toFixed(1)}% of {title.toLowerCase()}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CategoryDialog({ category, transactions, loading, onClose }: { category: CategoryBreakdownItem; transactions: Array<{ id: string; date: string; amount: number; description: string | null }>; loading: boolean; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/35 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true"><div className="w-full max-w-lg rounded-2xl border border-violet-100 bg-white p-4 shadow-2xl"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-bold text-slate-900">{category.category} transactions</p><p className="text-xs text-slate-500">Latest 50 matching transactions</p></div><Button variant="ghost" size="icon-sm" onClick={onClose}><X /></Button></div><div className="mt-4 max-h-80 space-y-2 overflow-y-auto modern-scrollbar">{loading ? <p className="text-sm text-slate-500">Loading transactions…</p> : transactions.length ? transactions.map((transaction) => <div key={transaction.id} className="flex items-center justify-between gap-3 rounded-xl border border-violet-100 p-3 text-xs"><div className="min-w-0"><p className="truncate font-semibold text-slate-900">{transaction.description || category.category}</p><p className="mt-0.5 text-slate-500">{new Date(transaction.date).toLocaleDateString()}</p></div><span className="shrink-0 font-bold text-slate-900">{formatCurrency(transaction.amount)}</span></div>) : <p className="text-sm text-slate-500">No transactions found for this category.</p>}</div></div></div>;
}

export default AccountChart;
