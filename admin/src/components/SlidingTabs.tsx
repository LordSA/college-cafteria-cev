'use client';

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface SlidingTabItem<T extends string> {
  key: T;
  label: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
}

export function SlidingTabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'pill',
  size = 'md',
  className = '',
}: {
  items: ReadonlyArray<SlidingTabItem<T>>;
  value: T;
  onChange: (key: T) => void;
  variant?: 'pill' | 'soft';
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measure = useCallback(() => {
    const activeBtn = btnRefs.current[value];
    if (!activeBtn) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.ready
        ? prev
        : { left, width, ready: true }
    );
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items]);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    const activeBtn = btnRefs.current[value];
    if (!container || !activeBtn) return;
    const targetLeft = activeBtn.offsetLeft - (container.clientWidth - activeBtn.offsetWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [value]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(track);
    Object.values(btnRefs.current).forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [measure, items]);

  const padClass =
    size === 'xs'
      ? 'px-2.5 py-1 text-[11px]'
      : size === 'sm'
        ? 'px-3.5 py-1.5 text-[11px]'
        : 'px-4 py-2 text-xs';

  return (
    <div
      ref={scrollContainerRef}
      className={`max-w-full overflow-x-auto no-scrollbar rounded-full border border-[#e7e5e4] bg-white p-1 shadow-2xs ${className}`}
    >
      <div ref={trackRef} className="relative inline-flex items-center">
        {indicator.ready && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 bottom-0 left-0 rounded-full will-change-[transform,width] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              variant === 'soft'
                ? 'bg-[#FF5200]/15 border border-[#FF5200]/25'
                : 'bg-[#FF5200] shadow-xs shadow-[#FF5200]/25'
            }`}
            style={{
              width: `${indicator.width}px`,
              transform: `translate3d(${indicator.left}px, 0, 0)`,
            }}
          />
        )}

        {items.map((item) => {
          const isActive = item.key === value;
          return (
            <button
              key={item.key}
              ref={(el) => {
                btnRefs.current[item.key] = el;
              }}
              type="button"
              onClick={() => onChange(item.key)}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full font-bold whitespace-nowrap transition-colors duration-200 active:scale-95 ${padClass} ${
                isActive
                  ? variant === 'soft'
                    ? 'text-[#FF5200]'
                    : 'text-white'
                  : 'text-[#57534e] hover:text-[#1c1917]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge !== null && item.badge !== false && item.badge}
            </button>
          );
        })}
      </div>
    </div>
  );
}
