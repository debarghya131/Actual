import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";

import DashboardShellClient from "@/components/dashboard-shell-client";
import DashboardMobileNav from "@/components/dashboard-mobile-nav";
import DashboardSidebar, {
  dashboardSidebarWidthClass,
} from "@/components/dashboard-sidebar";
import { checkUser } from "@/lib/checkUser";
import { getCachedUserAccounts } from "@/lib/dashboard-data";

type AccountList = Awaited<ReturnType<typeof getCachedUserAccounts>>;

async function DashboardDesktopNavigation({
  accounts,
}: {
  accounts: Promise<AccountList>;
}) {
  return <DashboardSidebar accounts={await accounts} />;
}

async function DashboardMobileNavigation({
  accounts,
}: {
  accounts: Promise<AccountList>;
}) {
  return <DashboardMobileNav accounts={await accounts} />;
}

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await checkUser();

  if (!user) {
    redirect("/sign-in");
  }

  // Start navigation data immediately, but do not make every dashboard page
  // wait for it. The dashboard body can stream while account navigation loads.
  const accounts = getCachedUserAccounts(user.id);

  return (
    <DashboardShellClient
      desktopNavigation={
        <Suspense
          fallback={
            <aside
              className={`hidden h-full shrink-0 border-r border-violet-100 bg-white/92 lg:flex ${dashboardSidebarWidthClass}`}
              aria-hidden="true"
            />
          }
        >
          <DashboardDesktopNavigation accounts={accounts} />
        </Suspense>
      }
      mobileNavigation={
        <Suspense
          fallback={
            <div
              className="h-[73px] border-b border-violet-100 bg-white/92 px-3 py-3 min-[380px]:px-4 lg:hidden"
              aria-hidden="true"
            />
          }
        >
          <DashboardMobileNavigation accounts={accounts} />
        </Suspense>
      }
    >
      {children}
    </DashboardShellClient>
  );
}
