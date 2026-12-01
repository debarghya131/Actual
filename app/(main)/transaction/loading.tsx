export default function TransactionLoading() {
  return (
    <section className="min-h-full w-full pb-6 sm:pb-8">
      <div className="mx-auto w-full max-w-[1680px] rounded-2xl border border-violet-100/90 bg-white/92 p-4 shadow-[0_22px_60px_-34px_rgba(91,33,182,0.18)] sm:rounded-[28px] sm:p-8">
        <div className="space-y-5" aria-busy="true" aria-label="Loading transactions">
          <div className="flex items-center justify-between border-b border-violet-100 pb-6">
            <div className="h-6 w-44 animate-pulse rounded bg-violet-100" />
            <div className="h-10 w-36 animate-pulse rounded-xl bg-violet-100" />
          </div>
          <div className="grid gap-3 lg:grid-cols-[1fr_repeat(4,130px)]">
            <div className="h-11 animate-pulse rounded-2xl bg-violet-50" />
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="h-11 animate-pulse rounded-2xl bg-violet-50" />
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl border border-violet-100">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="flex h-16 items-center gap-6 border-b border-violet-50 px-5 last:border-0">
                <div className="h-4 w-20 animate-pulse rounded bg-violet-100" />
                <div className="h-4 flex-1 animate-pulse rounded bg-violet-100" />
                <div className="h-6 w-24 animate-pulse rounded-full bg-violet-100" />
                <div className="h-4 w-20 animate-pulse rounded bg-violet-100" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
