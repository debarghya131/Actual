import { db } from "@/lib/prisma";

export type BudgetSettings = {
  rolloverEnabled: boolean;
  alertThreshold: number;
  rolledOverMonths: string[];
};

export const DEFAULT_BUDGET_SETTINGS: BudgetSettings = {
  rolloverEnabled: false,
  alertThreshold: 80,
  rolledOverMonths: [],
};

export type DashboardPreferences = {
  monthlyBudgetTargets: Record<string, string>;
  savingsGoalTargets: Record<string, string>;
  categoryTargetsByMonth: Record<string, Record<string, string>>;
  visibleCategoryIdsByMonth: Record<string, string[]>;
  budgetSettings: BudgetSettings;
};

export const EMPTY_DASHBOARD_PREFERENCES: DashboardPreferences = {
  monthlyBudgetTargets: {},
  savingsGoalTargets: {},
  categoryTargetsByMonth: {},
  visibleCategoryIdsByMonth: {},
  budgetSettings: DEFAULT_BUDGET_SETTINGS,
};

type DashboardPreferencesDelegate = {
  findUnique: (args: { where: { userId: string } }) => Promise<{
    monthlyBudgetTargets: unknown;
    savingsGoalTargets: unknown;
    categoryTargetsByMonth: unknown;
    visibleCategoryIdsByMonth: unknown;
    budgetSettings: unknown;
  } | null>;
  upsert: (args: {
    where: { userId: string };
    update: {
      monthlyBudgetTargets: Record<string, string>;
      savingsGoalTargets: Record<string, string>;
      categoryTargetsByMonth: Record<string, Record<string, string>>;
      visibleCategoryIdsByMonth: Record<string, string[]>;
      budgetSettings: BudgetSettings;
    };
    create: {
      userId: string;
      monthlyBudgetTargets: Record<string, string>;
      savingsGoalTargets: Record<string, string>;
      categoryTargetsByMonth: Record<string, Record<string, string>>;
      visibleCategoryIdsByMonth: Record<string, string[]>;
      budgetSettings: BudgetSettings;
    };
  }) => Promise<unknown>;
};

type LegacyDashboardPreferencesRow = {
  monthly_budget_targets: unknown;
  savings_goal_targets: unknown;
  category_targets_by_month: unknown;
  visible_category_ids_by_month: unknown;
  budget_settings?: unknown;
};

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => {
      return typeof entry[0] === "string" && typeof entry[1] === "string";
    }),
  );
}

function asNestedStringRecord(value: unknown): Record<string, Record<string, string>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).map(([month, targets]) => [month, asStringRecord(targets)]),
  );
}

function asStringArrayByMonth(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).map(([month, ids]) => {
      if (!Array.isArray(ids)) {
        return [month, []];
      }

      return [month, ids.filter((id): id is string => typeof id === "string")];
    }),
  );
}

function asBudgetSettings(value: unknown): BudgetSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return DEFAULT_BUDGET_SETTINGS;
  }

  const settings = value as Record<string, unknown>;
  const alertThreshold = Number(settings.alertThreshold);

  return {
    rolloverEnabled: settings.rolloverEnabled === true,
    alertThreshold:
      Number.isFinite(alertThreshold) && alertThreshold >= 50 && alertThreshold <= 100
        ? Math.round(alertThreshold)
        : DEFAULT_BUDGET_SETTINGS.alertThreshold,
    rolledOverMonths: Array.isArray(settings.rolledOverMonths)
      ? settings.rolledOverMonths
          .filter((month): month is string => typeof month === "string" && /^\d{4}-\d{2}$/.test(month))
          .slice(-24)
      : [],
  };
}

export function normalizeDashboardPreferences(
  preferences: DashboardPreferences,
): DashboardPreferences {
  return {
    monthlyBudgetTargets: asStringRecord(preferences.monthlyBudgetTargets),
    savingsGoalTargets: asStringRecord(preferences.savingsGoalTargets),
    categoryTargetsByMonth: asNestedStringRecord(preferences.categoryTargetsByMonth),
    visibleCategoryIdsByMonth: asStringArrayByMonth(
      preferences.visibleCategoryIdsByMonth,
    ),
    budgetSettings: asBudgetSettings(preferences.budgetSettings),
  };
}

function getDashboardPreferencesDelegate() {
  return (db as typeof db & { dashboardPreferences?: DashboardPreferencesDelegate })
    .dashboardPreferences;
}

function isMissingBudgetSettingsColumn(error: unknown) {
  if (!(error instanceof Error)) return false;

  return (
    error.message.includes("dashboard_preferences.budget_settings") ||
    error.message.includes('column "budget_settings" does not exist')
  );
}

async function getDashboardPreferencesLegacy(
  userId: string,
  includeBudgetSettings = true,
) {
  const selectedBudgetSettings = includeBudgetSettings ? ",\n        budget_settings" : "";
  const rows = await db.$queryRawUnsafe<Array<LegacyDashboardPreferencesRow>>(
    `
      SELECT
        monthly_budget_targets,
        savings_goal_targets,
        category_targets_by_month,
        visible_category_ids_by_month${selectedBudgetSettings}
      FROM dashboard_preferences
      WHERE user_id = $1
      LIMIT 1
    `,
    userId,
  );

  return rows[0] ?? null;
}

async function getLegacyPreferencesWithCompatibility(userId: string) {
  try {
    return await getDashboardPreferencesLegacy(userId);
  } catch (error) {
    if (!isMissingBudgetSettingsColumn(error)) throw error;
    return getDashboardPreferencesLegacy(userId, false);
  }
}

export async function getDashboardPreferences(
  userId: string,
): Promise<DashboardPreferences> {
  const delegate = getDashboardPreferencesDelegate();
  let row: Awaited<ReturnType<DashboardPreferencesDelegate["findUnique"]>> | LegacyDashboardPreferencesRow;

  if (delegate) {
    try {
      row = await delegate.findUnique({ where: { userId } });
    } catch (error) {
      if (!isMissingBudgetSettingsColumn(error)) throw error;
      row = await getLegacyPreferencesWithCompatibility(userId);
    }
  } else {
    row = await getLegacyPreferencesWithCompatibility(userId);
  }

  if (!row) {
    return EMPTY_DASHBOARD_PREFERENCES;
  }

  return {
    monthlyBudgetTargets: asStringRecord(
      "monthlyBudgetTargets" in row
        ? row.monthlyBudgetTargets
        : row.monthly_budget_targets
    ),
    savingsGoalTargets: asStringRecord(
      "savingsGoalTargets" in row
        ? row.savingsGoalTargets
        : row.savings_goal_targets
    ),
    categoryTargetsByMonth: asNestedStringRecord(
      "categoryTargetsByMonth" in row
        ? row.categoryTargetsByMonth
        : row.category_targets_by_month
    ),
    visibleCategoryIdsByMonth: asStringArrayByMonth(
      "visibleCategoryIdsByMonth" in row
        ? row.visibleCategoryIdsByMonth
        : row.visible_category_ids_by_month
    ),
    budgetSettings: asBudgetSettings(
      "budgetSettings" in row ? row.budgetSettings : row.budget_settings,
    ),
  };
}

async function saveDashboardPreferencesLegacy(
  userId: string,
  preferences: DashboardPreferences,
  includeBudgetSettings = true,
) {
  if (includeBudgetSettings) {
    await db.$executeRawUnsafe(
      `
        INSERT INTO dashboard_preferences (
          user_id,
          monthly_budget_targets,
          savings_goal_targets,
          category_targets_by_month,
          visible_category_ids_by_month,
          budget_settings
        )
        VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb)
        ON CONFLICT (user_id) DO UPDATE SET
          monthly_budget_targets = EXCLUDED.monthly_budget_targets,
          savings_goal_targets = EXCLUDED.savings_goal_targets,
          category_targets_by_month = EXCLUDED.category_targets_by_month,
          visible_category_ids_by_month = EXCLUDED.visible_category_ids_by_month,
          budget_settings = EXCLUDED.budget_settings,
          updated_at = now()
      `,
      userId,
      JSON.stringify(preferences.monthlyBudgetTargets),
      JSON.stringify(preferences.savingsGoalTargets),
      JSON.stringify(preferences.categoryTargetsByMonth),
      JSON.stringify(preferences.visibleCategoryIdsByMonth),
      JSON.stringify(preferences.budgetSettings),
    );
    return;
  }

  await db.$executeRawUnsafe(
    `
      INSERT INTO dashboard_preferences (
        user_id,
        monthly_budget_targets,
        savings_goal_targets,
        category_targets_by_month,
        visible_category_ids_by_month
      )
      VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb)
      ON CONFLICT (user_id) DO UPDATE SET
        monthly_budget_targets = EXCLUDED.monthly_budget_targets,
        savings_goal_targets = EXCLUDED.savings_goal_targets,
        category_targets_by_month = EXCLUDED.category_targets_by_month,
        visible_category_ids_by_month = EXCLUDED.visible_category_ids_by_month,
        updated_at = now()
    `,
    userId,
    JSON.stringify(preferences.monthlyBudgetTargets),
    JSON.stringify(preferences.savingsGoalTargets),
    JSON.stringify(preferences.categoryTargetsByMonth),
    JSON.stringify(preferences.visibleCategoryIdsByMonth),
  );
}

export async function saveDashboardPreferences(
  userId: string,
  preferences: DashboardPreferences,
) {
  const normalizedPreferences = normalizeDashboardPreferences(preferences);
  const delegate = getDashboardPreferencesDelegate();

  if (delegate) {
    try {
      await delegate.upsert({
        where: { userId },
        update: {
          monthlyBudgetTargets: normalizedPreferences.monthlyBudgetTargets,
          savingsGoalTargets: normalizedPreferences.savingsGoalTargets,
          categoryTargetsByMonth: normalizedPreferences.categoryTargetsByMonth,
          visibleCategoryIdsByMonth: normalizedPreferences.visibleCategoryIdsByMonth,
          budgetSettings: normalizedPreferences.budgetSettings,
        },
        create: {
          userId,
          monthlyBudgetTargets: normalizedPreferences.monthlyBudgetTargets,
          savingsGoalTargets: normalizedPreferences.savingsGoalTargets,
          categoryTargetsByMonth: normalizedPreferences.categoryTargetsByMonth,
          visibleCategoryIdsByMonth: normalizedPreferences.visibleCategoryIdsByMonth,
          budgetSettings: normalizedPreferences.budgetSettings,
        },
      });
      return;
    } catch (error) {
      if (!isMissingBudgetSettingsColumn(error)) throw error;
      await saveDashboardPreferencesLegacy(userId, normalizedPreferences, false);
      return;
    }
  }

  try {
    await saveDashboardPreferencesLegacy(userId, normalizedPreferences);
  } catch (error) {
    if (!isMissingBudgetSettingsColumn(error)) throw error;
    await saveDashboardPreferencesLegacy(userId, normalizedPreferences, false);
  }
}
