import { redirect } from "next/navigation";

import MonthlyReportsViewer from "@/app/(main)/dashboard/_components/monthly-reports-viewer";
import { checkUser } from "@/lib/checkUser";
import { getCachedUserAccounts } from "@/lib/dashboard-data";
import { getMonthlyReportsForUser } from "@/lib/reports-data";

export default async function ReportsPage() {
  const user = await checkUser();

  if (!user) {
    redirect("/sign-in");
  }

  const [reports, accounts] = await Promise.all([
    getMonthlyReportsForUser(user.id),
    getCachedUserAccounts(user.id),
  ]);

  return (
    <div className="flex h-full min-h-full w-full flex-1 flex-col min-w-0 lg:min-h-0">
      <MonthlyReportsViewer
        reports={reports}
        accounts={accounts.map((account) => ({ id: account.id, name: account.name }))}
      />
    </div>
  );
}
