"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  MoreHorizontal,
  RefreshCw,
  Search,
  Trash,
  Tags,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/currency";
import { getFallbackCategoryColor } from "@/lib/categories";
import { bulkDeleteTransactions } from "@/app/actions/account";
import { bulkUpdateTransactionCategory } from "@/app/actions/transaction";
import useFetch from "@/hooks/use-fetch";
import { BarLoader } from "react-spinners";
import { useRouter } from "next/navigation";
import { showDemoModeToast } from "@/lib/demo-mode";

const ITEMS_PER_PAGE = 10;

const RECURRING_INTERVALS = {
  DAILY: "Daily",
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  YEARLY: "Yearly",
} as const;

type RecurringInterval = keyof typeof RECURRING_INTERVALS;
type TransactionType = "INCOME" | "EXPENSE";
type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED";
type SortField = "date" | "amount" | "category";

type TransactionTableItem = {
  id: string;
  accountId?: string;
  type: TransactionType;
  amount: number;
  description?: string | null;
  date: Date | string;
  category: string;
  isRecurring: boolean;
  recurringInterval?: RecurringInterval | null;
  nextRecurringDate?: Date | string | null;
  status?: TransactionStatus;
};

type TransactionTableAccount = {
  id: string;
  name: string;
};

type TransactionTableCategory = {
  id: string;
  name: string;
  type: TransactionType;
};

type TransactionTableProps = {
  transactions: TransactionTableItem[];
  accounts?: TransactionTableAccount[];
  categories?: TransactionTableCategory[];
  demoMode?: boolean;
  basePath?: string;
};

export function TransactionTable({
  transactions,
  accounts = [],
  categories = [],
  demoMode = false,
  basePath = "/dashboard",
}: TransactionTableProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortConfig, setSortConfig] = useState({
    field: "date" as SortField,
    direction: "desc" as "asc" | "desc",
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [accountFilter, setAccountFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [recurringFilter, setRecurringFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateRange, setDateRange] = useState("all");
  const [bulkCategory, setBulkCategory] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const router = useRouter();

  const filteredAndSortedTransactions = useMemo(() => {
    let result = [...transactions];

    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      result = result.filter((transaction) =>
        transaction.description?.toLowerCase().includes(searchLower),
      );
    }

    if (accountFilter) {
      result = result.filter((transaction) => transaction.accountId === accountFilter);
    }

    if (typeFilter) {
      result = result.filter((transaction) => transaction.type === typeFilter);
    }

    if (recurringFilter) {
      result = result.filter((transaction) => {
        if (recurringFilter === "recurring") return transaction.isRecurring;
        return !transaction.isRecurring;
      });
    }

    if (statusFilter) {
      result = result.filter(
        (transaction) => (transaction.status ?? "COMPLETED") === statusFilter,
      );
    }

    if (dateRange !== "all") {
      const days = Number(dateRange);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      cutoff.setHours(0, 0, 0, 0);
      result = result.filter((transaction) => new Date(transaction.date) >= cutoff);
    }

    result.sort((a, b) => {
      let comparison = 0;

      switch (sortConfig.field) {
        case "date":
          comparison = new Date(a.date).getTime() - new Date(b.date).getTime();
          break;
        case "amount":
          comparison = a.amount - b.amount;
          break;
        case "category":
          comparison = a.category.localeCompare(b.category);
          break;
        default:
          comparison = 0;
      }

      return sortConfig.direction === "asc" ? comparison : -comparison;
    });

    return result;
  }, [
    transactions,
    searchTerm,
    accountFilter,
    typeFilter,
    recurringFilter,
    statusFilter,
    dateRange,
    sortConfig,
  ]);

  const totalPages = Math.ceil(filteredAndSortedTransactions.length / ITEMS_PER_PAGE);
  const paginatedTransactions = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredAndSortedTransactions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredAndSortedTransactions, currentPage]);

  const handleSort = (field: SortField) => {
    setSortConfig((current) => ({
      field,
      direction:
        current.field === field && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  const handleSelect = (id: string) => {
    if (demoMode) {
      return;
    }

    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setBulkCategory("");
  };

  const handleSelectAll = () => {
    if (demoMode) {
      return;
    }

    setSelectedIds((current) =>
      current.length === paginatedTransactions.length
        ? []
        : paginatedTransactions.map((transaction) => transaction.id),
    );
    setBulkCategory("");
  };

  const { loading: deleteLoading, fn: deleteFn } = useFetch(bulkDeleteTransactions);
  const { loading: recategorizeLoading, fn: recategorizeFn } = useFetch(
    bulkUpdateTransactionCategory,
  );
  const selectedTransactions = transactions.filter((transaction) =>
    selectedIds.includes(transaction.id),
  );
  const selectedType = selectedTransactions[0]?.type;
  const canRecategorize =
    selectedTransactions.length > 0 &&
    selectedTransactions.every((transaction) => transaction.type === selectedType);
  const eligibleCategories = selectedType
    ? categories.filter((category) => category.type === selectedType)
    : [];

  const handleBulkDelete = async () => {
    if (demoMode) {
      showDemoModeToast("deleting transactions");
      return;
    }

    if (
      !window.confirm(
        `Are you sure you want to delete ${selectedIds.length} transactions?`,
      )
    ) {
      return;
    }

    const result = await deleteFn(selectedIds);

    if (result.success) {
      toast.success("Transactions deleted successfully");
      setSelectedIds([]);
      router.refresh();
    } else {
      toast.error(result.error);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    if (demoMode) {
      showDemoModeToast("deleting transactions");
      return;
    }

    const result = await deleteFn([id]);

    if (result.success) {
      toast.success("Transaction deleted successfully");
      setSelectedIds((current) => current.filter((item) => item !== id));
      router.refresh();
    } else {
      toast.error(result.error);
    }
  };

  const handleBulkRecategorize = async () => {
    if (demoMode) {
      showDemoModeToast("updating transaction categories");
      return;
    }

    if (!bulkCategory) {
      toast.error("Choose a category first");
      return;
    }

    if (!canRecategorize) {
      toast.error("Select transactions of one type to recategorize them together");
      return;
    }

    const result = await recategorizeFn(selectedIds, bulkCategory);
    if (result.success) {
      toast.success(`${result.updatedCount} transactions recategorized`);
      setSelectedIds([]);
      setBulkCategory("");
      router.refresh();
    } else {
      toast.error(result.error);
    }
  };

  const handleExportCsv = () => {
    const rows = filteredAndSortedTransactions.map((transaction) => [
      format(new Date(transaction.date), "yyyy-MM-dd HH:mm"),
      transaction.type,
      transaction.status ?? "COMPLETED",
      transaction.description ?? "",
      transaction.category,
      transaction.amount.toFixed(2),
      transaction.isRecurring ? transaction.recurringInterval ?? "Recurring" : "One-time",
    ]);
    const escape = (value: string) => {
      const safeValue = /^[=+\-@]/.test(value) ? `'${value}` : value;
      return `"${safeValue.replace(/"/g, '""')}"`;
    };
    const csv = [
      ["Date", "Type", "Status", "Description", "Category", "Amount", "Schedule"],
      ...rows,
    ]
      .map((row) => row.map(escape).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `transactions-${format(new Date(), "yyyy-MM-dd")}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} transactions`);
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setAccountFilter("");
    setTypeFilter("");
    setRecurringFilter("");
    setStatusFilter("");
    setDateRange("all");
    setBulkCategory("");
    setSelectedIds([]);
    setCurrentPage(1);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setSelectedIds([]);
  };

  return (
    <div
        className="space-y-4"
      >
        {(deleteLoading || recategorizeLoading) && !demoMode ? (
          <div className="overflow-hidden rounded-full border border-violet-100 bg-violet-50/70 p-1">
            <BarLoader className="mt-0" width={"100%"} color="#9333ea" />
          </div>
        ) : null}

        <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-start xl:gap-4">
          <div className="relative flex-1 xl:w-[390px] xl:flex-none">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search transactions..."
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                setCurrentPage(1);
              }}
              className="h-11 rounded-2xl border-violet-100 bg-white/90 pl-10 transition duration-300 hover:border-violet-200 hover:shadow-[0_14px_30px_-22px_rgba(109,40,217,0.18)] focus-visible:shadow-[0_16px_34px_-22px_rgba(109,40,217,0.22)]"
            />
          </div>

          <div className="grid w-full gap-2 min-[520px]:grid-cols-2 lg:grid-cols-3 xl:w-auto xl:max-w-[960px] xl:grid-cols-4 2xl:flex 2xl:flex-wrap">
            {accounts.length > 1 ? (
              <Select
                value={accountFilter || "all"}
                onValueChange={(value) => {
                  setAccountFilter(value === "all" ? "" : value);
                  setSelectedIds([]);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="data-[size=default]:!h-11 h-11 w-full rounded-2xl border-violet-100 bg-white/90 transition duration-300 hover:border-violet-200 hover:shadow-[0_14px_30px_-22px_rgba(109,40,217,0.18)] 2xl:w-[160px]">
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
              value={typeFilter}
              onValueChange={(value) => {
                setTypeFilter(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="data-[size=default]:!h-11 h-11 w-full rounded-2xl border-violet-100 bg-white/90 transition duration-300 hover:border-violet-200 hover:shadow-[0_14px_30px_-22px_rgba(109,40,217,0.18)] 2xl:w-[130px]">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="INCOME">Income</SelectItem>
                <SelectItem value="EXPENSE">Expense</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(value) => {
                setStatusFilter(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="data-[size=default]:!h-11 h-11 w-full rounded-2xl border-violet-100 bg-white/90 2xl:w-[135px]">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="COMPLETED">Completed</SelectItem>
                <SelectItem value="PENDING">Pending</SelectItem>
                <SelectItem value="FAILED">Failed</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={dateRange}
              onValueChange={(value) => {
                setDateRange(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="data-[size=default]:!h-11 h-11 w-full rounded-2xl border-violet-100 bg-white/90 2xl:w-[130px]">
                <SelectValue placeholder="All time" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All time</SelectItem>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              onClick={handleExportCsv}
              className="!h-11 gap-2 rounded-2xl border-violet-100 bg-white/90 text-violet-800 hover:bg-violet-50"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </Button>

            <Select
              value={recurringFilter}
              onValueChange={(value) => {
                setRecurringFilter(value);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="data-[size=default]:!h-11 h-11 w-full rounded-2xl border-violet-100 bg-white/90 transition duration-300 hover:border-violet-200 hover:shadow-[0_14px_30px_-22px_rgba(109,40,217,0.18)] 2xl:w-[190px]">
                <SelectValue placeholder="All Transactions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recurring">Recurring Only</SelectItem>
                <SelectItem value="non-recurring">Non-recurring Only</SelectItem>
              </SelectContent>
            </Select>

            {selectedIds.length > 0 && !demoMode ? (
              <>
                <Select value={bulkCategory} onValueChange={setBulkCategory}>
                  <SelectTrigger className="data-[size=default]:!h-11 h-11 w-full rounded-2xl border-violet-100 bg-white/90 2xl:w-[170px]">
                    <SelectValue placeholder="Recategorize" />
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleCategories.map((category) => (
                      <SelectItem key={`${category.type}-${category.id}`} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBulkRecategorize}
                  disabled={!bulkCategory || !canRecategorize || recategorizeLoading}
                  className="!h-11 rounded-2xl border-violet-200 px-4 text-violet-800 hover:bg-violet-50"
                >
                  <Tags className="mr-2 h-4 w-4" />
                  Apply ({selectedIds.length})
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleBulkDelete}
                  className="!h-11 rounded-2xl px-4 shadow-[0_14px_30px_-22px_rgba(239,68,68,0.35)]"
                >
                  <Trash className="mr-2 h-4 w-4" />
                  Delete ({selectedIds.length})
                </Button>
              </>
            ) : null}

            {searchTerm || accountFilter || typeFilter || recurringFilter || statusFilter || dateRange !== "all" ? (
              <Button
                variant="outline"
                size="icon"
                onClick={handleClearFilters}
                title="Clear filters"
                className="!h-11 !w-11 rounded-2xl border-violet-100 bg-white/90 transition duration-300 hover:border-violet-200 hover:bg-violet-50 hover:shadow-[0_14px_30px_-22px_rgba(109,40,217,0.18)]"
              >
                <X className="h-4 w-5" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 lg:hidden">
          {paginatedTransactions.length === 0 ? (
            <div className="rounded-2xl border border-violet-100 bg-white/95 px-4 py-10 text-center text-sm text-muted-foreground">
              No transactions found
            </div>
          ) : (
            paginatedTransactions.map((transaction) => (
              <div
                key={transaction.id}
                className="rounded-2xl border border-violet-100 bg-white/95 p-3 shadow-[0_18px_42px_-34px_rgba(109,40,217,0.24)] min-[420px]:p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-slate-950">
                      {transaction.description || "Untitled Transaction"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {format(new Date(transaction.date), "PP · p")}
                    </p>
                  </div>

                  {!demoMode ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          className="h-10 w-10 shrink-0 rounded-full p-0 transition duration-300 hover:bg-violet-50"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() =>
                            router.push(
                              `${basePath}/transaction/create?edit=${transaction.id}`,
                            )
                          }
                        >
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => handleDeleteTransaction(transaction.id)}
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span
                    style={{
                      background: getFallbackCategoryColor(transaction.category),
                    }}
                    className="rounded-lg px-2.5 py-1 text-xs font-medium capitalize text-white shadow-[0_10px_24px_-18px_rgba(15,23,42,0.45)]"
                  >
                    {transaction.category.replace(/-/g, " ")}
                  </span>
                  {transaction.isRecurring ? (
                    <Badge
                      variant="secondary"
                      className="gap-1 rounded-full border border-violet-200 bg-violet-100/80 text-violet-700"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {transaction.recurringInterval
                        ? RECURRING_INTERVALS[transaction.recurringInterval]
                        : "Recurring"}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="gap-1 rounded-full">
                      <Clock className="h-3 w-3" />
                      One-time
                    </Badge>
                  )}
                  <StatusBadge status={transaction.status ?? "COMPLETED"} />
                </div>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-violet-100 pt-3">
                  {!demoMode ? (
                    <label className="flex items-center gap-2 text-xs text-violet-950/60">
                      <Checkbox
                        checked={selectedIds.includes(transaction.id)}
                        onCheckedChange={() => handleSelect(transaction.id)}
                      />
                      Select
                    </label>
                  ) : null}
                  <p
                    className={cn(
                      "text-right text-base font-semibold",
                      demoMode ? "ml-auto" : undefined,
                      transaction.type === "EXPENSE" ? "text-red-500" : "text-green-500",
                    )}
                  >
                    {transaction.type === "EXPENSE" ? "-" : "+"}
                    {formatCurrency(transaction.amount)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

        <div
          className="hidden overflow-x-auto overflow-y-hidden rounded-[22px] border border-violet-100 bg-white/95 shadow-[0_22px_50px_-36px_rgba(109,40,217,0.22)] transition duration-300 hover:shadow-[0_28px_62px_-32px_rgba(109,40,217,0.3)] lg:block"
        >
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow className="bg-violet-50/35">
                <TableHead className="w-[50px]">
                  <Checkbox
                    checked={
                      selectedIds.length === paginatedTransactions.length &&
                      paginatedTransactions.length > 0
                    }
                    onCheckedChange={handleSelectAll}
                    disabled={demoMode}
                  />
                </TableHead>
                <SortableHead
                  label="Date"
                  active={sortConfig.field === "date"}
                  direction={sortConfig.direction}
                  onClick={() => handleSort("date")}
                />
                <TableHead>Description</TableHead>
                <SortableHead
                  label="Category"
                  active={sortConfig.field === "category"}
                  direction={sortConfig.direction}
                  onClick={() => handleSort("category")}
                />
                <SortableHead
                  label="Amount"
                  active={sortConfig.field === "amount"}
                  direction={sortConfig.direction}
                  align="right"
                  onClick={() => handleSort("amount")}
                />
                <TableHead>Recurring</TableHead>
              <TableHead>Status</TableHead>
                <TableHead className="w-[50px]" />
              </TableRow>
            </TableHeader>

            <TableBody>
              {paginatedTransactions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                    No transactions found
                  </TableCell>
                </TableRow>
              ) : (
                paginatedTransactions.map((transaction) => (
                  <TableRow
                    key={transaction.id}
                    className="transition duration-300 hover:bg-violet-50/45"
                  >
                    <TableCell>
                      <Checkbox
                        checked={selectedIds.includes(transaction.id)}
                        onCheckedChange={() => handleSelect(transaction.id)}
                        disabled={demoMode}
                      />
                    </TableCell>
                    <TableCell>
                      <div>{format(new Date(transaction.date), "PP")}</div>
                      <div className="text-xs text-slate-400">
                        {format(new Date(transaction.date), "p")}
                      </div>
                    </TableCell>
                    <TableCell>{transaction.description}</TableCell>
                    <TableCell className="capitalize">
                      <span
                        style={{
                          background: getFallbackCategoryColor(transaction.category),
                        }}
                        className="rounded-lg px-2.5 py-1 text-sm text-white shadow-[0_10px_24px_-18px_rgba(15,23,42,0.45)]"
                      >
                        {transaction.category.replace(/-/g, " ")}
                      </span>
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium",
                        transaction.type === "EXPENSE" ? "text-red-500" : "text-green-500",
                      )}
                    >
                      {transaction.type === "EXPENSE" ? "-" : "+"}
                      {formatCurrency(transaction.amount)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={transaction.status ?? "COMPLETED"} />
                    </TableCell>
                    <TableCell>
                      {transaction.isRecurring ? (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger>
                              <Badge
                                variant="secondary"
                                className="gap-1 rounded-full border border-violet-200 bg-violet-100/80 text-violet-700 shadow-[0_10px_22px_-16px_rgba(109,40,217,0.4)] hover:bg-violet-200"
                              >
                                <RefreshCw className="h-3 w-3" />
                                {transaction.recurringInterval
                                  ? RECURRING_INTERVALS[transaction.recurringInterval]
                                  : "Recurring"}
                              </Badge>
                            </TooltipTrigger>
                            <TooltipContent>
                              <div className="text-sm">
                                <div className="font-medium">Next Date:</div>
                                <div>
                                  {transaction.nextRecurringDate
                                    ? format(new Date(transaction.nextRecurringDate), "PPP · p")
                                    : "Not scheduled"}
                                </div>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      ) : (
                        <Badge variant="outline" className="gap-1 rounded-full">
                          <Clock className="h-3 w-3" />
                          One-time
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 rounded-full p-0 transition duration-300 hover:bg-violet-50 hover:shadow-[0_12px_24px_-16px_rgba(109,40,217,0.26)]"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() =>
                              demoMode
                                ? showDemoModeToast("editing transactions")
                                : router.push(
                                    `${basePath}/transaction/create?edit=${transaction.id}`,
                                  )
                            }
                          >
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => handleDeleteTransaction(transaction.id)}
                          >
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 ? (
          <div className="flex items-center justify-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              className="rounded-2xl border-violet-100 bg-white/90 transition duration-300 hover:border-violet-200 hover:bg-violet-50 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="rounded-2xl border-violet-100 bg-white/90 transition duration-300 hover:border-violet-200 hover:bg-violet-50 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)]"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>
  );
}

function StatusBadge({ status }: { status: TransactionStatus }) {
  const styles = {
    COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-700",
    PENDING: "border-amber-200 bg-amber-50 text-amber-700",
    FAILED: "border-rose-200 bg-rose-50 text-rose-700",
  } satisfies Record<TransactionStatus, string>;

  return (
    <Badge variant="outline" className={cn("rounded-full text-[10px]", styles[status])}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
  );
}

function SortableHead({
  label,
  active,
  direction,
  align = "left",
  onClick,
}: {
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  align?: "left" | "right";
  onClick: () => void;
}) {
  return (
    <TableHead
      className={cn("cursor-pointer", align === "right" ? "text-right" : undefined)}
      onClick={onClick}
    >
      <div
        className={cn(
          "flex items-center",
          align === "right" ? "justify-end" : "justify-start",
        )}
      >
        {label}
        {active
          ? direction === "asc"
            ? <ChevronUp className="ml-1 h-4 w-4" />
            : <ChevronDown className="ml-1 h-4 w-4" />
          : null}
      </div>
    </TableHead>
  );
}
