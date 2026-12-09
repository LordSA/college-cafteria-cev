'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { useAdminAuth } from '../../context/AdminAuthContext';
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
  Utensils,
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

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '');

export default function AdminInventoryPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, isAdmin, isDeveloper } = useAdminAuth();
  const canChangeStockMode = isAdmin || isDeveloper;

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editStock, setEditStock] = useState<number>(0);
  const [editTrack, setEditTrack] = useState<boolean>(true);
  const [editAvailable, setEditAvailable] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.push('/login');
      } else if (isUnauthorized) {
        router.push('/unauthorized');
      }
    }
  }, [adminUser, isUnauthorized, authLoading, router]);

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
    setEditTrack(item.track_inventory);
    setEditAvailable(item.is_available);
  };

  const updateEditStockValue = (nextVal: number) => {
    const clamped = Math.max(0, nextVal);
    setEditStock((prev) => {
      if (editTrack) {
        if (clamped === 0) {
          setEditAvailable(false);
        } else if (prev === 0 || editingItem?.stock_quantity === 0) {
          setEditAvailable(true);
        }
      }
      return clamped;
    });
  };

  const handleSaveInventory = async () => {
    if (!editingItem || !session?.access_token) return;

    const effectiveTrack = canChangeStockMode ? editTrack : editingItem.track_inventory;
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
    if (canChangeStockMode) {
      bodyPayload.track_inventory = editTrack;
      bodyPayload.stock_quantity = editStock;
    } else if (effectiveTrack) {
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

  return (
    <div className="min-h-screen bg-white text-[#252525] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-24 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#EEEEEE] pb-6">
              <div>
                <h1 className="mt-1 text-2xl font-black tracking-tight text-[#252525] sm:text-3xl">
                  Inventory Management
                </h1>
                <p className="mt-1 text-xs text-[#666666]">
                  {canChangeStockMode
                    ? 'Tap any item card to update stock mode, quantity, or availability'
                    : 'Tap any item card to update tracked stock count or availability'}
                </p>
              </div>

              <button
                onClick={loadInventory}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#EEEEEE] bg-white hover:bg-[#FFF7F0] px-4 py-2 text-xs font-bold text-[#252525] hover:text-[#F47721] transition shadow-xs self-start sm:self-auto"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#F47721]" />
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
                    ? 'bg-[#F47721] text-white shadow-md shadow-[#F47721]/20'
                    : 'bg-white text-[#666666] border border-[#EEEEEE] hover:bg-gray-50 hover:text-[#252525]'
                    }`}
                >
                  All Menu
                </button>
                <button
                  onClick={() => setLowStockFilter(true)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition flex items-center gap-1.5 ${lowStockFilter
                    ? 'bg-amber-600 text-white shadow-md shadow-amber-600/20'
                    : 'bg-white text-[#666666] border border-[#EEEEEE] hover:bg-gray-50 hover:text-[#252525]'
                    }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  <span>Low Stock</span>
                </button>
              </div>

              <div className="w-full sm:w-64">
                <div className="relative">
                  <Search className="absolute left-3.5 top-2.5 h-3.5 w-3.5 text-[#888888]" />
                  <input
                    type="text"
                    placeholder="Search item name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-full border border-[#EEEEEE] hover:border-gray-300 bg-white pl-9 pr-4 py-2 text-xs text-[#252525] placeholder:text-[#888888] focus:border-[#F47721] focus:outline-none focus:ring-2 focus:ring-[#F47721]/20 transition-all"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-24 text-[#666666] gap-3">
                <Loader2 className="h-8 w-8 animate-spin text-[#F47721]" />
                <p className="text-xs font-semibold">Loading...</p>
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#EEEEEE] bg-[#FAFAFA] p-12 text-center space-y-3">
                <h2 className="text-sm font-bold text-[#252525]">No items match</h2>
                <p className="text-xs text-[#666666]">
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
                    className="group relative h-52 sm:h-60 w-full overflow-hidden rounded-2xl border border-[#EEEEEE] bg-[#1a1817] shadow-xs cursor-pointer hover:border-[#F47721] hover:shadow-lg active:scale-[0.98] transition-all text-left flex flex-col justify-between p-3.5"
                  >
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-[#35261e] via-[#241d1a] to-[#161413] flex items-center justify-center">
                        <Utensils className="h-10 w-10 text-white/15" />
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
                          <div className="flex items-center gap-1">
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
                            Unlimited
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editingItem && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
                <div className="w-full max-w-md rounded-2xl border border-[#EEEEEE] bg-white p-6 shadow-2xl space-y-5">
                  <div className="flex items-center justify-between border-b border-[#EEEEEE] pb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-[#FAFAFA] border border-[#EEEEEE] overflow-hidden flex items-center justify-center flex-shrink-0">
                        {editingItem.image_url ? (
                          <img src={editingItem.image_url} alt={editingItem.name} className="h-full w-full object-cover" />
                        ) : (
                          <Utensils className="h-4 w-4 text-[#888888]" />
                        )}
                      </div>
                      <h3 className="text-base font-bold text-[#252525] truncate">
                        {editingItem.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      className="text-[#888888] hover:text-[#252525] p-1"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-4 text-xs">
                    {canChangeStockMode ? (
                      <div>
                        <span className="block text-[#666666] mb-1.5 font-semibold">
                          Stock Mode
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditTrack(!editTrack)}
                          className="relative grid grid-cols-2 items-center w-full h-11 rounded-full bg-[#F4F4F5] p-1 border border-[#EEEEEE] cursor-pointer transition-colors"
                        >
                          <span
                            className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${
                              editTrack
                                ? 'translate-x-full bg-[#F47721]'
                                : 'translate-x-0 bg-emerald-600'
                            }`}
                          />
                          <span className={`relative z-10 text-center text-xs font-bold transition-colors ${!editTrack ? 'text-white' : 'text-[#666666]'}`}>
                            Unlimited
                          </span>
                          <span className={`relative z-10 text-center text-xs font-bold transition-colors ${editTrack ? 'text-white' : 'text-[#666666]'}`}>
                            Stock
                          </span>
                        </button>
                        <p className="text-[11px] text-[#666666] mt-1.5">
                          {editTrack
                            ? 'Orders deduct stock automatically. Marks sold out when stock hits 0.'
                            : 'Item can be ordered freely without fixed stock deduction.'}
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#EEEEEE] bg-[#FAFAFA] px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[#666666] font-semibold">Stock Mode</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            editingItem.track_inventory
                              ? 'bg-[#FFF7F0] text-[#F47721] border border-[#F47721]/30'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {editingItem.track_inventory ? 'Stock Mode' : 'Unlimited (Set by Admin)'}
                        </span>
                      </div>
                    )}

                    {(canChangeStockMode ? editTrack : editingItem.track_inventory) ? (
                      <>
                        <div>
                          <label className="block text-[#666666] mb-1.5 font-semibold">
                            Stock Quantity
                          </label>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => updateEditStockValue(editStock - 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EEEEEE] bg-[#FAFAFA] text-[#252525] hover:bg-gray-100"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={editStock}
                              onChange={(e) => updateEditStockValue(parseInt(e.target.value || '0', 10))}
                              className="w-24 rounded-full border border-[#EEEEEE] bg-white px-3 py-1.5 font-mono text-center text-sm font-bold text-[#252525] focus:outline-none focus:border-[#F47721]"
                            />
                            <button
                              type="button"
                              onClick={() => updateEditStockValue(editStock + 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EEEEEE] bg-[#FAFAFA] text-[#252525] hover:bg-gray-100"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </>
                    ) : !canChangeStockMode && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-800">
                        This product is set to Unlimited mode by Admin, so stock count cannot be edited.
                      </div>
                    )}

                    <div>
                      <span className="block text-[#666666] mb-1.5 font-semibold">
                        Item Availability
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditAvailable(!editAvailable)}
                        className="relative grid grid-cols-2 items-center w-full h-11 rounded-full bg-[#F4F4F5] p-1 border border-[#EEEEEE] cursor-pointer transition-colors"
                      >
                        <span
                          className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-xs ${
                            editAvailable
                              ? 'translate-x-0 bg-[#269B62]'
                              : 'translate-x-full bg-[#D94A43]'
                          }`}
                        />
                        <span className={`relative z-10 text-center text-xs font-bold transition-colors ${editAvailable ? 'text-white' : 'text-[#666666]'}`}>
                          Available
                        </span>
                        <span className={`relative z-10 text-center text-xs font-bold transition-colors ${!editAvailable ? 'text-white' : 'text-[#666666]'}`}>
                          Not Available (Sold Out)
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EEEEEE]">
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      disabled={saving}
                      className="rounded-xl border border-[#EEEEEE] bg-white px-4 py-2 text-xs font-bold text-[#666666] hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveInventory}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F47721] hover:bg-[#E06310] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#F47721]/20 disabled:opacity-50"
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
