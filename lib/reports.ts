export type MonthlyCategoryStat = {
  category: string;
  amount: number;
};

export type MonthlyReportItem = {
  monthKey: string;
  monthLabel: string;
  totalIncome: number;
  totalExpenses: number;
  transactionCount: number;
  categories: MonthlyCategoryStat[];
  budgetTarget: number | null;
};

export type MonthlyReportAggregateRow = {
  monthKey: string;
  monthLabel: string;
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: number;
  transactionCount: number;
};

export function buildMonthlyReports(
  rows: MonthlyReportAggregateRow[],
  getCategoryLabel: (categoryId: string) => string,
): MonthlyReportItem[] {
  const reports = new Map<
    string,
    MonthlyReportItem & { categoriesByName: Map<string, number> }
  >();

  for (const row of rows) {
    const report = reports.get(row.monthKey) ?? {
      monthKey: row.monthKey,
      monthLabel: row.monthLabel,
      totalIncome: 0,
      totalExpenses: 0,
      transactionCount: 0,
      categories: [],
      budgetTarget: null,
      categoriesByName: new Map<string, number>(),
    };

    report.transactionCount += row.transactionCount;

    if (row.type === "INCOME") {
      report.totalIncome += row.amount;
    } else {
      report.totalExpenses += row.amount;
      const category = getCategoryLabel(row.category);
      report.categoriesByName.set(
        category,
        (report.categoriesByName.get(category) ?? 0) + row.amount,
      );
    }

    reports.set(row.monthKey, report);
  }

  return Array.from(reports.values())
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    .map(({ categoriesByName, ...report }) => ({
      ...report,
      totalIncome: Number(report.totalIncome.toFixed(2)),
      totalExpenses: Number(report.totalExpenses.toFixed(2)),
      categories: Array.from(categoriesByName, ([category, amount]) => ({
        category,
        amount: Number(amount.toFixed(2)),
      })).sort((a, b) => b.amount - a.amount),
    }));
}
