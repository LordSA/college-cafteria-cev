'use client';

export function CustomerLoadingScreen({
  message = 'Preparing your cafeteria experience...',
}: {
  message?: string;
}) {
  return (
    <div className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 flex flex-col items-center justify-center px-6 select-none">
      <div className="relative flex flex-col items-center text-center max-w-xs w-full">
        <div className="relative flex items-center justify-center mb-6">
          <div className="h-24 w-24 rounded-full border-2 border-[#ff5e3a]/20 border-t-[#ff5e3a] animate-spin" />
          <img
            src="/logo/logo_clr.svg"
            alt="Cafeteria CEV"
            className="absolute h-12 w-12 object-contain"
          />
        </div>
        <h2 className="text-base font-black tracking-tight uppercase text-stone-900 dark:text-white">
          Cafeteria CEV
        </h2>
        <p className="mt-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">
          {message}
        </p>
      </div>
    </div>
  );
}
