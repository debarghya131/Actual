import { cache } from "react";

import { db } from "@/lib/prisma";

export const getCachedUserAccounts = cache(async (userId: string) => {
  const rawAccounts = await db.account.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      name: true,
      type: true,
      balance: true,
      isDefault: true,
    },
  });

  return rawAccounts.map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    balance: Number(account.balance),
    isDefault: account.isDefault,
  }));
});
