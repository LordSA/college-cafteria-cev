'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { UtensilsCrossed, Home, ReceiptText } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface FeaturedDish {
  id: string;
  name: string;
  image_url: string | null;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function NotFound() {
  const { user } = useAuth();
  const { activeTheme } = useTheme();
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
    <div className="min-h-screen flex flex-col bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 transition-colors duration-200 pb-24 md:pb-8">
      <header className="w-full">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 py-5 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <img
              src="/logo/logo_clr.svg"
              alt="Cafeteria CEV"
              className="h-8 w-8 object-contain"
            />
            <img
              src={activeTheme === 'dark' ? '/logo title.svg' : '/lg_title_blk.svg'}
              alt="Cafeteria CEV"
              className="h-4 sm:h-5 w-auto object-contain"
            />
          </Link>

          <nav className="flex items-center gap-5 sm:gap-7 text-xs font-semibold">
            <Link
              href="/menu"
              className="text-stone-600 dark:text-stone-300 hover:text-[#ff5e3a] transition"
            >
              Menu
            </Link>
            <Link
              href="/"
              className="hidden sm:inline-block text-stone-600 dark:text-stone-300 hover:text-[#ff5e3a] transition"
            >
              Home
            </Link>
            <Link
              href={user ? '/orders' : '/login'}
              className="rounded-full border border-[#ff5e3a]/60 dark:border-[#ff5e3a]/70 px-4 sm:px-5 py-1.5 text-xs font-bold text-[#ff5e3a] hover:bg-[#ff5e3a] hover:text-white transition"
            >
              {user ? 'My Orders' : 'Log In'}
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-8">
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

              <div className="flex justify-center lg:justify-center pt-1">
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
            <div className="relative w-full max-w-[300px] sm:max-w-[350px] flex items-center justify-center">
              <svg
                viewBox="0 0 360 400"
                className="w-full h-auto drop-shadow-sm select-none"
                role="img"
                aria-label="Illustration showing page not found"
              >
                <defs>
                  <linearGradient id="nfUmbrellaGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#ff4b4b" />
                    <stop offset="100%" stopColor="#ff7844" />
                  </linearGradient>
                  <linearGradient id="nfBlobGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={activeTheme === 'dark' ? '#ff5e3a' : '#ffe4d8'}
                      stopOpacity={activeTheme === 'dark' ? '0.2' : '0.85'}
                    />
                    <stop
                      offset="100%"
                      stopColor={activeTheme === 'dark' ? '#ffa040' : '#fff0e6'}
                      stopOpacity={activeTheme === 'dark' ? '0.1' : '0.75'}
                    />
                  </linearGradient>
                </defs>

                <rect x="65" y="135" width="230" height="230" rx="110" fill="url(#nfBlobGrad)" />

                <ellipse
                  cx="180"
                  cy="362"
                  rx="82"
                  ry="10"
                  fill={activeTheme === 'dark' ? '#000000' : '#e7d5cc'}
                  opacity="0.45"
                />

                <g fill="#ff7043" opacity="0.75">
                  <path d="M135 28 C135 28 130 37 130 40 A5 5 0 0 0 140 40 C140 37 135 28 135 28 Z" />
                  <path d="M172 18 C172 18 167 27 167 30 A5 5 0 0 0 177 30 C177 27 172 18 172 18 Z" />
                  <path d="M215 32 C215 32 210 41 210 44 A5 5 0 0 0 220 44 C220 41 215 32 215 32 Z" />
                  <path d="M155 56 C155 56 151 64 151 66 A4 4 0 0 0 159 66 C159 64 155 56 155 56 Z" />
                  <path d="M196 62 C196 62 192 70 192 72 A4 4 0 0 0 200 72 C200 70 196 62 196 62 Z" />
                  <path d="M238 66 C238 66 234 73 234 75 A4 4 0 0 0 242 75 C242 73 238 66 238 66 Z" />
                  <path d="M118 74 C118 74 114 81 114 83 A4 4 0 0 0 122 83 C122 81 118 74 118 74 Z" />
                </g>

                <g>
                  <path d="M142 150 L132 122 L156 138 Z" fill="#57534e" />
                  <path d="M218 150 L228 122 L204 138 Z" fill="#57534e" />

                  <path
                    d="M112 248 C108 188 136 146 180 146 C224 146 252 188 248 248 C254 295 234 352 180 352 C126 352 106 295 112 248 Z"
                    fill="#78716c"
                  />

                  <path
                    d="M112 245 C98 258 96 286 108 302 C116 298 122 284 122 266 Z"
                    fill="#57534e"
                  />

                  <ellipse cx="180" cy="278" rx="54" ry="64" fill="#fff7ed" />

                  <path d="M150 244 Q158 234 166 244" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
                  <path d="M172 242 Q180 232 188 242" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
                  <path d="M194 244 Q202 234 210 244" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
                  <path d="M161 264 Q169 254 177 264" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />
                  <path d="M183 264 Q191 254 199 264" fill="none" stroke="#ff7043" strokeWidth="3.5" strokeLinecap="round" />

                  <circle cx="154" cy="182" r="9.5" fill="#ffffff" />
                  <circle cx="155" cy="182" r="4" fill="#1c1917" />
                  <circle cx="206" cy="182" r="9.5" fill="#ffffff" />
                  <circle cx="205" cy="182" r="4" fill="#1c1917" />

                  <ellipse cx="180" cy="187" rx="6" ry="3.5" fill="#1c1917" />
                  <path d="M174 196 Q180 200 186 196" fill="none" stroke="#292524" strokeWidth="2.5" strokeLinecap="round" />

                  <line x1="126" y1="184" x2="96" y2="178" stroke={activeTheme === 'dark' ? '#d6d3d1' : '#292524'} strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="124" y1="191" x2="94" y2="192" stroke={activeTheme === 'dark' ? '#d6d3d1' : '#292524'} strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="126" y1="198" x2="98" y2="205" stroke={activeTheme === 'dark' ? '#d6d3d1' : '#292524'} strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="234" y1="184" x2="264" y2="178" stroke={activeTheme === 'dark' ? '#d6d3d1' : '#292524'} strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="236" y1="191" x2="266" y2="192" stroke={activeTheme === 'dark' ? '#d6d3d1' : '#292524'} strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="234" y1="198" x2="262" y2="205" stroke={activeTheme === 'dark' ? '#d6d3d1' : '#292524'} strokeWidth="2.5" strokeLinecap="round" />

                  <path d="M164 146 Q180 132 196 146 Q180 153 164 146 Z" fill="#16a34a" />
                </g>

                <g>
                  <line x1="205" y1="90" x2="205" y2="212" stroke="#1c1917" strokeWidth="4" strokeLinecap="round" />
                  <path
                    d="M205 212 C205 224 192 224 192 214"
                    fill="none"
                    stroke="#1c1917"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M244 218 C240 206 226 194 205 198 C215 212 228 228 244 218 Z"
                    fill="#57534e"
                  />
                  <path
                    d="M114 144 C132 96 278 96 296 144 Q264 134 234 144 Q205 134 176 144 Q145 134 114 144 Z"
                    fill="url(#nfUmbrellaGrad)"
                  />
                  <path
                    d="M205 102 C182 110 176 128 176 144"
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.35"
                    strokeWidth="2.2"
                  />
                  <path
                    d="M205 102 C228 110 234 128 234 144"
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity="0.35"
                    strokeWidth="2.2"
                  />
                  <circle cx="205" cy="94" r="4" fill="#292524" />
                </g>
              </svg>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
