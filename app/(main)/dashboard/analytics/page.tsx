import { redirect } from "next/navigation";

import { AccountChart } from "@/app/(main)/account/_components/account-chart";
import { getAnalyticsSummaryForUser } from "@/lib/analytics-data";
import { checkUser } from "@/lib/checkUser";
import { getCachedUserAccounts } from "@/lib/dashboard-data";
import { db } from "@/lib/prisma";

export default async function AnalyticsPage() {
  const user = await checkUser();

  if (!user) {
    redirect("/sign-in");
  }

  const [accounts, initialData, userCategories] = await Promise.all([
    getCachedUserAccounts(user.id),
    getAnalyticsSummaryForUser(user.id, {
      accountId: "all",
      dateRange: "3M",
    }),
    db.userCategory.findMany({
      where: { userId: user.id },
      select: {
        slug: true,
        name: true,
        type: true,
        color: true,
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const chartAccounts = accounts.map((account) => ({
    id: account.id,
    name: account.name,
  }));

  const customCategories = userCategories.map((category) => ({
    id: category.slug,
    name: category.name,
    type: category.type,
    color: category.color,
  }));

  return (
    <div className="flex h-full min-h-full w-full flex-1 flex-col min-w-0 lg:min-h-0 overflow-x-hidden px-3 py-4 min-[420px]:px-4 sm:px-5 sm:py-5 lg:px-6 xl:px-7">
      <div className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col min-h-0">
        <AccountChart
          accounts={chartAccounts}
          initialData={initialData}
          customCategories={customCategories}
        />
      </div>
    </div>
  );
}
