'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { NotificationBell } from '../components/NotificationBell';
import {
  Search,
  SlidersHorizontal,
  UtensilsCrossed,
  Coffee,
  Wine,
  Cake,
  Pizza,
  Apple,
  Cookie,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  Flame,
  AlertCircle,
  Grid,
  X,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { Navbar } from '../components/Navbar';
import { SidebarDrawer } from '../components/SidebarDrawer';
import { Footer } from '../components/Footer';
import { WelcomeLanding } from '../components/WelcomeLanding';
import { DishCartControl } from '../components/DishCartControl';
import { DishDetailSheet, type DishSheetItem } from '../components/DishDetailSheet';
import { FloatingCartBar } from '../components/FloatingCartBar';

interface ApiCategory {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

interface ApiMenuItem {
  id: string;
  category_id: string;
  category_name?: string;
  name: string;
  description: string | null;
  price: number;
  image_key: string | null;
  image_url: string | null;
  is_available: boolean;
  is_archived: boolean;
  track_inventory?: boolean;
  stock_quantity?: number;
  other_locked_quantity?: number;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function getCategoryIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.includes('coffee') || lower.includes('tea') || lower.includes('chai')) return Coffee;
  if (lower.includes('juice') || lower.includes('drink') || lower.includes('beverage') || lower.includes('shake')) return Wine;
  if (lower.includes('cake') || lower.includes('bakery') || lower.includes('dessert') || lower.includes('sweet')) return Cake;
  if (lower.includes('pizza') || lower.includes('burger') || lower.includes('fast')) return Pizza;
  if (lower.includes('fruit') || lower.includes('salad') || lower.includes('apple')) return Apple;
  if (lower.includes('snack') || lower.includes('bites') || lower.includes('cookie') || lower.includes('chips')) return Cookie;
  if (lower.includes('test') || lower.includes('hot') || lower.includes('special')) return Flame;
  return UtensilsCrossed;
}

function renderStockBalancePill(
  stockQuantity?: number,
  inCartQty = 0,
  compact = false,
  otherLocked = 0
) {
  if (stockQuantity === undefined) return null;
  const availableToCaller = Math.max(0, stockQuantity - otherLocked);
  const balanceStock = Math.max(0, availableToCaller - inCartQty);
  return (
    <span
      className={`inline-flex items-center rounded-full border font-bold tabular-nums ${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
        } ${balanceStock <= 5
          ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
          : 'border-stone-200/80 dark:border-white/15 bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200'
        }`}
    >
      {balanceStock} left
    </span>
  );
}

export default function CustomerHomePage() {
  const router = useRouter();
  const { user, profile, session, loading: authLoading } = useAuth();
  const { items: cartItems, addItem, updateQuantity, itemCount, subtotal, remainingSeconds, isTimerPaused, sessionId } = useCart();

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [menuItems, setMenuItems] = useState<ApiMenuItem[]>([]);
  const [itemClicks, setItemClicks] = useState<Record<string, number>>({});
  const [userPurchases, setUserPurchases] = useState<Record<string, number>>({});
  const [selectedDish, setSelectedDish] = useState<DishSheetItem | null>(null);
  const [walletBalancePaise, setWalletBalancePaise] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const displayName = profile?.display_name || user?.email?.split('@')[0] || 'Guest';

  useEffect(() => {
    try {
      const storedClicks = localStorage.getItem('cafteria_item_clicks');
      if (storedClicks) {
        setItemClicks(JSON.parse(storedClicks));
      }
    } catch { }
  }, []);

  const recordItemClick = (id: string) => {
    setItemClicks((prev) => {
      const updated = { ...prev, [id]: (prev[id] || 0) + 1 };
      try {
        localStorage.setItem('cafteria_item_clicks', JSON.stringify(updated));
      } catch { }
      return updated;
    });
  };

  const loadCatalog = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const menuHeaders: Record<string, string> = {};
      if (session?.access_token) {
        menuHeaders['Authorization'] = `Bearer ${session.access_token}`;
      }
      if (sessionId) {
        menuHeaders['x-session-id'] = sessionId;
      }

      const [catRes, menuRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/categories?t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`${API_BASE_URL}/api/v1/menu?t=${Date.now()}`, {
          cache: 'no-store',
          headers: menuHeaders,
        }),
      ]);

      if (catRes.ok) {
        const catJson = await catRes.json();
        if (catJson.success && Array.isArray(catJson.data)) {
          setCategories(catJson.data.filter((c: ApiCategory) => c.is_active));
        }
      }

      if (menuRes.ok) {
        const menuJson = await menuRes.json();
        if (menuJson.success && Array.isArray(menuJson.data)) {
          setMenuItems(menuJson.data.filter((m: ApiMenuItem) => !m.is_archived));
        }
      }
    } catch (err: unknown) {
      if (!silent) {
        const msg = err instanceof Error ? err.message : 'Unable to load menu';
        setError(msg);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [session?.access_token, sessionId]);

  useEffect(() => {
    loadCatalog(false);
    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadCatalog(true);
      }
    }, 5000);
    const handleFocus = () => loadCatalog(true);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        loadCatalog(true);
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadCatalog]);

  useEffect(() => {
    if (!session?.access_token) {
      setWalletBalancePaise(null);
      return;
    }

    let cancelled = false;
    const loadWalletBalance = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/wallet/me?t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        const paise = Number(json?.data?.wallet?.balance_paise);
        if (!cancelled && Number.isFinite(paise)) {
          setWalletBalancePaise(paise);
        }
      } catch { }
    };

    loadWalletBalance();
    const handleFocus = () => loadWalletBalance();
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        loadWalletBalance();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [session?.access_token]);

  useEffect(() => {
    async function loadPurchases() {
      if (!session?.access_token) return;
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/orders/me`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            const counts: Record<string, number> = {};
            for (const order of json.data) {
              if (Array.isArray(order.items)) {
                for (const it of order.items) {
                  const itemId = it.menu_item_id || it.id;
                  if (itemId) {
                    counts[itemId] = (counts[itemId] || 0) + (it.quantity || 1);
                  }
                }
              }
            }
            setUserPurchases(counts);
          }
        }
      } catch { }
    }

    loadPurchases();
  }, [session]);

  const cartQuantityMap = useMemo(() => {
    return new Map(cartItems.map((item) => [item.id, item.quantity]));
  }, [cartItems]);

  const isSearching = searchQuery.trim().length > 0;

  const isItemInStock = useCallback((item: ApiMenuItem) => {
    if (!item.is_available) return false;
    const isTracked = item.track_inventory !== false && Boolean(item.track_inventory);
    const maxStock = Math.max(0, (item.stock_quantity ?? 0) - (item.other_locked_quantity ?? 0));
    if (isTracked && maxStock <= 0) return false;
    return true;
  }, []);

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    const query = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(query) ||
        (item.description && item.description.toLowerCase().includes(query)) ||
        (item.category_name && item.category_name.toLowerCase().includes(query));

      const matchesCategory =
        selectedCategory === 'all' || item.category_id === selectedCategory;

      return matchesCategory && matchesSearch;
    });
  }, [isSearching, searchQuery, menuItems, selectedCategory]);

  const filteredProducts = useMemo(() => {
    return menuItems.filter((item) => {
      const matchesCategory =
        selectedCategory === 'all' || item.category_id === selectedCategory;

      return isItemInStock(item) && matchesCategory;
    });
  }, [menuItems, selectedCategory, isItemInStock]);

  const hotProducts = useMemo(() => {
    const available = menuItems.filter((item) => isItemInStock(item));
    return [...available]
      .sort((a, b) => {
        const scoreA = (itemClicks[a.id] || 0) * 2 + (userPurchases[a.id] || 0) * 5;
        const scoreB = (itemClicks[b.id] || 0) * 2 + (userPurchases[b.id] || 0) * 5;
        if (scoreB !== scoreA) {
          return scoreB - scoreA;
        }
        return (b.price || 0) - (a.price || 0);
      })
      .slice(0, 4);
  }, [menuItems, itemClicks, userPurchases, isItemInStock]);

  const currentCategoryLabel =
    selectedCategory === 'all'
      ? 'Dishes'
      : categories.find((c) => c.id === selectedCategory)?.name || 'Dishes';

  const categorizedSections = useMemo(() => {
    const sortByPopularity = (list: ApiMenuItem[]) =>
      [...list].sort((a, b) => {
        const scoreA = (itemClicks[a.id] || 0) * 2 + (userPurchases[a.id] || 0) * 5;
        const scoreB = (itemClicks[b.id] || 0) * 2 + (userPurchases[b.id] || 0) * 5;
        if (scoreB !== scoreA) {
          return scoreB - scoreA;
        }
        return (b.price || 0) - (a.price || 0);
      });

    if (selectedCategory !== 'all') {
      const cat = categories.find((c) => c.id === selectedCategory);
      const matching = sortByPopularity(filteredProducts);
      if (!cat) {
        return matching.length > 0
          ? [{ category: { id: selectedCategory, name: currentCategoryLabel, description: null, sort_order: 0, is_active: true }, items: matching, totalCount: matching.length }]
          : [];
      }
      return [{ category: cat, items: matching, totalCount: matching.length }];
    }

    const sections: Array<{ category: ApiCategory; items: ApiMenuItem[]; totalCount: number }> = [];
    for (const cat of categories) {
      const inStockInCat = sortByPopularity(
        menuItems.filter((item) => item.category_id === cat.id && isItemInStock(item))
      );
      if (inStockInCat.length > 0) {
        sections.push({
          category: cat,
          items: inStockInCat.slice(0, 6),
          totalCount: inStockInCat.length,
        });
      }
    }

    const knownIds = new Set(categories.map((c) => c.id));
    const uncategorized = sortByPopularity(
      menuItems.filter((item) => (!item.category_id || !knownIds.has(item.category_id)) && isItemInStock(item))
    );
    if (uncategorized.length > 0) {
      sections.push({
        category: { id: 'other', name: 'Other Dishes', description: null, sort_order: 999, is_active: true },
        items: uncategorized.slice(0, 6),
        totalCount: uncategorized.length,
      });
    }

    return sections;
  }, [categories, menuItems, filteredProducts, selectedCategory, currentCategoryLabel, itemClicks, userPurchases, isItemInStock]);

  const handleAddToCart = async (item: {
    id: string;
    name: string;
    price: number;
    imageUrl?: string | null;
    image_url?: string | null;
    categoryName?: string;
    category_name?: string;
    trackInventory?: boolean;
    track_inventory?: boolean;
    stockQuantity?: number;
    stock_quantity?: number;
    other_locked_quantity?: number;
  }) => {
    recordItemClick(item.id);
    if (!user) {
      router.push('/login?redirect=/cart');
      return;
    }

    const rawStock = item.stock_quantity ?? item.stockQuantity;
    const otherLocked = item.other_locked_quantity ?? 0;

    await addItem({
      id: item.id,
      name: item.name,
      price: item.price,
      image_url: item.image_url ?? item.imageUrl ?? null,
      category_name: item.category_name ?? item.categoryName,
      track_inventory: item.track_inventory ?? item.trackInventory ?? true,
      stock_quantity: rawStock !== undefined ? Math.max(0, rawStock - otherLocked) : undefined,
    });
    await loadCatalog(true);
  };

  const handleUpdateQty = async (id: string, qty: number) => {
    await updateQuantity(id, qty);
    await loadCatalog(true);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] pb-32 transition-colors duration-200">
        <div className="md:hidden rounded-b-[2rem] bg-[#FF5200] px-4 pb-5 pt-tauri-compact">
          <div className="h-6 w-36 rounded-full bg-white/25 animate-pulse" />
          <div className="mt-1.5 h-3 w-44 rounded-full bg-white/20 animate-pulse" />
          <div className="mt-4 h-11 w-full rounded-full bg-white/90 animate-pulse" />
        </div>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-5 space-y-6">
          <div className="flex gap-3.5 overflow-hidden">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="flex flex-col items-center gap-1.5 flex-shrink-0 animate-pulse">
                <div className="h-12 w-12 rounded-full bg-stone-200 dark:bg-white/10" />
                <div className="h-2.5 w-10 rounded-full bg-stone-200 dark:bg-white/10" />
              </div>
            ))}
          </div>
          <div className="flex gap-4 overflow-hidden">
            {[1, 2].map((n) => (
              <div key={n} className="w-72 h-64 flex-shrink-0 rounded-3xl bg-stone-200/70 dark:bg-white/[0.06] animate-pulse" />
            ))}
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-3.5 flex items-center gap-3.5 animate-pulse">
                <div className="h-16 w-16 rounded-2xl bg-stone-200 dark:bg-white/10 flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 rounded-full bg-stone-200 dark:bg-white/10" />
                  <div className="h-3 w-1/3 rounded-full bg-stone-100 dark:bg-white/5" />
                </div>
                <div className="h-11 w-11 rounded-full bg-stone-200 dark:bg-white/10 flex-shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <WelcomeLanding />;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] dark:bg-[#0d0e12] text-stone-900 dark:text-stone-100 flex flex-col pb-44 md:pb-0 transition-colors duration-200">
      <SidebarDrawer isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      <div className="hidden md:block">
        <Navbar />
      </div>

      <div className="md:hidden sticky top-0 z-30 bg-[#fafaf9]/95 dark:bg-[#0d0e12]/95 backdrop-blur-md border-b border-stone-200/70 dark:border-white/[0.06] shadow-[0_6px_20px_-10px_rgba(0,0,0,0.08)] transition-colors duration-200">
        <header className="rounded-b-[2rem] bg-[#FF5200] px-4 pb-5 pt-tauri-compact text-white shadow-lg shadow-[#FF5200]/15">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl pt-0.5 font-black tracking-tight text-white">
                Hi {displayName}
              </h1>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-bold text-orange-100">
                <span>What are you having today?</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/wallet"
                aria-label="Open Cafeteria Wallet"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md border border-white/25 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/30 transition active:scale-95 tabular-nums"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>
                  {walletBalancePaise !== null
                    ? `₹${(walletBalancePaise / 100).toFixed(walletBalancePaise % 100 === 0 ? 0 : 2)}`
                    : '₹0'}
                </span>
              </Link>
              <NotificationBell variant="mobile" />
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-3 rounded-full bg-white dark:bg-[#161822]/95 dark:border dark:border-white/10 px-4 py-2.5 text-stone-800 dark:text-white shadow-xl shadow-black/5 dark:shadow-black/40">
            <div className="flex flex-1 items-center gap-2.5">
              <Search className="h-4 w-4 text-[#FF5200] flex-shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search meals, snacks, drinks..."
                className="w-full bg-transparent text-sm font-medium text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 rounded-full text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 transition"
                  title="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowFilterModal(true)}
              title="Filter"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition ${selectedCategory !== 'all'
                ? 'bg-[#FF5200] text-white shadow-sm'
                : 'text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10'
                }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </header>

        {!isSearching && (
          <div className="flex items-center gap-3.5 overflow-x-auto px-4 py-2.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="flex flex-col items-center gap-1 flex-shrink-0 group focus:outline-none"
            >
              <div className={`flex h-12 w-12 items-center justify-center rounded-full shadow-xs transition-all duration-200 active:scale-90 ${selectedCategory === 'all'
                ? 'bg-[#FF5200] text-white shadow-md shadow-[#FF5200]/25'
                : 'bg-white dark:bg-[#161822] text-stone-700 dark:text-stone-200 border border-stone-200/80 dark:border-white/10'
                }`}>
                <Grid className="h-5 w-5" />
              </div>
              <span className={`text-[11px] font-semibold transition-colors ${selectedCategory === 'all' ? 'text-[#FF5200] font-bold' : 'text-stone-600 dark:text-stone-400'
                }`}>
                All
              </span>
            </button>

            {categories.map((cat) => {
              const IconComp = getCategoryIcon(cat.name);
              const isSelected = selectedCategory === cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(isSelected ? 'all' : cat.id)}
                  className="flex flex-col items-center gap-1 flex-shrink-0 group focus:outline-none"
                >
                  <div className={`flex h-12 w-12 items-center justify-center rounded-full shadow-xs transition-all duration-200 active:scale-90 ${isSelected
                    ? 'bg-[#FF5200] text-white shadow-md shadow-[#FF5200]/25'
                    : 'bg-white dark:bg-[#161822] text-stone-700 dark:text-stone-200 border border-stone-200/80 dark:border-white/10'
                    }`}>
                    <IconComp className="h-5 w-5" />
                  </div>
                  <span className={`text-[11px] font-semibold transition-colors ${isSelected ? 'text-[#FF5200] font-bold' : 'text-stone-600 dark:text-stone-400'
                    }`}>
                    {cat.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="hidden md:block py-6 bg-[#fafaf9] dark:bg-[#0d0e12]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-[#FF5200] p-8 text-white shadow-xl shadow-[#FF5200]/15">
            <div className="max-w-4xl">
              <h2 className="text-3xl font-black tracking-tight sm:text-4xl text-white">
                Fresh Campus Dining. <br />
                <span className="text-amber-200">Zero Wait, Zero Queue.</span>
              </h2>
              <p className="mt-3 text-sm text-orange-100 leading-relaxed font-medium">
                Browse our daily dishes, order between classes, and collect your food without waiting in queues.
              </p>

              <div className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="relative flex flex-1 max-w-xl items-center shadow-lg shadow-black/10 rounded-2xl">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setDropdownOpen((prev) => !prev)}
                      className="flex h-11 items-center gap-1.5 rounded-l-2xl bg-white dark:bg-[#161822] px-4 text-xs font-bold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-white/5 transition border-r border-stone-200 dark:border-white/10 whitespace-nowrap shadow-xs"
                    >
                      <span>{currentCategoryLabel}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-stone-500 dark:text-stone-400" />
                    </button>

                    {dropdownOpen && (
                      <div className="absolute left-0 top-full z-50 mt-1.5 w-52 max-h-60 overflow-y-auto rounded-2xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822] py-1.5 shadow-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategory('all');
                            setDropdownOpen(false);
                          }}
                          className="block w-full px-4 py-2 text-left text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-orange-50 dark:hover:bg-white/5 hover:text-[#ff5e3a]"
                        >
                          All Categories
                        </button>
                        {categories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setSelectedCategory(cat.id);
                              setDropdownOpen(false);
                            }}
                            className="block w-full px-4 py-2 text-left text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-orange-50 dark:hover:bg-white/5 hover:text-[#ff5e3a]"
                          >
                            {cat.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search meals, snacks, canteen specials, drinks..."
                    className="h-11 w-full bg-white dark:bg-[#161822] px-4 text-xs font-medium text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none"
                  />

                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="flex h-11 items-center px-2 bg-white dark:bg-[#161822] text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 transition"
                      title="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    className="flex h-11 w-12 items-center justify-center rounded-r-2xl bg-white dark:bg-[#161822] text-[#ff5e3a] hover:bg-orange-50 dark:hover:bg-white/5 transition border-l border-stone-200 dark:border-white/10 shadow-xs"
                    title="Search"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <Link
                    href="/menu"
                    className="rounded-2xl bg-white dark:bg-[#161822] border border-transparent dark:border-white/10 px-5 py-3 text-xs font-black text-[#ff5e3a] hover:bg-orange-50 dark:hover:bg-white/5 transition shadow-lg shadow-black/5 active:scale-95 whitespace-nowrap"
                  >
                    Explore Today&apos;s Menu
                  </Link>
                  <Link
                    href="/menu"
                    className="rounded-2xl border border-white/40 bg-white/10 backdrop-blur-xs px-5 py-3 text-xs font-bold text-white hover:bg-white/20 transition active:scale-95 whitespace-nowrap"
                  >
                    View Menu
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 flex-1 w-full">
        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 flex-shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {isSearching ? (
          <section className="mt-6 mb-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Search className="h-5 w-5 text-[#ff5e3a]" />
                  <h2 className="text-lg sm:text-xl font-black tracking-tight text-stone-900 dark:text-white">
                    Search Results
                  </h2>
                </div>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Found {searchResults.length} {searchResults.length === 1 ? 'item' : 'items'} for &ldquo;<span className="font-semibold text-stone-800 dark:text-stone-200">{searchQuery.trim()}</span>&rdquo;
                  {selectedCategory !== 'all' && (
                    <span className="ml-1 text-stone-400">
                      in <span className="font-bold text-[#ff5e3a]">{currentCategoryLabel}</span>
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {selectedCategory !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822] px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-white/5 transition"
                  >
                    Clear Category Filter
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 rounded-xl bg-stone-100 dark:bg-white/10 px-3 py-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-white/15 transition"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Clear Search</span>
                </button>
              </div>
            </div>

            {searchResults.length === 0 ? (
              <div className="mt-8 rounded-3xl border border-dashed border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center">
                <UtensilsCrossed className="mx-auto h-12 w-12 text-stone-300 dark:text-stone-600" />
                <h3 className="mt-4 text-base font-bold text-stone-800 dark:text-stone-200">
                  No dishes found
                </h3>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                  We couldn&apos;t find any items matching &ldquo;{searchQuery.trim()}&rdquo;. Try another dish, snack, or beverage.
                </p>
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="rounded-xl bg-[#FF5200] hover:bg-[#E04800] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-[#FF5200]/20"
                  >
                    Browse All Dishes
                  </button>
                  {selectedCategory !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className="rounded-xl border border-stone-300 dark:border-white/10 px-5 py-2.5 text-xs font-bold text-stone-700 dark:text-stone-300"
                    >
                      Search All Categories
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-stone-100 dark:divide-white/10 rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] shadow-sm overflow-hidden">
                {searchResults.map((product) => {
                  const inCartQty = cartQuantityMap.get(product.id) || 0;
                  const isTracked = product.track_inventory !== false && Boolean(product.track_inventory);
                  const maxStock = isTracked ? Math.max(0, (product.stock_quantity ?? 0) - (product.other_locked_quantity ?? 0)) : 999;
                  const isOutOfStock = !product.is_available || (isTracked && maxStock <= 0);
                  const cannotIncrement = !product.is_available || isOutOfStock || (isTracked && inCartQty >= maxStock);

                  return (
                    <div
                      key={product.id}
                      onClick={() => {
                        recordItemClick(product.id);
                        setSelectedDish(product);
                      }}
                      className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-stone-50/70 dark:hover:bg-white/[0.02] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                        <div className="relative h-20 w-20 sm:h-24 sm:w-24 flex-shrink-0 overflow-hidden rounded-2xl bg-stone-100 dark:bg-white/5 flex items-center justify-center border border-stone-100 dark:border-white/5">
                          {product.image_url ? (
                            <img
                              src={product.image_url}
                              alt={product.name}
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <UtensilsCrossed className="h-7 w-7 text-stone-300 dark:text-stone-600" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          {product.category_name && (
                            <span className="text-[10px] font-bold text-[#ff5e3a] uppercase tracking-wider">
                              {product.category_name}
                            </span>
                          )}
                          <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                            {product.name}
                          </h3>
                          {product.description && (
                            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 line-clamp-1 sm:line-clamp-2">
                              {product.description}
                            </p>
                          )}
                          <div className="mt-2 flex items-center gap-2 flex-wrap">
                            <span className="text-sm sm:text-base font-extrabold text-stone-900 dark:text-white tabular-nums">
                              ₹{(product.price / 100).toFixed(0)}
                            </span>
                            {isTracked && (!isOutOfStock || inCartQty > 0) &&
                              renderStockBalancePill(product.stock_quantity, inCartQty, false, product.other_locked_quantity ?? 0)}
                          </div>
                        </div>
                      </div>

                      <div className="flex-shrink-0">
                        <DishCartControl
                          quantity={inCartQty}
                          isAvailable={product.is_available}
                          isOutOfStock={isOutOfStock}
                          cannotIncrement={cannotIncrement}
                          onAdd={() => handleAddToCart(product)}
                          onDecrement={() => handleUpdateQty(product.id, inCartQty - 1)}
                          onIncrement={() => handleUpdateQty(product.id, inCartQty + 1)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <>
            <section className="hidden md:block md:sticky md:top-[64px] md:z-20 bg-[#fafaf9]/95 dark:bg-[#0d0e12]/95 backdrop-blur-md py-3 -mx-4 px-4 sm:-mx-6 sm:px-6 border-b border-stone-200/60 dark:border-white/[0.06]">
              <div className="flex items-center gap-4 overflow-x-auto py-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="flex flex-col items-center gap-2 flex-shrink-0 group focus:outline-none"
                >
                  <div className={`flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full shadow-xs transition-all duration-200 active:scale-95 ${selectedCategory === 'all'
                    ? 'bg-[#FF5200] text-white shadow-md shadow-[#FF5200]/25'
                    : 'bg-white dark:bg-[#161822] text-stone-700 dark:text-stone-200 border border-stone-200/80 dark:border-white/10 hover:border-[#FF5200]/60 dark:hover:border-[#FF5200]/50 hover:bg-[#fff1ea] dark:hover:bg-orange-950/20 hover:text-[#FF5200]'
                    }`}>
                    <Grid className="h-6 w-6 sm:h-7 sm:w-7" />
                  </div>
                  <span className={`text-xs font-semibold transition-colors ${selectedCategory === 'all' ? 'text-[#FF5200] font-bold' : 'text-stone-600 dark:text-stone-400 group-hover:text-[#FF5200]'
                    }`}>
                    All
                  </span>
                </button>

                {categories.map((cat) => {
                  const IconComp = getCategoryIcon(cat.name);
                  const isSelected = selectedCategory === cat.id;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(isSelected ? 'all' : cat.id)}
                      className="flex flex-col items-center gap-2 flex-shrink-0 group focus:outline-none"
                    >
                      <div className={`flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full shadow-xs transition-all duration-200 active:scale-95 ${isSelected
                        ? 'bg-[#FF5200] text-white shadow-md shadow-[#FF5200]/25'
                        : 'bg-white dark:bg-[#161822] text-stone-700 dark:text-stone-200 border border-stone-200/80 dark:border-white/10 hover:border-[#FF5200]/60 dark:hover:border-[#FF5200]/50 hover:bg-[#fff1ea] dark:hover:bg-orange-950/20 hover:text-[#FF5200]'
                        }`}>
                        <IconComp className="h-6 w-6 sm:h-7 sm:w-7" />
                      </div>
                      <span className={`text-xs font-semibold transition-colors ${isSelected ? 'text-[#FF5200] font-bold' : 'text-stone-600 dark:text-stone-400 group-hover:text-[#FF5200]'
                        }`}>
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {loading ? (
              <div className="mt-6 space-y-6">
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-48 sm:h-56 rounded-3xl bg-stone-200/70 dark:bg-white/[0.06] animate-pulse" />
                  ))}
                </div>
                <div className="rounded-[24px] border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] divide-y divide-stone-100 dark:divide-white/[0.06] overflow-hidden">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="p-4 flex items-center gap-3.5 animate-pulse">
                      <div className="h-14 w-14 rounded-2xl bg-stone-200 dark:bg-white/10 flex-shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-2/3 rounded bg-stone-200 dark:bg-white/10" />
                        <div className="h-3 w-1/3 rounded bg-stone-100 dark:bg-white/5" />
                      </div>
                      <div className="h-10 w-10 rounded-full bg-stone-200 dark:bg-white/10 flex-shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            ) : menuItems.length === 0 ? (
              <section className="mt-12 rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center">
                <UtensilsCrossed className="mx-auto h-12 w-12 text-stone-300 dark:text-stone-600" />
                <h3 className="mt-4 text-base font-bold text-stone-800 dark:text-stone-200">Updating</h3>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                  Currently refreshing today&apos;s menu. Check back shortly!
                </p>
                <Link
                  href="/menu"
                  className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-[#FF5200] hover:bg-[#E04800] px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-[#FF5200]/20"
                >
                  <UtensilsCrossed className="h-4 w-4" />
                  <span>Browse Menu</span>
                </Link>
              </section>
            ) : (
              <>
                {hotProducts.length > 0 && selectedCategory === 'all' && (
                  <section className="mt-7">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-stone-900 dark:text-white">
                        Popular
                      </h2>
                      <Link
                        href="/menu"
                        className="text-xs font-bold text-[#FF5200] hover:text-[#E04800] flex items-center gap-0.5"
                      >
                        <span>View All</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                      {hotProducts.map((product) => {
                        const inCartQty = cartQuantityMap.get(product.id) || 0;
                        const isTracked = product.track_inventory !== false && Boolean(product.track_inventory);
                        const maxStock = isTracked ? Math.max(0, (product.stock_quantity ?? 0) - (product.other_locked_quantity ?? 0)) : 999;
                        const isOutOfStock = isTracked && maxStock <= 0;
                        const cannotIncrement = !product.is_available || isOutOfStock || (isTracked && inCartQty >= maxStock);
                        const balanceStock = Math.max(0, maxStock - inCartQty);

                        return (
                          <div
                            key={product.id}
                            onClick={() => {
                              recordItemClick(product.id);
                              setSelectedDish(product);
                            }}
                            className="group relative h-48 sm:h-56 overflow-hidden rounded-[22px] sm:rounded-3xl border border-stone-200/80 dark:border-white/10 bg-[#1a1817] shadow-sm hover:shadow-lg hover:border-[#FF5200] transition-all flex flex-col justify-between p-3 sm:p-4 cursor-pointer"
                          >
                            {product.image_url ? (
                              <img
                                src={product.image_url}
                                alt={product.name}
                                className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                loading="lazy"
                              />
                            ) : (
                              <div className="absolute inset-0 bg-[#241d1a] flex items-center justify-center">
                                <UtensilsCrossed className="h-9 w-9 text-white/15" />
                              </div>
                            )}

                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/25 pointer-events-none" />

                            <div className="relative z-10 flex items-start justify-between gap-1.5">
                              {product.category_name ? (
                                <span className="rounded-full bg-black/50 backdrop-blur-md border border-white/15 px-2 py-0.5 text-[10px] font-bold text-white/95 truncate max-w-[96px] sm:max-w-[130px]">
                                  {product.category_name}
                                </span>
                              ) : (
                                <span />
                              )}

                              {Boolean(product.track_inventory) && product.stock_quantity !== undefined && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-bold tabular-nums border backdrop-blur-md transition-colors duration-200 flex-shrink-0 ${balanceStock <= 5
                                    ? 'bg-amber-500/90 text-white border-amber-300/50'
                                    : 'bg-white/20 text-white border-white/25'
                                    }`}
                                >
                                  {balanceStock} left
                                </span>
                              )}
                            </div>

                            <div className="relative z-10 space-y-2">
                              <div>
                                <h3 className="text-sm sm:text-base font-bold text-white line-clamp-1 leading-snug drop-shadow-xs">
                                  {product.name}
                                </h3>
                                {product.description && (
                                  <p className="hidden sm:block mt-0.5 text-[11px] text-white/80 line-clamp-1 leading-relaxed">
                                    {product.description}
                                  </p>
                                )}
                              </div>

                              <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-1.5">
                                <span className="text-sm sm:text-base font-extrabold text-white tabular-nums drop-shadow-xs">
                                  ₹{(product.price / 100).toFixed(0)}
                                </span>

                                <DishCartControl
                                  variant="overlay"
                                  soldOutLabel="Sold Out"
                                  quantity={inCartQty}
                                  isAvailable={product.is_available}
                                  isOutOfStock={isOutOfStock}
                                  cannotIncrement={cannotIncrement}
                                  onAdd={() => handleAddToCart(product)}
                                  onDecrement={() => handleUpdateQty(product.id, inCartQty - 1)}
                                  onIncrement={() => handleUpdateQty(product.id, inCartQty + 1)}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {categorizedSections.length === 0 ? (
                  <section className="mt-8 mb-8">
                    <div className="rounded-3xl border border-dashed border-stone-200 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-8 text-center text-xs text-stone-500 dark:text-stone-400">
                      No dishes available in this category.
                    </div>
                  </section>
                ) : (
                  <div className="mt-8 mb-8 space-y-7">
                    {categorizedSections.map((section) => (
                      <section key={section.category.id}>
                        <div className="flex items-center justify-between mb-3">
                          <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-stone-900 dark:text-white">
                            {section.category.name}
                          </h2>
                          {selectedCategory === 'all' && section.category.id !== 'other' && section.totalCount > section.items.length && (
                            <Link
                              href={`/menu/?category=${encodeURIComponent(section.category.id)}`}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#FF5200] hover:text-[#E04800]"
                            >
                              <span>See all</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          )}
                        </div>

                        <div className="rounded-[24px] border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] shadow-xs divide-y divide-stone-100 dark:divide-white/[0.06] overflow-hidden">
                          {section.items.map((product) => {
                            const inCartQty = cartQuantityMap.get(product.id) || 0;
                            const isTracked = product.track_inventory !== false && Boolean(product.track_inventory);
                            const maxStock = isTracked ? Math.max(0, (product.stock_quantity ?? 0) - (product.other_locked_quantity ?? 0)) : 999;
                            const isOutOfStock = !product.is_available || (isTracked && maxStock <= 0);
                            const cannotIncrement = !product.is_available || isOutOfStock || (isTracked && inCartQty >= maxStock);
                            const balanceStock = Math.max(0, maxStock - inCartQty);

                            return (
                              <div
                                key={product.id}
                                onClick={() => {
                                  recordItemClick(product.id);
                                  setSelectedDish(product);
                                }}
                                className="flex items-center justify-between gap-3.5 px-4 py-3.5 hover:bg-stone-50/70 dark:hover:bg-white/[0.02] transition-colors cursor-pointer active:bg-stone-100/70 dark:active:bg-white/[0.04]"
                              >
                                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                  <div className={`relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-2xl border border-stone-100 dark:border-white/5 flex items-center justify-center ${
                                    product.image_url ? 'bg-stone-100 dark:bg-white/5' : 'bg-[#f4ece6] dark:bg-[#231d19]'
                                  }`}>
                                    {product.image_url ? (
                                      <img
                                        src={product.image_url}
                                        alt={product.name}
                                        className="h-full w-full object-cover"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <img
                                        src="/logo/logo_clr.svg"
                                        alt=""
                                        className="h-8 w-8 object-contain opacity-90"
                                      />
                                    )}
                                  </div>

                                  <div className="min-w-0 flex-1">
                                    <h3 className="text-sm sm:text-[15px] font-bold text-stone-900 dark:text-stone-100 truncate">
                                      {product.name}
                                    </h3>
                                    <p className="mt-0.5 text-xs font-semibold tabular-nums text-stone-600 dark:text-stone-300">
                                      ₹{(product.price / 100).toFixed(0)}
                                      {isTracked && product.stock_quantity !== undefined && (
                                        <span className={balanceStock <= 5 ? 'text-[#C2410C] dark:text-orange-400' : 'text-stone-400 dark:text-stone-500'}>
                                          {' · '}{balanceStock} left
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex-shrink-0">
                                  <DishCartControl
                                    quantity={inCartQty}
                                    isAvailable={product.is_available}
                                    isOutOfStock={isOutOfStock}
                                    cannotIncrement={cannotIncrement}
                                    onAdd={() => handleAddToCart(product)}
                                    onDecrement={() => handleUpdateQty(product.id, inCartQty - 1)}
                                    onIncrement={() => handleUpdateQty(product.id, inCartQty + 1)}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>

      {showFilterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#161822] p-6 shadow-2xl border border-stone-200 dark:border-white/10 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#ff5e3a]" />
                <h3 className="text-base font-black text-stone-900 dark:text-white">Filter Categories</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFilterModal(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 hover:text-stone-700 dark:text-stone-200 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2 max-h-80 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setShowFilterModal(false);
                }}
                className={`w-full text-left px-4 py-2.5 rounded-full text-xs font-bold transition-all duration-200 flex items-center justify-between active:scale-[0.98] ${selectedCategory === 'all'
                  ? 'bg-[#FF5200] text-white shadow-sm'
                  : 'bg-stone-50 dark:bg-white/5 hover:bg-stone-100 dark:hover:bg-white/10 text-stone-800 dark:text-stone-200'
                  }`}
              >
                <div className="flex items-center gap-2.5">
                  <Grid className="h-4 w-4" />
                  <span>Dishes</span>
                </div>
                <span className="text-[11px] opacity-80">{menuItems.filter((m) => isItemInStock(m)).length}</span>
              </button>

              {categories.map((cat) => {
                const count = menuItems.filter((i) => i.category_id === cat.id && isItemInStock(i)).length;
                const isSelected = selectedCategory === cat.id;
                const IconComp = getCategoryIcon(cat.name);

                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setShowFilterModal(false);
                    }}
                    className={`w-full text-left px-4 py-2.5 rounded-full text-xs font-bold transition-all duration-200 flex items-center justify-between active:scale-[0.98] ${isSelected
                      ? 'bg-[#FF5200] text-white shadow-sm'
                      : 'bg-stone-50 dark:bg-white/5 hover:bg-stone-100 dark:hover:bg-white/10 text-stone-800 dark:text-stone-200'
                      }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <IconComp className="h-4 w-4" />
                      <span>{cat.name}</span>
                    </div>
                    <span className="text-[11px] opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <FloatingCartBar
        itemCount={itemCount}
        subtotal={subtotal}
        remainingSeconds={remainingSeconds}
        isTimerPaused={isTimerPaused}
      />

      <DishDetailSheet
        item={selectedDish}
        inCartQty={selectedDish ? (cartQuantityMap.get(selectedDish.id) || 0) : 0}
        onClose={() => setSelectedDish(null)}
        onAdd={(item) => handleAddToCart(item)}
        onUpdateQty={(id, qty) => handleUpdateQty(id, qty)}
      />

      <Footer />
    </div>
  );
}
