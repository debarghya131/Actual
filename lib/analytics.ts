export const ANALYTICS_DATE_RANGES = {
  "7D": { label: "Last 7 Days", days: 7 },
  "1M": { label: "Last Month", days: 30 },
  "3M": { label: "Last 3 Months", days: 90 },
  "6M": { label: "Last 6 Months", days: 180 },
  ALL: { label: "All Time", days: null },
} as const;

export type AnalyticsDateRange = keyof typeof ANALYTICS_DATE_RANGES;

export type AnalyticsDailyTotal = {
  date: string;
  income: number;
  expense: number;
};

export type AnalyticsCategoryTotal = {
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: number;
  previousAmount?: number;
  isAnomaly?: boolean;
};

export type AnalyticsSummary = {
  daily: AnalyticsDailyTotal[];
  totals: {
    income: number;
    expense: number;
  };
  categoryTotals: AnalyticsCategoryTotal[];
  comparison: { income: number; expense: number } | null;
  savingsRate: number;
  budget: { target: number; spent: number } | null;
};

export type AnalyticsAggregateRow = AnalyticsCategoryTotal & {
  date: string;
};

export function isAnalyticsDateRange(value: string): value is AnalyticsDateRange {
  return value in ANALYTICS_DATE_RANGES;
}

export function buildAnalyticsSummary(
  rows: AnalyticsAggregateRow[],
): AnalyticsSummary {
  const daily = new Map<string, AnalyticsDailyTotal>();
  const categoryTotals = new Map<string, AnalyticsCategoryTotal>();
  const totals = { income: 0, expense: 0 };

  for (const row of rows) {
    const day = daily.get(row.date) ?? {
      date: row.date,
      income: 0,
      expense: 0,
    };
    const amount = Number(row.amount);

    if (row.type === "INCOME") {
      day.income += amount;
      totals.income += amount;
    } else {
      day.expense += amount;
      totals.expense += amount;
    }

    daily.set(row.date, day);

    const category = row.category.trim().toLowerCase() || "uncategorized";
    const categoryKey = `${row.type}:${category}`;
    const categoryTotal = categoryTotals.get(categoryKey) ?? {
      type: row.type,
      category,
      amount: 0,
    };

    categoryTotal.amount += amount;
    categoryTotals.set(categoryKey, categoryTotal);
  }

  return {
    daily: Array.from(daily.values()).sort((a, b) => a.date.localeCompare(b.date)),
    totals,
    categoryTotals: Array.from(categoryTotals.values()),
    comparison: null,
    savingsRate: totals.income > 0 ? ((totals.income - totals.expense) / totals.income) * 100 : 0,
    budget: null,
  };
}
