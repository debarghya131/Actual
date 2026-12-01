export type BudgetTransactionSummaryInput = {
  type: "INCOME" | "EXPENSE";
  amount: number;
  category: string;
  date: Date | string;
};

export type MonthlyCategorySpending = Record<string, Record<string, number>>;

export function getBudgetMonthKey(date: Date | string) {
  const value = typeof date === "string" ? new Date(date) : date;
  const month = `${value.getMonth() + 1}`.padStart(2, "0");

  return `${value.getFullYear()}-${month}`;
}

export function summarizeMonthlyCategorySpending(
  transactions: BudgetTransactionSummaryInput[],
): MonthlyCategorySpending {
  return transactions.reduce<MonthlyCategorySpending>((summary, transaction) => {
    if (transaction.type !== "EXPENSE") {
      return summary;
    }

    const monthKey = getBudgetMonthKey(transaction.date);
    const categoryKey = transaction.category.toLowerCase();
    const month = summary[monthKey] ?? {};

    month[categoryKey] = (month[categoryKey] ?? 0) + transaction.amount;
    summary[monthKey] = month;

    return summary;
  }, {});
}
