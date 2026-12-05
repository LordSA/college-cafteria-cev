'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { UtensilsCrossed, Home, ReceiptText } from 'lucide-react';
import { RainyMascotIllustration } from '../components/RainyMascotIllustration';

interface FeaturedDish {
  id: string;
  name: string;
  image_url: string | null;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function NotFound() {
  const [featuredDishes, setFeaturedDishes] = useState<FeaturedDish[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function loadSuggestions() {
      if (!API_BASE_URL) return;
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/menu?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!json?.success || !Array.isArray(json.data) || cancelled) return;

        const available = json.data.filter((item: any) => {
          if (item.is_archived || !item.is_available) return false;
          if (item.track_inventory && (item.stock_quantity ?? 0) <= 0) return false;
          return true;
        });

        const prioritized = [
          ...available.filter((i: any) => Boolean(i.image_url)),
          ...available.filter((i: any) => !i.image_url),
        ].slice(0, 3);

        if (!cancelled) {
          setFeaturedDishes(
            prioritized.map((i: any) => ({
              id: i.id,
              name: i.name,
              image_url: i.image_url || null,
            }))
          );
        }
      } catch {
      }
    }

    loadSuggestions();
    return () => {
      cancelled = true;
    };
  }, []);

  const fallbackCards = [
    { id: 'menu', name: "Today's Menu", href: '/menu', icon: UtensilsCrossed },
    { id: 'home', name: 'Canteen Home', href: '/', icon: Home },
    { id: 'orders', name: 'My Orders', href: '/orders', icon: ReceiptText },
  ];

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 transition-colors duration-200 px-5 sm:px-8 py-10 pb-28 md:pb-12">
      <main className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-8">
        <div className="lg:col-span-6 space-y-6 order-2 lg:order-1">
          <div className="space-y-2.5 text-center lg:text-left">
            <h1 className="font-serif text-5xl sm:text-7xl font-black tracking-tight text-stone-900 dark:text-white leading-none">
              Oops!
            </h1>
            <p className="text-sm sm:text-base font-medium text-[#ff5e3a] dark:text-orange-400">
              Sorry, it seems we&apos;ve run out of this page...
            </p>
          </div>

          <div className="max-w-md mx-auto lg:mx-0 space-y-3">
            <p className="text-xs font-bold text-stone-700 dark:text-stone-300 text-center lg:text-left">
              {featuredDishes.length > 0 ? 'Find Available Dishes' : 'Quick Destinations'}
            </p>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {featuredDishes.length > 0
                ? featuredDishes.map((dish) => (
                    <Link
                      key={dish.id}
                      href="/menu"
                      className="group rounded-2xl border border-[#ff5e3a]/25 dark:border-white/15 bg-white dark:bg-[#161822] p-2 text-center shadow-xs hover:border-[#ff5e3a] hover:shadow-md hover:shadow-orange-500/10 hover:-translate-y-0.5 transition"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-orange-50 dark:bg-white/5 flex items-center justify-center">
                        {dish.image_url ? (
                          <img
                            src={dish.image_url}
                            alt={dish.name}
                            className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                          />
                        ) : (
                          <UtensilsCrossed className="h-5 w-5 text-[#ff5e3a]" />
                        )}
                      </div>
                      <p className="mt-1.5 text-[11px] font-bold text-stone-800 dark:text-stone-200 truncate px-0.5">
                        {dish.name}
                      </p>
                    </Link>
                  ))
                : fallbackCards.map((card) => {
                    const IconComp = card.icon;
                    return (
                      <Link
                        key={card.id}
                        href={card.href}
                        className="group rounded-2xl border border-[#ff5e3a]/25 dark:border-white/15 bg-white dark:bg-[#161822] p-2 text-center shadow-xs hover:border-[#ff5e3a] hover:shadow-md hover:shadow-orange-500/10 hover:-translate-y-0.5 transition"
                      >
                        <div className="aspect-[4/3] w-full rounded-xl bg-gradient-to-br from-orange-50 to-amber-50/70 dark:from-[#ff5e3a]/15 dark:to-orange-950/30 flex items-center justify-center">
                          <IconComp className="h-6 w-6 text-[#ff5e3a] group-hover:scale-110 transition" />
                        </div>
                        <p className="mt-1.5 text-[11px] font-bold text-stone-800 dark:text-stone-200 truncate px-0.5">
                          {card.name}
                        </p>
                      </Link>
                    );
                  })}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <div className="h-px flex-1 bg-stone-200 dark:bg-white/10" />
              <span className="text-[11px] font-semibold text-stone-400 dark:text-stone-400">or</span>
              <div className="h-px flex-1 bg-stone-200 dark:bg-white/10" />
            </div>

            <div className="flex justify-center pt-1">
              <Link
                href="/menu"
                className="inline-flex items-center justify-center rounded-full bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-8 py-3 text-xs font-bold text-white shadow-lg shadow-orange-500/25 hover:opacity-95 active:scale-95 transition"
              >
                Find Fresh Dishes
              </Link>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 flex items-center justify-center order-1 lg:order-2">
          <div className="relative w-full max-w-[270px] sm:max-w-[330px] flex items-center justify-center">
            <RainyMascotIllustration mood="sad" />
          </div>
        </div>
      </main>
    </div>
  );
}
