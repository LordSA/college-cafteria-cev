export default function CustomerRootLoading() {
  return (
    <div className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] pb-32 transition-colors duration-200">
      <div className="md:hidden rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a]/90 via-[#ff7043]/90 to-[#ffa040]/90 px-4 pb-6 pt-tauri-compact">
        <div className="h-6 w-32 rounded-full bg-white/25 animate-pulse" />
        <div className="mt-4 h-11 w-full rounded-full bg-white/25 animate-pulse" />
      </div>
      <div className="mx-auto max-w-4xl px-4 py-6 space-y-4">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-24 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-4 flex items-center gap-4 animate-pulse"
          >
            <div className="h-14 w-14 rounded-2xl bg-stone-200 dark:bg-white/10 flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 rounded-full bg-stone-200 dark:bg-white/10" />
              <div className="h-3 w-1/3 rounded-full bg-stone-100 dark:bg-white/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
