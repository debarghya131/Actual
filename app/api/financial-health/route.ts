import { checkUser } from "@/lib/checkUser";
import {
  calculateFinancialHealthSnapshot,
  getFinancialHealthSnapshot,
  getMaxScore,
  SCORE_ITEMS,
} from "@/lib/financial-health";
import {
  DEMO_REFERENCE_DATE,
  demoAccounts,
  demoBudget,
  getDemoTransactions,
} from "@/lib/demo-data";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const isDemoRequest = new URL(request.url).searchParams.get("demo") === "1";
    let snapshot;

    if (isDemoRequest) {
      snapshot = calculateFinancialHealthSnapshot({
        balances: demoAccounts.map((account) => account.balance),
        transactions: getDemoTransactions().map((transaction) => ({
          type: transaction.type,
          amount: transaction.amount,
          isRecurring: transaction.isRecurring,
          date: transaction.date,
        })),
        budgetAmount: demoBudget.amount,
        referenceDate: DEMO_REFERENCE_DATE,
      });
    } else {
      const user = await checkUser();

      if (!user) {
        return Response.json(
          { error: "Unauthorized" },
          {
            status: 401,
            headers: { "Cache-Control": "no-store, max-age=0" },
          },
        );
      }

      snapshot = await getFinancialHealthSnapshot(user.id);
    }

    return Response.json(
      {
        score: snapshot.score,
        isReady: snapshot.isReady,
        activity: snapshot.activity,
        status: snapshot.status,
        parts: SCORE_ITEMS.map((item) => ({
          key: item.key,
          label: item.label,
          description: item.description,
          value: Math.round(snapshot.scoreParts[item.key]),
          max: getMaxScore(item.key),
        })),
      },
      {
        headers: { "Cache-Control": "private, no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Unable to calculate financial health score", error);

    return Response.json(
      { error: "Financial health score is temporarily unavailable." },
      {
        status: 503,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
