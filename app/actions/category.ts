"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";

import { defaultCategories } from "@/data/categories";
import { enforceRateLimit } from "@/lib/arcjet";
import {
  formatCategoryName,
  getFallbackCategoryColor,
  slugifyCategoryName,
} from "@/lib/categories";
import { db } from "@/lib/prisma";

type CreateUserCategoryInput = {
  name: string;
  type: "INCOME" | "EXPENSE";
  color?: string;
};

export async function createUserCategory({
  name,
  type,
  color,
}: CreateUserCategoryInput) {
  try {
    const { userId } = await auth();
    if (!userId) {
      throw new Error("Unauthorized");
    }

    await enforceRateLimit("createUserCategory", userId);

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      throw new Error("User not found");
    }

    const trimmedName = name.trim().replace(/\s+/g, " ");
    if (!trimmedName) {
      throw new Error("Category name is required");
    }

    if (trimmedName.length > 48) {
      throw new Error("Category name must be 48 characters or fewer");
    }

    const slug = slugifyCategoryName(trimmedName);
    const formattedName = formatCategoryName(trimmedName);

    const matchingDefault = defaultCategories.find(
      (cat) =>
        cat.type === type &&
        (cat.id.toLowerCase() === slug ||
          cat.name.toLowerCase() === formattedName.toLowerCase())
    );

    if (matchingDefault) {
      return {
        success: true,
        data: {
          id: matchingDefault.id,
          name: matchingDefault.name,
          type: matchingDefault.type as "INCOME" | "EXPENSE",
          color: matchingDefault.color,
          isCustom: false,
        },
      };
    }

    const resolvedColor = color?.trim() || getFallbackCategoryColor(slug);

    const saved = await db.userCategory.upsert({
      where: {
        userId_type_slug: {
          userId: user.id,
          type,
          slug,
        },
      },
      update: {
        name: formattedName,
      },
      create: {
        userId: user.id,
        slug,
        name: formattedName,
        type,
        color: resolvedColor,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/transaction/create");
    revalidatePath("/dashboard/budgets");
    revalidatePath("/dashboard/analytics");
    revalidatePath("/dashboard/reports");

    return {
      success: true,
      data: {
        id: saved.slug,
        name: saved.name,
        type: saved.type,
        color: saved.color,
        isCustom: true,
      },
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to save custom category",
    };
  }
}

export async function deleteUserCategory({
  slug,
  type,
}: {
  slug: string;
  type: "INCOME" | "EXPENSE";
}) {
  try {
    const { userId } = await auth();
    if (!userId) {
      throw new Error("Unauthorized");
    }

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
      select: { id: true },
    });

    if (!user) {
      throw new Error("User not found");
    }

    const normalizedSlug = slug.trim().toLowerCase();
    if (!normalizedSlug) {
      throw new Error("Category is required");
    }

    await db.userCategory.deleteMany({
      where: {
        userId: user.id,
        type,
        slug: normalizedSlug,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/transaction/create");
    revalidatePath("/dashboard/budgets");
    revalidatePath("/dashboard/analytics");
    revalidatePath("/dashboard/reports");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to delete custom category",
    };
  }
}
