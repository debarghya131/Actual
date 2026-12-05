"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarIcon, Check, Loader2, Plus, Trash2, X } from "lucide-react";
import { format } from "date-fns";
import { useRouter, useSearchParams } from "next/navigation";
import useFetch from "@/hooks/use-fetch";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CreateAccountDrawer } from "@/components/create-account-drawer";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/currency";
import {
  createTransaction,
  transferBetweenAccounts,
  updateTransaction,
} from "@/app/actions/transaction";
import { createUserCategory, deleteUserCategory } from "@/app/actions/category";
import { formatCategoryName, slugifyCategoryName } from "@/lib/categories";
import { transactionSchema } from "@/app/lib/schema";
import { ReceiptScanner } from "./recipt-scanner";

type TransactionFormValues = z.input<typeof transactionSchema>;

type AccountOption = {
  id: string;
  name: string;
  balance: number | string;
  isDefault?: boolean;
};

type CategoryOption = {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE";
  isCustom?: boolean;
};

type InitialTransaction = {
  id?: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  description?: string | null;
  accountId: string;
  category: string;
  date: Date | string;
  isRecurring: boolean;
  recurringInterval?: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY" | null;
  nextRecurringDate?: Date | string | null;
};

type ScannedReceipt = {
  amount: number;
  date: Date | string;
  description?: string;
  category?: string;
};

type AddTransactionFormProps = {
  accounts: AccountOption[];
  categories: CategoryOption[];
  editMode?: boolean;
  initialData?: InitialTransaction | null;
  onCancel?: () => void;
  onSuccess?: () => void;
  demoMode?: boolean;
};

export function AddTransactionForm({
  accounts,
  categories,
  editMode = false,
  initialData = null,
  onCancel,
  onSuccess,
  demoMode = false,
}: AddTransactionFormProps) {
  const withDemoModeHint = useCallback(
    (message: string) => `${message} Explore Try Demo mode.`,
    []
  );
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const initialType = searchParams.get("type") === "INCOME" ? "INCOME" : "EXPENSE";

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    getValues,
    reset,
    control,
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues:
      editMode && initialData
        ? {
            type: initialData.type,
            amount: initialData.amount.toString(),
            description: initialData.description ?? "",
            accountId: initialData.accountId,
            category: initialData.category,
            date: new Date(initialData.date),
            isRecurring: initialData.isRecurring,
            ...(initialData.recurringInterval && {
              recurringInterval: initialData.recurringInterval,
            }),
            ...(initialData.nextRecurringDate && {
              nextRecurringDate: new Date(initialData.nextRecurringDate),
            }),
          }
        : {
            type: initialType,
            amount: "",
            description: "",
            accountId: accounts.find((ac) => ac.isDefault)?.id,
            date: new Date(),
            isRecurring: false,
          },
  });

  const {
    loading: createTransactionLoading,
    fn: createTransactionFn,
    data: createTransactionResult,
    error: createTransactionError,
  } = useFetch(createTransaction);

  const {
    loading: updateTransactionLoading,
    fn: updateTransactionFn,
    data: updateTransactionResult,
    error: updateTransactionError,
  } = useFetch(updateTransaction);

  const {
    loading: transferLoading,
    fn: transferFn,
    data: transferResult,
    error: transferError,
  } = useFetch(transferBetweenAccounts);

  const [isTransferMode, setIsTransferMode] = useState(false);
  const [toAccountId, setToAccountId] = useState(() => {
    const defaultId = accounts.find((ac) => ac.isDefault)?.id ?? accounts[0]?.id;
    return accounts.find((ac) => ac.id !== defaultId)?.id ?? "";
  });

  const transactionLoading = isTransferMode
    ? transferLoading
    : editMode
      ? updateTransactionLoading
      : createTransactionLoading;
  const transactionResult = isTransferMode
    ? transferResult
    : editMode
      ? updateTransactionResult
      : createTransactionResult;

  const onSubmit = (data: TransactionFormValues) => {
    if (demoMode) {
      toast.info("Demo mode is read-only");
      return;
    }

    if (isTransferMode) {
      if (!toAccountId || toAccountId === data.accountId) {
        toast.error("Select a different destination account");
        return;
      }
      void transferFn({
        fromAccountId: data.accountId,
        toAccountId,
        amount: parseFloat(data.amount),
        date: data.date,
        description: data.description,
      }).catch(() => {});
      return;
    }

    const formData = {
      ...data,
      amount: parseFloat(data.amount),
      isRecurring: Boolean(data.isRecurring),
      nextRecurringDate: data.isRecurring
        ? (data.nextRecurringDate ?? getRecurringPreview(data.date, data.recurringInterval))
        : null,
    };

    if (editMode) {
      if (!editId) {
        toast.error("Missing transaction id");
        return;
      }
      void updateTransactionFn(editId, formData).catch(() => {});
    } else {
      void createTransactionFn(formData).catch(() => {});
    }
  };

  const handleScanComplete = useCallback(
    (scannedData: ScannedReceipt) => {
      if (scannedData) {
        setValue("amount", scannedData.amount.toString());
        setValue("date", new Date(scannedData.date));
        if (scannedData.description) {
          setValue("description", scannedData.description);
        }
        if (scannedData.category) {
          const scannedCategory = normalizeScannedCategory(
            scannedData.category,
            categories
          );
          setValue("category", scannedCategory);
        }
        toast.success("Receipt scanned successfully");
      }
    },
    [categories, setValue]
  );

  useEffect(() => {
    if (transactionResult?.success && !transactionLoading) {
      toast.success(
        isTransferMode
          ? "Transfer completed successfully"
          : editMode
            ? "Transaction updated successfully"
            : "Transaction created successfully"
      );
      reset();
      router.refresh();
      onSuccess?.();
      if (editMode) {
        router.push("/dashboard/transaction/create");
      }
    }
  }, [editMode, isTransferMode, onSuccess, reset, router, transactionLoading, transactionResult]);

  useEffect(() => {
    const actionError = isTransferMode
      ? transferError
      : editMode
        ? updateTransactionError
        : createTransactionError;

    if (actionError) {
      toast.error(withDemoModeHint(actionError.message));
    }
  }, [createTransactionError, editMode, isTransferMode, transferError, updateTransactionError, withDemoModeHint]);

  const type = useWatch({ control, name: "type" });
  const amount = useWatch({ control, name: "amount" });
  const accountId = useWatch({ control, name: "accountId" });
  const isRecurring = useWatch({ control, name: "isRecurring" });
  const date = useWatch({ control, name: "date" });
  const category = useWatch({ control, name: "category" });
  const recurringInterval = useWatch({ control, name: "recurringInterval" });
  const nextRecurringDate = useWatch({ control, name: "nextRecurringDate" });
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const numericAmount = Number(amount || 0);
  const wouldOverdraw =
    type === "EXPENSE" &&
    Number.isFinite(numericAmount) &&
    numericAmount > Number(selectedAccount?.balance ?? 0);
  const recurringPreview =
    nextRecurringDate ?? getRecurringPreview(date, recurringInterval);

  const [customCategories, setCustomCategories] = useState<CategoryOption[]>(() => {
    if (
      editMode &&
      initialData?.category &&
      !categories.some((item) => item.id === initialData.category)
    ) {
      return [
        {
          id: initialData.category,
          name: formatCategoryName(initialData.category) || initialData.category,
          type: initialData.type,
        },
      ];
    }
    return [];
  });
  const [isAddingCustomCategory, setIsAddingCustomCategory] = useState(false);
  const [customCategoryName, setCustomCategoryName] = useState("");
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [deletedCustomKeys, setDeletedCustomKeys] = useState<string[]>([]);
  const [isManagingCustomCategories, setIsManagingCustomCategories] = useState(false);
  const [deletingCategoryKey, setDeletingCategoryKey] = useState<string | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [nextRecurringDatePickerOpen, setNextRecurringDatePickerOpen] = useState(false);

  const allCategories = useMemo(
    () =>
      [...categories, ...customCategories].filter(
        (item) => !deletedCustomKeys.includes(`${item.type}:${item.id}`)
      ),
    [categories, customCategories, deletedCustomKeys]
  );

  const filteredCategories = useMemo(
    () => allCategories.filter((item) => item.type === type),
    [allCategories, type]
  );

  const customCategoriesForType = useMemo(
    () => filteredCategories.filter((item) => item.isCustom),
    [filteredCategories]
  );

  const handleAddCustomCategory = async () => {
    const trimmed = customCategoryName.trim().replace(/\s+/g, " ");
    if (!trimmed || isSavingCategory) {
      return;
    }

    const categoryId = slugifyCategoryName(trimmed);
    const existing = filteredCategories.find(
      (item) =>
        item.id.toLowerCase() === categoryId ||
        item.name.toLowerCase() === trimmed.toLowerCase()
    );

    if (existing) {
      setValue("category", existing.id, {
        shouldDirty: true,
        shouldValidate: true,
      });
      setCustomCategoryName("");
      setIsAddingCustomCategory(false);
      return;
    }

    if (demoMode) {
      toast.info("Demo mode is read-only");
      return;
    }

    setIsSavingCategory(true);
    try {
      const result = await createUserCategory({
        name: trimmed,
        type,
      });

      if (!result.success || !result.data) {
        toast.error(result.error || "Failed to save custom category");
        return;
      }

      const savedCategory: CategoryOption = {
        id: result.data.id,
        name: result.data.name,
        type: result.data.type,
        isCustom: result.data.isCustom,
      };

      setDeletedCustomKeys((prev) =>
        prev.filter((key) => key !== `${savedCategory.type}:${savedCategory.id}`)
      );
      setCustomCategories((prev) =>
        prev.some(
          (item) => item.id === savedCategory.id && item.type === savedCategory.type
        )
          ? prev
          : [...prev, savedCategory]
      );
      setValue("category", savedCategory.id, {
        shouldDirty: true,
        shouldValidate: true,
      });
      setCustomCategoryName("");
      setIsAddingCustomCategory(false);
      toast.success(`Added category "${savedCategory.name}"`);
      router.refresh();
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleDeleteCustomCategory = async (item: CategoryOption) => {
    if (demoMode) {
      toast.info("Demo mode is read-only");
      return;
    }

    const key = `${item.type}:${item.id}`;
    if (deletingCategoryKey) {
      return;
    }

    setDeletingCategoryKey(key);
    try {
      const result = await deleteUserCategory({
        slug: item.id,
        type: item.type,
      });

      if (!result.success) {
        toast.error(result.error || "Failed to delete custom category");
        return;
      }

      setDeletedCustomKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      setCustomCategories((prev) =>
        prev.filter(
          (custom) => !(custom.id === item.id && custom.type === item.type)
        )
      );
      if (category === item.id) {
        setValue("category", "", {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      toast.success(`Deleted category "${item.name}"`);
      router.refresh();
    } finally {
      setDeletingCategoryKey(null);
    }
  };

  useEffect(() => {
    if (
      !isTransferMode &&
      category &&
      !filteredCategories.some((option) => option.id === category)
    ) {
      setValue("category", "", {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }, [category, filteredCategories, isTransferMode, setValue]);

  useEffect(() => {
    if (isRecurring && !recurringInterval) {
      setValue("recurringInterval", "DAILY", {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }, [isRecurring, recurringInterval, setValue]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full min-w-0 space-y-6">
      {/* Receipt Scanner - Only show in create mode */}
      {!editMode && !demoMode && !isTransferMode && (
        <ReceiptScanner onScanComplete={handleScanComplete} />
      )}

      {/* Type */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Type</label>
        <Select
          onValueChange={(value) => {
            if (value === "TRANSFER") {
              setIsTransferMode(true);
              setValue("type", "EXPENSE", {
                shouldDirty: true,
                shouldValidate: true,
              });
              setValue("category", "account-transfer", {
                shouldDirty: true,
                shouldValidate: true,
              });
              setValue("isRecurring", false, {
                shouldDirty: true,
                shouldValidate: true,
              });
              if (!toAccountId || toAccountId === accountId) {
                const fallbackTo = accounts.find((ac) => ac.id !== accountId)?.id ?? "";
                setToAccountId(fallbackTo);
              }
              return;
            }
            setIsTransferMode(false);
            setValue("type", value as TransactionFormValues["type"], {
              shouldDirty: true,
              shouldValidate: true,
            });
          }}
          value={isTransferMode ? "TRANSFER" : type}
          disabled={demoMode}
        >
          <SelectTrigger className="min-h-12 w-full rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10">
            <SelectValue placeholder="Select type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="EXPENSE">Expense</SelectItem>
            <SelectItem value="INCOME">Income</SelectItem>
            {!editMode && accounts.length >= 2 ? (
              <SelectItem value="TRANSFER">Transfer (Between Accounts)</SelectItem>
            ) : null}
          </SelectContent>
        </Select>
        {errors.type && (
          <p className="text-sm text-red-500">{errors.type.message}</p>
        )}
      </div>

      {/* Amount and Account */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-medium">Amount</label>
          <Input
            type="number"
            step="0.01"
            placeholder="0.00"
            {...register("amount")}
            disabled={demoMode}
            className="min-h-12 rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10"
          />
          {errors.amount && (
            <p className="text-sm text-red-500">{errors.amount.message}</p>
          )}
          {wouldOverdraw ? (
            <p className="text-xs leading-5 text-amber-700">
              {isTransferMode
                ? "This transfer exceeds the source account balance."
                : "This expense exceeds the selected account balance. You can still save it if overdraft tracking is intentional."}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">
            {isTransferMode ? "From Account" : "Account"}
          </label>
          <Select
            onValueChange={(value) => {
              setValue("accountId", value, {
                shouldDirty: true,
                shouldValidate: true,
              });
              if (isTransferMode && value === toAccountId) {
                const nextTo = accounts.find((ac) => ac.id !== value)?.id ?? "";
                setToAccountId(nextTo);
              }
            }}
            value={accountId}
            disabled={demoMode}
          >
            <SelectTrigger className="min-h-12 w-full rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10">
              <SelectValue placeholder="Select account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.name} ({formatCurrency(account.balance)})
                </SelectItem>
              ))}
              {!demoMode && !isTransferMode ? (
                <CreateAccountDrawer>
                  <Button
                    variant="ghost"
                    className="relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
                  >
                    Create Account
                  </Button>
                </CreateAccountDrawer>
              ) : null}
            </SelectContent>
          </Select>
          {errors.accountId && (
            <p className="text-sm text-red-500">{errors.accountId.message}</p>
          )}
        </div>
      </div>

      {/* Destination Account (Transfer Mode) */}
      {isTransferMode ? (
        <div className="space-y-2">
          <label className="text-sm font-medium">To Account (e.g. Cash / Savings)</label>
          <Select
            onValueChange={setToAccountId}
            value={toAccountId}
            disabled={demoMode}
          >
            <SelectTrigger className="min-h-12 w-full rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10">
              <SelectValue placeholder="Select destination account" />
            </SelectTrigger>
            <SelectContent>
              {accounts
                .filter((account) => account.id !== accountId)
                .map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name} ({formatCurrency(account.balance)})
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {/* Category */}
      {!isTransferMode ? (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-medium">Category</label>
          {!demoMode && !isAddingCustomCategory ? (
            <div className="flex items-center gap-1">
              {customCategoriesForType.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setIsManagingCustomCategories((prev) => !prev)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium transition",
                    isManagingCustomCategories
                      ? "bg-rose-50 text-rose-700"
                      : "text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                  )}
                >
                  <Trash2 className="h-3 w-3" />
                  {isManagingCustomCategories ? "Done" : "Delete Custom"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setIsManagingCustomCategories(false);
                  setIsAddingCustomCategory(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-medium text-violet-700 transition hover:bg-violet-50 hover:text-violet-900"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Custom
              </button>
            </div>
          ) : null}
        </div>
        {isAddingCustomCategory ? (
          <div className="flex items-center gap-2">
            <Input
              value={customCategoryName}
              onChange={(e) => setCustomCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomCategory();
                } else if (e.key === "Escape") {
                  setCustomCategoryName("");
                  setIsAddingCustomCategory(false);
                }
              }}
              placeholder="Enter custom category name"
              className="min-h-12 flex-1 rounded-xl border-violet-200 sm:min-h-10"
              disabled={isSavingCategory}
              autoFocus
            />
            <Button
              type="button"
              size="icon"
              onClick={handleAddCustomCategory}
              disabled={!customCategoryName.trim() || isSavingCategory}
              className="h-10 w-10 shrink-0 rounded-xl bg-violet-700 text-white hover:bg-violet-800 disabled:bg-violet-300"
              aria-label="Save custom category"
            >
              {isSavingCategory ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={isSavingCategory}
              onClick={() => {
                setCustomCategoryName("");
                setIsAddingCustomCategory(false);
              }}
              className="h-10 w-10 shrink-0 rounded-xl text-slate-500 hover:bg-violet-50 hover:text-slate-900"
              aria-label="Cancel custom category"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Select
            onValueChange={(value) =>
              setValue("category", value, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
            value={category}
            disabled={demoMode}
          >
            <SelectTrigger className="min-h-12 w-full rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10">
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent
              position="popper"
              sideOffset={6}
              className="max-h-56 w-[var(--radix-select-trigger-width)] rounded-xl border border-violet-100 shadow-lg"
            >
              {filteredCategories.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!demoMode && isManagingCustomCategories && customCategoriesForType.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-violet-100 bg-violet-50/40 p-2.5">
            {customCategoriesForType.map((item) => {
              const key = `${item.type}:${item.id}`;
              const isDeleting = deletingCategoryKey === key;
              return (
                <span
                  key={key}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 shadow-2xs"
                >
                  <span>{item.name}</span>
                  <button
                    type="button"
                    disabled={Boolean(deletingCategoryKey)}
                    onClick={() => void handleDeleteCustomCategory(item)}
                    className="rounded-sm p-0.5 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    aria-label={`Delete ${item.name}`}
                  >
                    {isDeleting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <X className="h-3 w-3" />
                    )}
                  </button>
                </span>
              );
            })}
          </div>
        ) : null}
        {errors.category && (
          <p className="text-sm text-red-500">{errors.category.message}</p>
        )}
      </div>
      ) : null}

      {/* Date & Time */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Date &amp; Time</label>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_9.5rem]">
          <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  "min-h-12 w-full rounded-xl border-violet-100 pl-3 text-left font-normal transition duration-300 hover:border-violet-200 hover:bg-violet-50/30 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10",
                  !date && "text-muted-foreground"
                )}
                disabled={demoMode}
              >
                {date ? format(date, "PPP") : <span>Pick a date</span>}
                <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={date}
                onSelect={(selectedDate) => {
                  if (selectedDate) {
                    const nextDate = new Date(selectedDate);
                    if (date) {
                      nextDate.setHours(
                        date.getHours(),
                        date.getMinutes(),
                        date.getSeconds(),
                        date.getMilliseconds()
                      );
                    }
                    setValue("date", nextDate, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                    setDatePickerOpen(false);
                  }
                }}
                disabled={(calendarDate) =>
                  calendarDate > new Date() || calendarDate < new Date("1900-01-01")
                }
              />
            </PopoverContent>
          </Popover>

          <Input
            type="time"
            aria-label="Transaction time"
            value={date ? format(date, "HH:mm") : ""}
            onChange={(e) => {
              const [hoursStr, minutesStr] = e.target.value.split(":");
              const hours = Number(hoursStr);
              const minutes = Number(minutesStr);
              if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
                return;
              }
              const nextDate = date ? new Date(date) : new Date();
              nextDate.setHours(hours, minutes, 0, 0);
              setValue("date", nextDate, {
                shouldDirty: true,
                shouldValidate: true,
              });
            }}
            disabled={demoMode}
            className="min-h-12 rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10"
          />
        </div>
        {errors.date && (
          <p className="text-sm text-red-500">{errors.date.message}</p>
        )}
      </div>

      {/* Description */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Description</label>
        <Input
          placeholder="Enter description"
          {...register("description")}
          disabled={demoMode}
          className="min-h-12 rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10"
        />
        {errors.description && (
          <p className="text-sm text-red-500">{errors.description.message}</p>
        )}
      </div>

      {/* Recurring Toggle */}
      {!isTransferMode ? (
      <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-violet-100 p-4 transition duration-300 hover:shadow-[0_14px_30px_-22px_rgba(109,40,217,0.16)] min-[420px]:flex-row min-[420px]:items-center min-[420px]:justify-between">
        <div className="min-w-0 space-y-0.5">
          <label className="text-base font-medium">Recurring Transaction</label>
          <div className="text-sm leading-6 text-muted-foreground">
            Set up a recurring schedule for this transaction
          </div>
        </div>
        <Switch
          className="self-start min-[420px]:self-auto"
          checked={isRecurring}
          onCheckedChange={(checked) => {
            setValue("isRecurring", checked, {
              shouldDirty: true,
              shouldValidate: true,
            });
            if (!checked) {
              setValue("recurringInterval", undefined, {
                shouldDirty: true,
                shouldValidate: true,
              });
              setValue("nextRecurringDate", null, {
                shouldDirty: true,
                shouldValidate: true,
              });
            } else {
              const nextInterval = getValues("recurringInterval") ?? "DAILY";
              if (!getValues("recurringInterval")) {
                setValue("recurringInterval", nextInterval, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
              }
              if (!getValues("nextRecurringDate")) {
                const defaultNext = getRecurringPreview(getValues("date"), nextInterval);
                if (defaultNext) {
                  setValue("nextRecurringDate", defaultNext, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }
              }
            }
          }}
          disabled={demoMode}
        />
      </div>
      ) : null}

      {/* Recurring Interval & Next Date/Time */}
      {!isTransferMode && isRecurring && (
        <div className="space-y-3">
          <div className="space-y-2">
            <label className="text-sm font-medium">Recurring Interval</label>
            <Select
              onValueChange={(value) => {
                const interval = value as TransactionFormValues["recurringInterval"];
                setValue("recurringInterval", interval, {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                const computedNext = getRecurringPreview(getValues("date"), interval);
                if (computedNext) {
                  setValue("nextRecurringDate", computedNext, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }
              }}
              value={recurringInterval}
              disabled={demoMode}
            >
              <SelectTrigger className="min-h-12 w-full rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10">
                <SelectValue placeholder="Select interval" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                sideOffset={8}
                className="z-[140] overflow-hidden rounded-xl border border-violet-100 bg-white/98 shadow-[0_24px_56px_-28px_rgba(15,23,42,0.3)] backdrop-blur-xl"
              >
                <SelectItem value="DAILY">Daily</SelectItem>
                <SelectItem value="WEEKLY">Weekly</SelectItem>
                <SelectItem value="MONTHLY">Monthly</SelectItem>
                <SelectItem value="YEARLY">Yearly</SelectItem>
              </SelectContent>
            </Select>
            {errors.recurringInterval && (
              <p className="text-sm text-red-500">
                {errors.recurringInterval.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Next Recurring Date &amp; Time</label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_9.5rem]">
              <Popover
                open={nextRecurringDatePickerOpen}
                onOpenChange={setNextRecurringDatePickerOpen}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className={cn(
                      "min-h-12 w-full rounded-xl border-violet-100 pl-3 text-left font-normal transition duration-300 hover:border-violet-200 hover:bg-violet-50/30 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10",
                      !recurringPreview && "text-muted-foreground"
                    )}
                    disabled={demoMode}
                  >
                    {recurringPreview ? (
                      format(recurringPreview, "PPP")
                    ) : (
                      <span>Pick next date</span>
                    )}
                    <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={recurringPreview ?? undefined}
                    onSelect={(selectedDate) => {
                      if (selectedDate) {
                        const baseTime = recurringPreview ?? date ?? new Date();
                        const nextDate = new Date(selectedDate);
                        nextDate.setHours(
                          baseTime.getHours(),
                          baseTime.getMinutes(),
                          0,
                          0
                        );
                        setValue("nextRecurringDate", nextDate, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                        setNextRecurringDatePickerOpen(false);
                      }
                    }}
                    disabled={(calendarDate) => calendarDate < new Date("1900-01-01")}
                  />
                </PopoverContent>
              </Popover>

              <Input
                type="time"
                aria-label="Next recurring time"
                value={recurringPreview ? format(recurringPreview, "HH:mm") : ""}
                onChange={(e) => {
                  const [hoursStr, minutesStr] = e.target.value.split(":");
                  const hours = Number(hoursStr);
                  const minutes = Number(minutesStr);
                  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
                    return;
                  }
                  const nextDate = recurringPreview
                    ? new Date(recurringPreview)
                    : new Date();
                  nextDate.setHours(hours, minutes, 0, 0);
                  setValue("nextRecurringDate", nextDate, {
                    shouldDirty: true,
                    shouldValidate: true,
                  });
                }}
                disabled={demoMode}
                className="min-h-12 rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:shadow-[0_12px_28px_-20px_rgba(109,40,217,0.18)] sm:min-h-10"
              />
            </div>
          </div>

          {recurringPreview ? (
            <p className="rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs text-violet-900">
              Next scheduled transaction:{" "}
              <span className="font-semibold">
                {format(recurringPreview, "PPP · p")}
              </span>
            </p>
          ) : null}
        </div>
      )}

      {/* Actions */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-12 w-full rounded-xl border-violet-100 transition duration-300 hover:border-violet-200 hover:bg-violet-50 hover:shadow-[0_14px_30px_-20px_rgba(109,40,217,0.18)] sm:min-h-10"
          onClick={onCancel ?? (() => router.back())}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="min-h-12 w-full rounded-xl bg-slate-950 shadow-[0_16px_34px_-18px_rgba(15,23,42,0.75)] transition duration-300 hover:bg-slate-900 hover:shadow-[0_20px_42px_-18px_rgba(109,40,217,0.55)] sm:min-h-10"
          disabled={
            transactionLoading ||
            demoMode ||
            (isTransferMode &&
              (!numericAmount ||
                numericAmount > Number(selectedAccount?.balance ?? 0) ||
                !toAccountId ||
                toAccountId === accountId))
          }
        >
          {transactionLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {isTransferMode
                ? "Transferring..."
                : editMode
                  ? "Updating..."
                  : "Creating..."}
            </>
          ) : demoMode ? (
            "Read-Only Demo"
          ) : isTransferMode ? (
            "Transfer Funds"
          ) : editMode ? (
            "Update Transaction"
          ) : (
            "Create Transaction"
          )}
        </Button>
      </div>
    </form>
  );
}

function normalizeScannedCategory(
  category: string,
  categories: CategoryOption[]
) {
  const normalized = category.trim().toLowerCase();
  const match = categories.find((option) => {
    const id = option.id.toLowerCase();
    const name = option.name.toLowerCase();

    return (
      id === normalized ||
      name === normalized ||
      id.replace(/-/g, " ") === normalized
    );
  });

  return match?.id ?? "other-expense";
}

function getRecurringPreview(
  date: Date | undefined,
  interval: TransactionFormValues["recurringInterval"],
) {
  if (!date || !interval) return null;

  const next = new Date(date);
  if (interval === "DAILY") next.setDate(next.getDate() + 1);
  if (interval === "WEEKLY") next.setDate(next.getDate() + 7);
  if (interval === "MONTHLY") next.setMonth(next.getMonth() + 1);
  if (interval === "YEARLY") next.setFullYear(next.getFullYear() + 1);
  return next;
}
