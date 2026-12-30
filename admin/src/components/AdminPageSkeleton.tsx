'use client';

import { AdminSidebar } from './AdminSidebar';

type SkeletonVariant = 'dashboard' | 'staff' | 'cards' | 'table' | 'scanner';

export function AdminPageSkeleton({
  variant = 'dashboard',
}: {
  variant?: SkeletonVariant;
}) {
  return (
    <div className="min-h-screen bg-[#fafaf9] text-stone-900 flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 p-4 pb-28 sm:p-7 md:pb-8 lg:p-9 min-w-0">
        <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200/80 pb-5">
            <div className="space-y-2">
              <div className="h-7 w-44 rounded-full admin-skeleton" />
              <div className="h-3.5 w-64 rounded-full admin-skeleton" />
            </div>
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-28 rounded-full admin-skeleton" />
              <div className="h-9 w-24 rounded-full admin-skeleton" />
            </div>
          </div>

          {variant === 'scanner' ? (
            <div className="mx-auto max-w-xl space-y-4">
              <div className="aspect-square max-w-sm mx-auto rounded-3xl admin-skeleton" />
              <div className="h-24 rounded-2xl admin-skeleton" />
            </div>
          ) : variant === 'cards' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div key={idx} className="h-52 sm:h-60 rounded-2xl admin-skeleton" />
              ))}
            </div>
          ) : variant === 'table' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-24 rounded-2xl admin-skeleton" />
                ))}
              </div>
              <div className="h-12 w-full rounded-2xl admin-skeleton" />
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="h-20 rounded-2xl admin-skeleton" />
                ))}
              </div>
            </div>
          ) : variant === 'staff' ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 space-y-6">
                <div className="h-80 rounded-2xl admin-skeleton" />
                <div className="h-64 rounded-2xl admin-skeleton" />
              </div>
              <div className="xl:col-span-4">
                <div className="h-72 rounded-2xl admin-skeleton" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="h-28 rounded-2xl admin-skeleton" />
                  ))}
                </div>
                <div className="h-64 rounded-2xl admin-skeleton" />
                <div className="h-52 rounded-2xl admin-skeleton" />
              </div>
              <div className="xl:col-span-4 space-y-6">
                <div className="h-48 rounded-2xl admin-skeleton" />
                <div className="h-64 rounded-2xl admin-skeleton" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
