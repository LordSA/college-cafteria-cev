'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import {
  Search,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  Plus,
  Minus,
} from 'lucide-react';

interface InventoryItem {
  id: string;
  name: string;
  price: number;
  category_id: string;
  category_name?: string;
  image_key?: string | null;
  image_url?: string | null;
  is_available: boolean;
  track_inventory: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  is_low_stock: boolean;
  updated_at: string;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function AdminInventoryPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, canManageInventory, role } = useAdminAuth();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editStock, setEditStock] = useState<number>(0);
  const [editAvailable, setEditAvailable] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canManageInventory) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canManageInventory, role, authLoading, router]);

  const loadInventory = useCallback(async () => {
    if (!session?.access_token) return;

    setLoading(true);
    setError(null);

    try {
      const url = new URL(`${API_BASE_URL}/api/v1/admin/inventory`);
      if (lowStockFilter) {
        url.searchParams.set('low_stock_only', 'true');
      }
      if (searchQuery.trim()) {
        url.searchParams.set('search', searchQuery.trim());
      }

      const res = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: 'no-store',
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to load inventory data');
      }

      setItems(data.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error fetching inventory';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, lowStockFilter, searchQuery]);

  useEffect(() => {
    if (adminUser && !isUnauthorized) {
      loadInventory();
    }
  }, [adminUser, isUnauthorized, loadInventory]);

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setEditStock(item.stock_quantity);
    setEditAvailable(item.is_available);
  };

  const updateEditStockValue = (nextVal: number) => {
    const clamped = Math.max(0, nextVal);
    setEditStock((prev) => {
      if (editingItem?.track_inventory) {
        if (clamped === 0) {
          setEditAvailable(false);
        } else if (prev === 0 || editingItem.stock_quantity === 0) {
          setEditAvailable(true);
        }
      }
      return clamped;
    });
  };

  const handleSaveInventory = async () => {
    if (!editingItem || !session?.access_token) return;

    const effectiveTrack = Boolean(editingItem.track_inventory);
    const effectiveStock = effectiveTrack ? editStock : editingItem.stock_quantity;

    const resolvedAvailable =
      effectiveTrack && effectiveStock === 0
        ? false
        : effectiveTrack && editingItem.stock_quantity === 0 && effectiveStock > 0
          ? true
          : editAvailable;

    const bodyPayload: Record<string, unknown> = {
      is_available: resolvedAvailable,
    };
    if (effectiveTrack) {
      bodyPayload.stock_quantity = editStock;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/inventory/${editingItem.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(bodyPayload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to update inventory');
      }

      const finalAvailable = data.data?.is_available !== undefined ? Boolean(data.data.is_available) : resolvedAvailable;
      const finalTrack = data.data?.track_inventory !== undefined ? Boolean(data.data.track_inventory) : effectiveTrack;
      const finalStock = data.data?.stock_quantity !== undefined ? Number(data.data.stock_quantity) : effectiveStock;

      setItems((prev) =>
        prev.map((i) =>
          i.id === editingItem.id
            ? {
              ...i,
              stock_quantity: finalStock,
              low_stock_threshold: i.low_stock_threshold,
              track_inventory: finalTrack,
              is_available: finalAvailable,
              is_low_stock: finalTrack && finalStock <= i.low_stock_threshold,
            }
            : i
        )
      );

      setEditingItem(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error saving inventory adjustments';
      alert(msg);
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !adminUser || isUnauthorized || !canManageInventory) {
    return <AdminPageSkeleton variant="cards" />;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#1c1917] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#e7e5e4] pb-6">
              <div>
                <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1c1917] sm:text-3xl">
                  Inventory Management
                </h1>
                <p className="mt-1 text-xs text-[#57534e]">
                  Tap any item card to update tracked stock count or availability
                </p>
              </div>

              <button
                onClick={loadInventory}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] transition active:scale-95 shadow-xs self-start sm:self-auto"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#FF5200] ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {error && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-[#D94A43] flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43]" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setLowStockFilter(false)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${!lowStockFilter
                    ? 'bg-[#FF5200] text-white shadow-md shadow-[#FF5200]/20'
                    : 'bg-white text-[#57534e] border border-[#e7e5e4] hover:bg-gray-50 hover:text-[#1c1917]'
                    }`}
                >
                  All Menu
                </button>
                <button
                  onClick={() => setLowStockFilter(true)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition active:scale-95 flex items-center gap-1.5 ${lowStockFilter
                    ? 'bg-amber-600 text-white shadow-md shadow-amber-600/20'
                    : 'bg-white text-[#57534e] border border-[#e7e5e4] hover:bg-gray-50 hover:text-[#1c1917]'
                    }`}
                >
                  <AlertTriangle className={`h-3.5 w-3.5 ${lowStockFilter ? 'text-white' : 'text-amber-500'}`} />
                  <span>Low Stock</span>
                </button>
              </div>

              <div className="w-full sm:w-64">
                <div className="relative">
                  <Search className="absolute left-3.5 top-2.5 h-3.5 w-3.5 text-[#78716c]" />
                  <input
                    type="text"
                    placeholder="Search item name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-full border border-[#e7e5e4] hover:border-gray-300 bg-white pl-9 pr-4 py-2 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="h-52 sm:h-60 rounded-2xl border border-[#e7e5e4] admin-skeleton" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center space-y-3">
                <h2 className="text-sm font-bold text-[#1c1917]">No items match</h2>
                <p className="text-xs text-[#57534e]">
                  {lowStockFilter
                    ? 'All inventory items are currently above their low-stock thresholds.'
                    : 'No menu items found.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
                {items.map((item) => (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openEditModal(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openEditModal(item);
                      }
                    }}
                    className="group relative h-52 sm:h-60 w-full overflow-hidden rounded-3xl border border-[#e7e5e4] bg-[#1a1817] shadow-xs cursor-pointer hover:border-[#FF5200] hover:shadow-lg active:scale-[0.98] transition-all text-left flex flex-col justify-between p-3.5"
                  >
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[#241d1a] flex items-center justify-center">
                        <img src="/logo/logo_clr.svg" alt="" className="h-12 w-12 object-contain opacity-30" />
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/25 pointer-events-none" />

                    <div className="relative z-10 flex items-start justify-between gap-1.5">
                      <span className="rounded-full bg-black/50 backdrop-blur-md border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/95 truncate max-w-[90px]">
                        {item.category_name || 'General'}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold backdrop-blur-md border shadow-xs flex-shrink-0 ${
                          item.is_available
                            ? 'bg-emerald-500/90 border-emerald-400/50 text-white'
                            : 'bg-rose-500/90 border-rose-400/50 text-white'
                        }`}
                      >
                        {item.is_available ? (
                          <>
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            <span>Available</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-2.5 w-2.5" />
                            <span>Sold Out</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="relative z-10 space-y-2">
                      <h3 className="font-bold text-white text-sm sm:text-base line-clamp-2 leading-snug drop-shadow-xs">
                        {item.name}
                      </h3>

                      <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-black text-white tabular-nums drop-shadow-xs">
                          ₹{(item.price / 100).toFixed(0)}
                        </span>

                        {item.track_inventory ? (
                          <div className="flex items-center gap-1.5 flex-wrap justify-end">
                            <span className="rounded-md bg-white/15 border border-white/20 px-1.5 py-0.5 text-[9px] font-bold text-white/95 backdrop-blur-md">
                              Mode: Stock
                            </span>
                            {item.is_low_stock && (
                              <AlertTriangle className="h-3 w-3 text-amber-400 flex-shrink-0" />
                            )}
                            <span
                              className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-black tabular-nums border backdrop-blur-md ${
                                item.stock_quantity === 0
                                  ? 'bg-rose-500/85 text-white border-rose-400/50'
                                  : item.is_low_stock
                                    ? 'bg-amber-500/90 text-white border-amber-300/50'
                                    : 'bg-white/20 text-white border-white/25'
                              }`}
                            >
                              {item.stock_quantity} left
                            </span>
                          </div>
                        ) : (
                          <span className="rounded-lg bg-white/20 backdrop-blur-md border border-white/25 px-2 py-0.5 text-[10px] font-bold text-white">
                            Mode: Unlimited
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editingItem && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs admin-backdrop-enter">
                <div className="w-full max-w-md rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-2xl space-y-5 admin-modal-enter">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`h-10 w-10 rounded-xl border border-[#e7e5e4] overflow-hidden flex items-center justify-center flex-shrink-0 ${
                        editingItem.image_url ? 'bg-[#fafaf9]' : 'bg-[#f4ece6]'
                      }`}>
                        {editingItem.image_url ? (
                          <img src={editingItem.image_url} alt={editingItem.name} className="h-full w-full object-cover" />
                        ) : (
                          <img src="/logo/logo_clr.svg" alt="" className="h-6 w-6 object-contain opacity-90" />
                        )}
                      </div>
                      <h3 className="text-base font-bold text-[#1c1917] truncate">
                        {editingItem.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      className="text-[#78716c] hover:text-[#1c1917] p-1"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-4 text-xs">
                    <div className="rounded-xl border border-[#e7e5e4] bg-[#fafaf9] px-4 py-3 flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-[#1c1917] font-semibold">Mode</span>
                        <span className="block text-[10px] text-[#78716c]">
                          Configured in Menu Management
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                          editingItem.track_inventory
                            ? 'bg-[#fff1ea] text-[#FF5200] border border-[#FF5200]/30'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {editingItem.track_inventory ? 'Mode: Stock' : 'Mode: Unlimited'}
                      </span>
                    </div>

                    {editingItem.track_inventory ? (
                      <div>
                        <label className="block text-[#57534e] mb-2 font-semibold">
                          Stock Quantity
                        </label>
                        <div className="flex items-center gap-3 w-full">
                          <button
                            type="button"
                            onClick={() => updateEditStockValue(editStock - 1)}
                            className="flex h-12 w-12 sm:h-14 sm:w-14 flex-shrink-0 items-center justify-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] text-[#1c1917] hover:bg-stone-100 active:scale-95 transition"
                          >
                            <Minus className="h-5 w-5" />
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={editStock}
                            onChange={(e) => updateEditStockValue(parseInt(e.target.value || '0', 10))}
                            className="flex-1 min-w-0 h-12 sm:h-14 rounded-full border-2 border-[#e7e5e4] bg-white px-4 py-2 font-mono text-center text-lg sm:text-xl font-black text-[#1c1917] focus:outline-none focus:border-[#FF5200] transition"
                          />
                          <button
                            type="button"
                            onClick={() => updateEditStockValue(editStock + 1)}
                            className="flex h-12 w-12 sm:h-14 sm:w-14 flex-shrink-0 items-center justify-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] text-[#1c1917] hover:bg-stone-100 active:scale-95 transition"
                          >
                            <Plus className="h-5 w-5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-800">
                        This item is in Unlimited mode. Switch to Stock mode in Menu Management to set a stock count.
                      </div>
                    )}

                    <div>
                      <span className="block text-[#57534e] mb-1.5 font-semibold">
                        Item Availability
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditAvailable(!editAvailable)}
                        className="relative grid grid-cols-2 items-center w-full h-11 rounded-full bg-[#F4F4F5] p-1 border border-[#e7e5e4] cursor-pointer transition-colors"
                      >
                        <span
                          className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${
                            editAvailable
                              ? 'translate-x-0 bg-[#269B62]'
                              : 'translate-x-full bg-[#D94A43]'
                          }`}
                        />
                        <span className={`relative z-10 text-center text-xs font-bold transition-colors ${editAvailable ? 'text-white' : 'text-[#57534e]'}`}>
                          Available
                        </span>
                        <span className={`relative z-10 text-center text-xs font-bold transition-colors ${!editAvailable ? 'text-white' : 'text-[#57534e]'}`}>
                          Not Available (Sold Out)
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#e7e5e4]">
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      disabled={saving}
                      className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-stone-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveInventory}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
        <Footer />
      </div>
    </div>
  );
}
