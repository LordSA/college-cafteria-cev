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
  const { adminUser, isUnauthorized, loading: authLoading, session } = useAdminAuth();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editStock, setEditStock] = useState<number>(0);
  const [editThreshold, setEditThreshold] = useState<number>(5);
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
    setEditThreshold(item.low_stock_threshold);
    setEditTrack(item.track_inventory);
    setEditAvailable(item.is_available);
  };

  const handleSaveInventory = async () => {
    if (!editingItem || !session?.access_token) return;

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/inventory/${editingItem.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          stock_quantity: editStock,
          low_stock_threshold: editThreshold,
          track_inventory: editTrack,
          is_available: editAvailable,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to update inventory');
      }

      setItems((prev) =>
        prev.map((i) =>
          i.id === editingItem.id
            ? {
              ...i,
              stock_quantity: editStock,
              low_stock_threshold: editThreshold,
              track_inventory: editTrack,
              is_available: editAvailable,
              is_low_stock: editTrack && editStock <= editThreshold,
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
                  Tap any item card to update stock mode, quantity, or availability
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
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:hidden gap-3">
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
                      className="rounded-2xl border border-[#EEEEEE] bg-white p-3 shadow-xs flex flex-col justify-between cursor-pointer hover:border-[#F47721] hover:shadow-md active:scale-[0.98] transition text-left"
                    >
                      <div>
                        <div className="relative h-24 w-full rounded-xl bg-[#FAFAFA] border border-[#EEEEEE] overflow-hidden flex items-center justify-center mb-2.5">
                          {item.image_url ? (
                            <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
                          ) : (
                            <Utensils className="h-6 w-6 text-[#888888]" />
                          )}
                          <span
                            className={`absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold shadow-xs border ${
                              item.is_available
                                ? 'bg-green-50/95 border-green-200 text-[#269B62]'
                                : 'bg-red-50/95 border-red-200 text-[#D94A43]'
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

                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="rounded-md bg-[#FAFAFA] border border-[#EEEEEE] px-1.5 py-0.5 text-[9px] font-semibold text-[#666666] truncate max-w-[85px]">
                            {item.category_name || 'General'}
                          </span>
                          <span className="font-mono text-xs font-black text-[#252525] tabular-nums">
                            ₹{(item.price / 100).toFixed(0)}
                          </span>
                        </div>

                        <h3 className="font-bold text-[#252525] text-xs line-clamp-2 leading-tight">
                          {item.name}
                        </h3>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-[#EEEEEE]/80">
                        {item.track_inventory ? (
                          <div className="flex items-baseline justify-between">
                            <span className="text-[10px] text-[#888888]">Stock:</span>
                            <div className="flex items-center gap-1">
                              <span
                                className={`font-mono text-sm font-black tabular-nums ${
                                  item.stock_quantity === 0
                                    ? 'text-[#D94A43]'
                                    : item.is_low_stock
                                    ? 'text-amber-700'
                                    : 'text-[#269B62]'
                                }`}
                              >
                                {item.stock_quantity}
                              </span>
                              {item.is_low_stock && (
                                <AlertTriangle className="h-3 w-3 text-amber-500 flex-shrink-0" />
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[10px] font-semibold text-[#888888]">
                            Unlimited
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:grid md:grid-cols-3 lg:grid-cols-4 gap-4">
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
                      className="rounded-2xl border border-[#EEEEEE] bg-white p-4 shadow-xs flex flex-col justify-between cursor-pointer hover:border-[#F47721] hover:shadow-md active:scale-[0.98] transition text-left"
                    >
                      <div>
                        <div className="relative h-32 w-full rounded-xl bg-[#FAFAFA] border border-[#EEEEEE] overflow-hidden flex items-center justify-center mb-3">
                          {item.image_url ? (
                            <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
                          ) : (
                            <Utensils className="h-7 w-7 text-[#888888]" />
                          )}
                          <span
                            className={`absolute top-2 right-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs border ${
                              item.is_available
                                ? 'bg-green-50/95 border-green-200 text-[#269B62]'
                                : 'bg-red-50/95 border-red-200 text-[#D94A43]'
                            }`}
                          >
                            {item.is_available ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Available</span>
                              </>
                            ) : (
                              <>
                                <XCircle className="h-3 w-3" />
                                <span>Sold Out</span>
                              </>
                            )}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="rounded-md bg-[#FAFAFA] border border-[#EEEEEE] px-2 py-0.5 text-[10px] font-semibold text-[#666666] truncate max-w-[120px]">
                            {item.category_name || 'General'}
                          </span>
                          <span className="font-mono text-sm font-black text-[#252525] tabular-nums">
                            ₹{(item.price / 100).toFixed(2)}
                          </span>
                        </div>

                        <h3 className="font-bold text-[#252525] text-sm line-clamp-1">
                          {item.name}
                        </h3>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[#EEEEEE] flex items-center justify-between text-xs">
                        <span className="text-[11px] font-medium text-[#888888]">
                          {item.track_inventory ? 'Stock Mode' : 'Mode'}
                        </span>
                        {item.track_inventory ? (
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-mono text-sm font-black tabular-nums ${
                                item.stock_quantity === 0
                                  ? 'text-[#D94A43]'
                                  : item.is_low_stock
                                  ? 'text-amber-700'
                                  : 'text-[#269B62]'
                              }`}
                            >
                              {item.stock_quantity} left
                            </span>
                            {item.is_low_stock && (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
                            )}
                          </div>
                        ) : (
                          <span className="rounded-full bg-[#FAFAFA] border border-[#EEEEEE] px-2.5 py-0.5 text-[10px] font-bold text-[#666666]">
                            Unlimited
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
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

                    {editTrack && (
                      <>
                        <div>
                          <label className="block text-[#666666] mb-1.5 font-semibold">
                            Stock Quantity
                          </label>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setEditStock((s) => Math.max(0, s - 1))}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EEEEEE] bg-[#FAFAFA] text-[#252525] hover:bg-gray-100"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={editStock}
                              onChange={(e) => setEditStock(Math.max(0, parseInt(e.target.value || '0', 10)))}
                              className="w-24 rounded-full border border-[#EEEEEE] bg-white px-3 py-1.5 font-mono text-center text-sm font-bold text-[#252525] focus:outline-none focus:border-[#F47721]"
                            />
                            <button
                              type="button"
                              onClick={() => setEditStock((s) => s + 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EEEEEE] bg-[#FAFAFA] text-[#252525] hover:bg-gray-100"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[#666666] mb-1.5 font-semibold">
                            Alert Threshold
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={editThreshold}
                            onChange={(e) => setEditThreshold(Math.max(0, parseInt(e.target.value || '0', 10)))}
                            className="w-24 rounded-full border border-[#EEEEEE] bg-white px-3 py-1.5 font-mono text-center text-sm font-bold text-[#252525] focus:outline-none focus:border-[#F47721]"
                          />
                          <p className="text-[11px] text-[#666666] mt-1">
                            Shows low-stock alert when portions reach or fall below threshold
                          </p>
                        </div>
                      </>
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
