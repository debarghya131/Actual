import AiInsightsWorkspace from "@/app/(main)/dashboard/_components/ai-insights-workspace";
import { demoAccounts } from "@/lib/demo-data";

export default function DemoAiInsightsPage() {
  return (
    <div className="flex h-full min-h-full w-full flex-1 flex-col min-w-0 lg:min-h-0">
      <AiInsightsWorkspace demoMode accounts={demoAccounts} />
    </div>
  );
}
