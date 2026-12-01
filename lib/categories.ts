import { categoryColors, defaultCategories } from "@/data/categories";

export type CategoryOption = {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE";
  color: string;
  isCustom?: boolean;
};

const CUSTOM_CATEGORY_PALETTE = [
  "#7c3aed", // violet
  "#0ea5e9", // sky
  "#10b981", // emerald
  "#f59e0b", // amber
  "#ec4899", // pink
  "#6366f1", // indigo
  "#14b8a6", // teal
  "#f97316", // orange
  "#8b5cf6", // purple
  "#06b6d4", // cyan
];

export function slugifyCategoryName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || name.trim().toLowerCase().replace(/\s+/g, "-");
}

export function formatCategoryName(name: string): string {
  return name
    .trim()
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function getFallbackCategoryColor(categoryId?: string | null): string {
  const key = (categoryId ?? "").trim().toLowerCase();
  if (!key) {
    return "#64748b";
  }

  if (categoryColors[key]) {
    return categoryColors[key];
  }

  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }

  return CUSTOM_CATEGORY_PALETTE[hash % CUSTOM_CATEGORY_PALETTE.length];
}

export function mergeCategoriesWithDefaults(
  userCategories: Array<{
    slug: string;
    name: string;
    type: "INCOME" | "EXPENSE";
    color?: string | null;
  }> = []
): CategoryOption[] {
  const merged = new Map<string, CategoryOption>();

  for (const cat of defaultCategories) {
    const type = cat.type as "INCOME" | "EXPENSE";
    merged.set(`${type}:${cat.id.toLowerCase()}`, {
      id: cat.id,
      name: cat.name,
      type,
      color: cat.color,
      isCustom: false,
    });
  }

  for (const cat of userCategories) {
    const key = `${cat.type}:${cat.slug.toLowerCase()}`;
    if (!merged.has(key)) {
      merged.set(key, {
        id: cat.slug,
        name: cat.name,
        type: cat.type,
        color: cat.color || getFallbackCategoryColor(cat.slug),
        isCustom: true,
      });
    }
  }

  return Array.from(merged.values());
}
