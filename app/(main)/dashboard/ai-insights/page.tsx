import AiInsightsWorkspace from "@/app/(main)/dashboard/_components/ai-insights-workspace";
import { checkUser } from "@/lib/checkUser";
import { getCachedUserAccounts } from "@/lib/dashboard-data";
import { redirect } from "next/navigation";

export default async function AiInsightsPage() {
  const user = await checkUser();
  if (!user) redirect("/sign-in");
  const accounts = await getCachedUserAccounts(user.id);

  return (
    <div className="flex h-full min-h-full w-full flex-1 flex-col min-w-0 lg:min-h-0">
      <AiInsightsWorkspace accounts={accounts} />
    </div>
  );
}
