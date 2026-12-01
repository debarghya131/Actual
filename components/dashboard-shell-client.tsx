import type { ReactNode } from "react";

type DashboardShellClientProps = {
  desktopNavigation: ReactNode;
  mobileNavigation: ReactNode;
  children: ReactNode;
};

export default function DashboardShellClient({
  desktopNavigation,
  mobileNavigation,
  children,
}: DashboardShellClientProps) {
  return (
    <div className="flex min-h-full bg-[linear-gradient(180deg,_#fcfaff_0%,_#f6f0ff_100%)] lg:h-full lg:gap-6">
      {desktopNavigation}
      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-y-auto modern-scrollbar">
        {mobileNavigation}
        <div className="mx-auto flex w-full max-w-[104rem] flex-1 flex-col px-3 py-3 sm:px-4 sm:py-4 md:px-6 md:py-4.5 lg:h-full lg:min-h-0">
          <div className="flex min-h-full flex-1 flex-col lg:h-full lg:min-h-0">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
