'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { DishCartControl } from '../../components/DishCartControl';
import { DishDetailSheet, type DishSheetItem } from '../../components/DishDetailSheet';
import {
  Utensils,
  AlertCircle,
  Filter,
  CheckCircle2,
  XCircle,
  ShoppingBag,
  ArrowRight,
  X,
  Clock,
  Search,
  SlidersHorizontal,
} from 'lucide-react';

interface Category {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

interface MenuItem {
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

export default function MenuPage() {
  const router = useRouter();
  const { user, session, loading: authLoading } = useAuth();
  const { items: cartItems, addItem, updateQuantity, itemCount, subtotal, remainingSeconds, sessionId } = useCart();

  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [selectedDish, setSelectedDish] = useState<DishSheetItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const catParam = params.get('category');
      if (catParam) {
        setSelectedCategory(catParam);
      }
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login?redirect=/menu');
    }
  }, [user, authLoading, router]);

  const loadMenuData = useCallback(async (silent = false) => {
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

      if (!catRes.ok || !menuRes.ok) {
        throw new Error('Unable to connect to canteen catalog service');
      }

      const catData = await catRes.json();
      const menuData = await menuRes.json();

      if (catData.success) {
        setCategories(catData.data || []);
      }
      if (menuData.success) {
        setMenuItems(menuData.data || []);
      }
    } catch (err: unknown) {
      if (!silent) {
        const msg = err instanceof Error ? err.message : 'Failed to load canteen menu';
        setError(msg);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [session?.access_token, sessionId]);

  useEffect(() => {
    loadMenuData(false);
    const intervalId = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadMenuData(true);
      }
    }, 5000);
    const handleFocus = () => loadMenuData(true);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        loadMenuData(true);
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadMenuData]);

  const cartQuantityMap = new Map(cartItems.map((i) => [i.id, i.quantity]));

  const isItemInStock = (item: MenuItem) => {
    if (!item.is_available) return false;
    const isTracked = item.track_inventory !== false && Boolean(item.track_inventory);
    const maxStock = Math.max(0, (item.stock_quantity ?? 0) - (item.other_locked_quantity ?? 0));
    if (isTracked && maxStock <= 0) return false;
    return true;
  };

  const isSearching = searchQuery.trim().length > 0;

  const filteredItems = menuItems.filter((item) => {
    const matchesCategory = selectedCategory === 'all' || item.category_id === selectedCategory;
    if (!matchesCategory) return false;
    if (!isSearching) return isItemInStock(item);
    const q = searchQuery.toLowerCase().trim();
    return (
      item.name.toLowerCase().includes(q) ||
      (item.description && item.description.toLowerCase().includes(q)) ||
      (item.category_name && item.category_name.toLowerCase().includes(q))
    );
  });

  const handleAddToCart = async (item: MenuItem) => {
    if (!user) {
      router.push('/login?redirect=/menu');
      return;
    }

    setActionError(null);
    const otherLocked = item.other_locked_quantity ?? 0;
    const res = await addItem({
      id: item.id,
      name: item.name,
      price: item.price,
      image_url: item.image_url,
      category_name: item.category_name,
      track_inventory: item.track_inventory,
      stock_quantity: item.stock_quantity !== undefined ? Math.max(0, item.stock_quantity - otherLocked) : undefined,
    });

    await loadMenuData(true);

    if (!res.success) {
      setActionError(res.error || 'Unable to reserve item. It may be out of stock.');
      setTimeout(() => setActionError(null), 4000);
    }
  };

  const handleUpdateQty = async (itemId: string, qty: number) => {
    setActionError(null);
    const res = await updateQuantity(itemId, qty);
    await loadMenuData(true);
    if (!res.success) {
      setActionError(res.error || 'Failed to update item reservation quantity.');
      setTimeout(() => setActionError(null), 4000);
    }
  };

  const activeCategoryName =
    selectedCategory === 'all'
      ? 'All Dishes'
      : categories.find((c) => c.id === selectedCategory)?.name || 'Filtered';

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <>
      <Header />

      <div className="md:hidden sticky top-0 z-30 bg-[#fafaf9]/95 dark:bg-[#0d0e12]/95 backdrop-blur-md border-b border-stone-200/70 dark:border-white/[0.06] shadow-[0_6px_20px_-10px_rgba(0,0,0,0.08)]">
        <header className="rounded-b-[2rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] px-4 pb-5 pt-tauri-compact text-white shadow-lg shadow-orange-500/15">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-orange-100">
                Cafeteria CEV
              </span>
              <h1 className="text-xl font-black tracking-tight text-white">
                Today&apos;s Menu
              </h1>
            </div>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-bold text-white backdrop-blur-md"
              >
                <span>{activeCategoryName}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-3 rounded-full bg-white dark:bg-[#161822]/95 dark:border dark:border-white/10 px-4 py-2.5 text-stone-800 dark:text-white shadow-xl shadow-black/5 dark:shadow-black/40">
            <div className="flex flex-1 items-center gap-2.5">
              <Search className="h-4 w-4 text-[#ff5e3a] flex-shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, snacks, drinks..."
                className="w-full bg-transparent text-xs font-medium text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowFilterModal(true)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 transition flex-shrink-0"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </header>

        {categories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto px-4 py-2.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition active:scale-95 ${
                selectedCategory === 'all'
                  ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-sm shadow-orange-500/20'
                  : 'bg-white dark:bg-[#161822] text-stone-600 dark:text-stone-300 border border-stone-200/80 dark:border-white/10'
              }`}
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(selectedCategory === cat.id ? 'all' : cat.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition active:scale-95 ${
                  selectedCategory === cat.id
                    ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-sm shadow-orange-500/20'
                    : 'bg-white dark:bg-[#161822] text-stone-600 dark:text-stone-300 border border-stone-200/80 dark:border-white/10'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <main className="flex-1 py-6 px-4 sm:px-6 lg:px-8 pb-44 md:pb-16">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="hidden md:block">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040] p-7 text-white shadow-xl shadow-orange-500/15">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-orange-100">
                    Cafteria CEV
                  </span>
                  <h1 className="text-3xl font-black tracking-tight text-white mt-0.5">
                    Today's Menu
                  </h1>
                  <p className="mt-1 text-xs text-orange-100">
                    Freshly prepared meals, snacks, and refreshments
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative flex items-center w-72 rounded-full bg-white dark:bg-[#161822] dark:border dark:border-white/10 px-3.5 py-2 text-stone-800 dark:text-white shadow-md">
                    <Search className="h-4 w-4 text-[#ff5e3a] mr-2 flex-shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search dishes..."
                      className="w-full bg-transparent text-xs font-medium text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 ml-1"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFilterModal(true)}
                    className="inline-flex items-center gap-2 rounded-full bg-white/20 backdrop-blur-md px-4 py-2 text-xs font-bold text-white hover:bg-white/30 transition shadow-sm"
                  >
                    <Filter className="h-3.5 w-3.5" />
                    <span>Filter</span>
                    {selectedCategory !== 'all' && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#ff5e3a]">
                        1
                      </span>
                    )}
                  </button>

                  {selectedCategory !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('all')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition backdrop-blur-md"
                    >
                      <span>{activeCategoryName}</span>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {remainingSeconds > 0 && itemCount > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-300/60 dark:border-amber-500/30 p-3.5 text-amber-950 dark:text-amber-200 text-xs font-medium">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0 animate-pulse" />
                <span>Items in your cart are locked for you. Stock will release in</span>
              </div>
              <span className="font-mono font-black text-amber-700 dark:text-amber-300 bg-white dark:bg-[#202230] px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-500/40">
                {formatTimer(remainingSeconds)}
              </span>
            </div>
          )}

          {actionError && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{actionError}</span>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col gap-3.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="flex items-center justify-between gap-4 rounded-3xl border border-stone-200/70 dark:border-white/10 bg-white dark:bg-[#161822] p-3.5 animate-pulse"
                >
                  <div className="flex items-center gap-3.5 flex-1">
                    <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-stone-200 dark:bg-white/10 flex-shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 rounded bg-stone-200 dark:bg-white/10" />
                      <div className="h-3 w-1/3 rounded bg-stone-100 dark:bg-white/5" />
                    </div>
                  </div>
                  <div className="h-11 w-11 rounded-full bg-stone-200 dark:bg-white/10 flex-shrink-0" />
                </div>
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 dark:border-white/10 bg-white dark:bg-[#161822]/60 p-12 text-center">
              <Utensils className="mx-auto h-8 w-8 text-stone-300 dark:text-stone-600" />
              <h3 className="mt-3 text-sm font-bold text-stone-800 dark:text-stone-200">No dishes in this category</h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Try selecting "All Dishes" or choose another category from the filter.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-stone-100 dark:bg-white/10 px-4 py-2 text-xs font-bold text-stone-800 dark:text-white hover:bg-stone-200 dark:hover:bg-white/15 transition"
              >
                Show All Dishes
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {filteredItems.map((item) => {
                const inCartQuantity = cartQuantityMap.get(item.id) || 0;
                const isTracked = item.track_inventory !== false && Boolean(item.track_inventory);
                const maxStock = isTracked ? Math.max(0, (item.stock_quantity ?? 0) - (item.other_locked_quantity ?? 0)) : 999;
                const isOutOfStock = !item.is_available || (isTracked && maxStock <= 0);
                const isAvailable = !isOutOfStock || inCartQuantity > 0;
                const cannotIncrement = !item.is_available || isOutOfStock || (isTracked && inCartQuantity >= maxStock);

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedDish(item)}
                    className="flex items-center justify-between gap-3.5 rounded-3xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-[#161822] p-3.5 sm:p-4 shadow-xs hover:border-orange-200 dark:hover:border-orange-500/40 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                      <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-stone-100 dark:bg-white/5 overflow-hidden flex-shrink-0 flex items-center justify-center border border-stone-100 dark:border-white/5">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <Utensils className="h-6 w-6 text-stone-300 dark:text-stone-600" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                            {item.name}
                          </h3>
                          {item.category_name && (
                            <span className="rounded-full bg-stone-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-stone-600 dark:text-stone-300">
                              {item.category_name}
                            </span>
                          )}
                        </div>

                        {item.description && (
                          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 line-clamp-1 leading-snug">
                            {item.description}
                          </p>
                        )}

                        <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm sm:text-base font-extrabold text-stone-900 dark:text-white tabular-nums">
                            ₹{(item.price / 100).toFixed(0)}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${isAvailable ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                              }`}
                          >
                            {isAvailable ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Available</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="h-3 w-3" />
                                <span>Stock Out</span>
                              </>
                            )}
                          </span>

                          {Boolean(item.track_inventory) && isAvailable && item.stock_quantity !== undefined && (() => {
                            const availableToCaller = Math.max(0, item.stock_quantity - (item.other_locked_quantity ?? 0));
                            const balanceStock = Math.max(0, availableToCaller - inCartQuantity);
                            return (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  balanceStock <= 5
                                    ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                    : 'border-stone-200/80 dark:border-white/15 bg-stone-100 dark:bg-white/10 text-stone-700 dark:text-stone-200'
                                }`}
                              >
                                {balanceStock} left
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    <div className="flex-shrink-0">
                      <DishCartControl
                        quantity={inCartQuantity}
                        isAvailable={item.is_available}
                        isOutOfStock={isOutOfStock}
                        cannotIncrement={cannotIncrement}
                        soldOutLabel={item.is_available ? 'Stock Out' : 'Unavailable'}
                        onAdd={() => handleAddToCart(item)}
                        onDecrement={() => handleUpdateQty(item.id, inCartQuantity - 1)}
                        onIncrement={() => handleUpdateQty(item.id, inCartQuantity + 1)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {showFilterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#161822] p-6 shadow-2xl border border-stone-200 dark:border-white/10">
            <div className="flex items-center justify-between border-b border-stone-100 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-[#ff5e3a]" />
                <h3 className="text-base font-black text-stone-900 dark:text-white">Select Category</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFilterModal(false)}
                className="rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-white/10 hover:text-stone-700 dark:hover:text-stone-200 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2 max-h-80 overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setShowFilterModal(false);
                }}
                className={`w-full text-left px-4 py-2.5 rounded-2xl text-xs font-bold transition flex items-center justify-between ${selectedCategory === 'all'
                  ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-sm'
                  : 'bg-stone-50 dark:bg-white/5 hover:bg-stone-100 dark:hover:bg-white/10 text-stone-800 dark:text-stone-200'
                  }`}
              >
                <span>All Dishes</span>
                <span className="text-[11px] opacity-80">{menuItems.length}</span>
              </button>

              {categories.map((cat) => {
                const count = menuItems.filter((i) => i.category_id === cat.id).length;
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setShowFilterModal(false);
                    }}
                    className={`w-full text-left px-4 py-2.5 rounded-2xl text-xs font-bold transition flex items-center justify-between ${isSelected
                      ? 'bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-sm'
                      : 'bg-stone-50 dark:bg-white/5 hover:bg-stone-100 dark:hover:bg-white/10 text-stone-800 dark:text-stone-200'
                      }`}
                  >
                    <span>{cat.name}</span>
                    <span className="text-[11px] opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {itemCount > 0 && (
        <div className="fixed floating-cart-bottom left-3 right-3 z-40 max-w-md mx-auto rounded-2xl border border-orange-200 dark:border-orange-500/30 bg-white/95 dark:bg-[#161822]/95 p-3.5 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] text-white shadow-sm flex-shrink-0">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  {itemCount} {itemCount === 1 ? 'item' : 'items'} &bull; Lock: {formatTimer(remainingSeconds)}
                </p>
                <p className="font-mono text-base font-extrabold text-stone-900 dark:text-white tabular-nums">
                  ₹{(subtotal / 100).toFixed(2)}
                </p>
              </div>
            </div>

            <Link
              href="/cart"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#ff4b4b] to-[#ff7844] px-4 py-2 text-xs font-bold text-white shadow-md shadow-orange-500/25 hover:opacity-95 transition active:scale-95"
            >
              <span>View Cart</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      <DishDetailSheet
        item={selectedDish}
        inCartQty={selectedDish ? (cartQuantityMap.get(selectedDish.id) || 0) : 0}
        onClose={() => setSelectedDish(null)}
        onAdd={(item) => handleAddToCart(item as MenuItem)}
        onUpdateQty={(id, qty) => handleUpdateQty(id, qty)}
      />

      <Footer />
    </>
  );
}
