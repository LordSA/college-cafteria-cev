'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { AdminSidebar } from '../../components/AdminSidebar';
import { AdminPageSkeleton } from '../../components/AdminPageSkeleton';
import { useAdminAuth, getAdminRoleHomePath } from '../../context/AdminAuthContext';
import { uploadOptimizedFoodImage } from '../../lib/imageUpload';
import {
  Utensils,
  Plus,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  RefreshCw,
  Camera,
  Trash2,
  Check,
  X,
  Edit3,
  RotateCcw,
  Archive,
  Layers,
  Search,
} from 'lucide-react';

interface Category {
  id: string;
  name: string;
  description?: string | null;
  sort_order?: number;
  is_active: boolean;
  daily_reset?: boolean;
  created_at?: string;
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
  low_stock_threshold?: number;
  stock_quantity?: number;
  created_at: string;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

export default function AdminMenuPage() {
  const router = useRouter();
  const { adminUser, isUnauthorized, loading: authLoading, session, canManageMenu, role } = useAdminAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<'dishes' | 'categories'>('dishes');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredMenuItems = normalizedSearch
    ? menuItems.filter((item) =>
      [item.name, item.description, item.category_name]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(normalizedSearch))
    )
    : menuItems;
  const filteredCategories = normalizedSearch
    ? categories.filter((cat) =>
      [cat.name, cat.description]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(normalizedSearch))
    )
    : categories;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priceRupees, setPriceRupees] = useState('');
  const [trackInventory, setTrackInventory] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [uploadedImageKey, setUploadedImageKey] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [imageUploadStats, setImageUploadStats] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catSortOrder, setCatSortOrder] = useState<number>(0);
  const [catDailyReset, setCatDailyReset] = useState(false);
  const [catCreating, setCatCreating] = useState(false);
  const [catTogglingId, setCatTogglingId] = useState<string | null>(null);

  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDescription, setEditCatDescription] = useState('');
  const [editCatSortOrder, setEditCatSortOrder] = useState<number>(0);
  const [editCatIsActive, setEditCatIsActive] = useState(true);
  const [editCatDailyReset, setEditCatDailyReset] = useState(false);
  const [savingCatEdit, setSavingCatEdit] = useState(false);
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriceRupees, setEditPriceRupees] = useState('');
  const [editIsAvailable, setEditIsAvailable] = useState(true);
  const [editIsArchived, setEditIsArchived] = useState(false);
  const [editTrackInventory, setEditTrackInventory] = useState(false);
  const [editLowStockThreshold, setEditLowStockThreshold] = useState(5);
  const [editUploadedImageKey, setEditUploadedImageKey] = useState<string | null>(null);
  const [editPreviewImageUrl, setEditPreviewImageUrl] = useState<string | null>(null);
  const [editUploadingImage, setEditUploadingImage] = useState(false);
  const [editImageUploadError, setEditImageUploadError] = useState<string | null>(null);
  const [editImageUploadStats, setEditImageUploadStats] = useState<string | null>(null);
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [editCategoryError, setEditCategoryError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authLoading) {
      if (!adminUser) {
        router.replace('/login');
      } else if (isUnauthorized) {
        router.replace('/login?unauthorized=1');
      } else if (!canManageMenu) {
        router.replace(getAdminRoleHomePath(role));
      }
    }
  }, [adminUser, isUnauthorized, canManageMenu, role, authLoading, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingItem(null);
        setEditingCategory(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadData = async () => {
    if (!session?.access_token) return;

    setLoading(true);
    setError(null);
    try {
      const [menuRes, catRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/admin/menu?t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
        fetch(`${API_BASE_URL}/api/v1/admin/categories?t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: 'no-store',
        }),
      ]);

      const menuBody = await menuRes.json();
      const catBody = await catRes.json();

      if (!menuRes.ok || !menuBody.success) {
        throw new Error(menuBody.error?.message || 'Failed to fetch menu items');
      }
      if (!catRes.ok || !catBody.success) {
        throw new Error(catBody.error?.message || 'Failed to fetch categories');
      }

      const itemsList = Array.isArray(menuBody.data)
        ? menuBody.data
        : (menuBody.data?.items || []);
      const catsList = Array.isArray(catBody.data)
        ? catBody.data
        : (catBody.data?.categories || []);

      setMenuItems(itemsList);
      setCategories(catsList);

      if (catsList.length > 0 && !categoryId) {
        setCategoryId(catsList[0].id);
      }
    } catch (err: any) {
      setError(err.message || 'Error loading menu data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (adminUser && !isUnauthorized) {
      loadData();
    }
  }, [adminUser, isUnauthorized, session?.access_token]);

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!session?.access_token) {
      setImageUploadError('Authentication session expired');
      return;
    }

    setUploadingImage(true);
    setImageUploadError(null);
    setImageUploadStats(null);

    try {
      const { imageKey, previewUrl, originalBytes, compressedBytes } = await uploadOptimizedFoodImage(
        file,
        session.access_token,
        API_BASE_URL || ''
      );
      if (previewImageUrl && previewImageUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewImageUrl);
      }
      setUploadedImageKey(imageKey);
      setPreviewImageUrl(previewUrl);
      const kb = Math.max(1, Math.round(compressedBytes / 1024));
      const savedPct = originalBytes > compressedBytes
        ? Math.round(((originalBytes - compressedBytes) / originalBytes) * 100)
        : 0;
      setImageUploadStats(savedPct > 0 ? `WebP • ${kb} KB (${savedPct}% smaller)` : `WebP • ${kb} KB`);
    } catch (err: any) {
      setImageUploadError(err.message || 'Image upload failed');
    } finally {
      e.target.value = '';
      setUploadingImage(false);
    }
  };

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;

    const parsedPrice = parseFloat(priceRupees);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      setError('Please provide a valid price in ₹');
      return;
    }

    const priceInPaise = Math.round(parsedPrice * 100);

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/menu`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          category_id: categoryId,
          name: name.trim(),
          description: description.trim() || undefined,
          price: priceInPaise,
          is_available: true,
          track_inventory: trackInventory,
          low_stock_threshold: Math.max(0, lowStockThreshold),
          image_key: uploadedImageKey || undefined,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to create menu item');
      }

      setName('');
      setDescription('');
      setPriceRupees('');
      setTrackInventory(false);
      setLowStockThreshold(5);
      setUploadedImageKey(null);
      setPreviewImageUrl(null);
      setImageUploadStats(null);
      setShowAddForm(false);
      setSuccess('Menu item created successfully.');
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to create menu item');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    if (!session?.access_token) return;

    setActionInProgress(item.id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/menu/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          is_available: !item.is_available,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to toggle availability');
      }

      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to toggle availability');
    } finally {
      setActionInProgress(null);
    }
  };

  const handleToggleTrackInventory = async (item: MenuItem) => {
    if (!session?.access_token) return;

    const nextTrack = !Boolean(item.track_inventory);
    setActionInProgress(item.id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/menu/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          track_inventory: nextTrack,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update stock mode');
      }

      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to update stock mode');
    } finally {
      setActionInProgress(null);
    }
  };

  const openEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setEditCategoryId(item.category_id);
    setEditName(item.name);
    setEditDescription(item.description || '');
    setEditPriceRupees((item.price / 100).toString());
    setEditIsAvailable(item.is_available);
    setEditIsArchived(item.is_archived);
    setEditTrackInventory(Boolean(item.track_inventory));
    setEditLowStockThreshold(Number(item.low_stock_threshold ?? 5));
    setEditUploadedImageKey(item.image_key);
    setEditPreviewImageUrl(item.image_url);
    setEditImageUploadError(null);
    setEditImageUploadStats(null);
    setEditModalError(null);
  };

  const handleEditImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!session?.access_token) {
      setEditImageUploadError('Authentication session expired');
      return;
    }

    setEditUploadingImage(true);
    setEditImageUploadError(null);
    setEditImageUploadStats(null);

    try {
      const { imageKey, previewUrl, originalBytes, compressedBytes } = await uploadOptimizedFoodImage(
        file,
        session.access_token,
        API_BASE_URL || ''
      );
      if (editPreviewImageUrl && editPreviewImageUrl.startsWith('blob:')) {
        URL.revokeObjectURL(editPreviewImageUrl);
      }
      setEditUploadedImageKey(imageKey);
      setEditPreviewImageUrl(previewUrl);
      const kb = Math.max(1, Math.round(compressedBytes / 1024));
      const savedPct = originalBytes > compressedBytes
        ? Math.round(((originalBytes - compressedBytes) / originalBytes) * 100)
        : 0;
      setEditImageUploadStats(savedPct > 0 ? `WebP • ${kb} KB (${savedPct}% smaller)` : `WebP • ${kb} KB`);
    } catch (err: any) {
      setEditImageUploadError(err.message || 'Image upload failed');
    } finally {
      e.target.value = '';
      setEditUploadingImage(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !session?.access_token) return;

    const parsedPrice = parseFloat(editPriceRupees);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      setEditModalError('Please provide a valid price in ₹');
      return;
    }

    setSavingEdit(true);
    setEditModalError(null);
    setError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/menu/${editingItem.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          category_id: editCategoryId,
          name: editName.trim(),
          description: editDescription.trim() || null,
          price: Math.round(parsedPrice * 100),
          is_available: editIsAvailable,
          is_archived: editIsArchived,
          track_inventory: editTrackInventory,
          low_stock_threshold: Math.max(0, editLowStockThreshold),
          image_key: editUploadedImageKey,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update menu item');
      }

      setEditingItem(null);
      setEditModalError(null);
      setSuccess('Menu item updated successfully.');
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setEditModalError(err.message || 'Failed to update menu item');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleArchive = async (item: MenuItem) => {
    if (!session?.access_token) return;

    setActionInProgress(item.id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/menu/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          is_archived: !item.is_archived,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update item status');
      }

      setSuccess(item.is_archived ? 'Item restored to active menu.' : 'Item archived.');
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to update item status');
    } finally {
      setActionInProgress(null);
    }
  };

  const handleRemoveItem = async (item: MenuItem) => {
    if (!session?.access_token) return;

    if (!confirm(`Are you sure you want to permanently delete "${item.name}" from the menu? This action cannot be undone.`)) {
      return;
    }

    setActionInProgress(item.id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/menu/${item.id}?permanent=true`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to remove menu item');
      }

      setSuccess(`"${item.name}" permanently removed.`);
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to remove menu item');
    } finally {
      setActionInProgress(null);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;

    if (!catName.trim()) {
      setError('Category name cannot be empty');
      return;
    }

    setCatCreating(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          name: catName.trim(),
          description: catDescription.trim() || undefined,
          sort_order: catSortOrder,
          daily_reset: catDailyReset,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to create category');
      }

      setCatName('');
      setCatDescription('');
      setCatSortOrder(0);
      setCatDailyReset(false);
      setShowAddForm(false);
      setSuccess('Category created successfully.');
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to create category');
    } finally {
      setCatCreating(false);
    }
  };

  const handleToggleCategoryActive = async (cat: Category) => {
    if (!session?.access_token) return;

    setCatTogglingId(cat.id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/categories/${cat.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          is_active: !cat.is_active,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update category');
      }

      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to update category');
    } finally {
      setCatTogglingId(null);
    }
  };

  const openEditCategoryModal = (cat: Category) => {
    setEditingCategory(cat);
    setEditCatName(cat.name);
    setEditCatDescription(cat.description || '');
    setEditCatSortOrder(cat.sort_order || 0);
    setEditCatIsActive(cat.is_active);
    setEditCatDailyReset(Boolean(cat.daily_reset));
    setEditCategoryError(null);
    setError(null);
  };

  const handleSaveCategoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !session?.access_token) return;

    if (!editCatName.trim()) {
      setEditCategoryError('Category name cannot be empty');
      return;
    }

    setSavingCatEdit(true);
    setEditCategoryError(null);
    setError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/categories/${editingCategory.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          name: editCatName.trim(),
          description: editCatDescription.trim() || null,
          sort_order: editCatSortOrder,
          is_active: editCatIsActive,
          daily_reset: editCatDailyReset,
        }),
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to update category');
      }

      setEditingCategory(null);
      setEditCategoryError(null);
      setSuccess('Category updated successfully.');
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setEditCategoryError(err.message || 'Failed to update category');
    } finally {
      setSavingCatEdit(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!session?.access_token) return;

    if (!confirm(`Are you sure you want to delete category "${cat.name}"? This action cannot be undone.`)) {
      return;
    }

    setDeletingCatId(cat.id);
    setError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/admin/categories/${cat.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error?.message || 'Failed to delete category');
      }

      setSuccess(`Category "${cat.name}" removed successfully.`);
      setTimeout(() => setSuccess(null), 3000);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to delete category');
    } finally {
      setDeletingCatId(null);
    }
  };

  if (authLoading || !adminUser || isUnauthorized || !canManageMenu) {
    return <AdminPageSkeleton variant="cards" />;
  }

  return (
    <div className="min-h-screen bg-[#fafaf9] text-[#1c1917] flex flex-col md:flex-row select-none">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 pt-8 pb-28 md:py-8 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6 admin-page-enter">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#e7e5e4] pb-6">
              <div className="flex items-center gap-3">
                <div>
                  <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1c1917] sm:text-3xl">
                    Menu Management
                  </h1>
                  <p className="mt-1 text-xs text-[#57534e]">
                    Daily cafeteria food catalog uploads
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={loadData}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-2 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition shadow-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#FF5200] ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>

                <button
                  onClick={() => setShowAddForm(!showAddForm)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-4 py-2 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 transition"
                >
                  {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>{showAddForm ? 'Close Form' : activeTab === 'dishes' ? 'New Item' : 'New Category'}</span>
                </button>
              </div>
            </div>

            <div className="flex border-b border-[#e7e5e4] gap-8">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('dishes');
                  setShowAddForm(false);
                }}
                className={`pb-3 text-xs font-bold transition flex items-center gap-2 border-b-2 -mb-px ${activeTab === 'dishes'
                    ? 'border-[#FF5200] text-[#FF5200]'
                    : 'border-transparent text-[#57534e] hover:text-[#1c1917]'
                  }`}
              >
                <Utensils className="h-4 w-4" />
                <span>Menu Dishes ({menuItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('categories');
                  setShowAddForm(false);
                }}
                className={`pb-3 text-xs font-bold transition flex items-center gap-2 border-b-2 -mb-px ${activeTab === 'categories'
                    ? 'border-[#FF5200] text-[#FF5200]'
                    : 'border-transparent text-[#57534e] hover:text-[#1c1917]'
                  }`}
              >
                <Layers className="h-4 w-4" />
                <span>Categories ({categories.length})</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-[#78716c] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'dishes'
                      ? 'Search menu dishes by name, category, or description...'
                      : 'Search categories by name or description...'
                  }
                  className="w-full rounded-xl border border-[#e7e5e4] bg-white pl-10 pr-9 py-2.5 text-xs font-medium text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/15 transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#78716c] hover:text-[#1c1917] hover:bg-gray-100 transition"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {normalizedSearch && (
                <span className="text-[11px] font-semibold text-[#57534e]">
                  Showing{' '}
                  <span className="font-bold text-[#FF5200]">
                    {activeTab === 'dishes' ? filteredMenuItems.length : filteredCategories.length}
                  </span>{' '}
                  matching {activeTab === 'dishes' ? 'dishes' : 'categories'}
                </span>
              )}
            </div>

            {success && (
              <div className="flex items-center gap-2 rounded-2xl bg-green-50 border border-green-200 p-4 text-xs text-[#269B62]">
                <CheckCircle2 className="h-4 w-4 text-[#269B62] flex-shrink-0" />
                <span>{success}</span>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-[#D94A43]">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {showAddForm && (
              <div className="rounded-3xl border border-[#e7e5e4] bg-white p-6 shadow-sm">
                {activeTab === 'dishes' ? (
                  <>
                    <h2 className="text-sm font-bold text-[#1c1917] flex items-center gap-2 mb-4">
                      <Utensils className="h-4 w-4 text-[#FF5200]" />
                      <span>Add Menu Item</span>
                    </h2>

                    <form onSubmit={handleCreateItem} className="grid gap-6 md:grid-cols-2">
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="itemCategory">
                            Category
                          </label>
                          <select
                            id="itemCategory"
                            required
                            value={categoryId}
                            onChange={(e) => setCategoryId(e.target.value)}
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          >
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} {!c.is_active ? '(Inactive)' : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="itemName">
                            Item Name
                          </label>
                          <input
                            id="itemName"
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Masala Dosa, Paneer Roll, Cold Coffee"
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="itemPrice">
                            Price (₹)
                          </label>
                          <input
                            id="itemPrice"
                            type="number"
                            step="0.5"
                            min="0"
                            required
                            value={priceRupees}
                            onChange={(e) => setPriceRupees(e.target.value)}
                            placeholder="45.00"
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="itemDesc">
                            Description (Optional)
                          </label>
                          <textarea
                            id="itemDesc"
                            rows={2}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Served with fresh coconut chutney and hot sambar."
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          />
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div>
                          <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">Food Catalog Image</span>
                          <div className="flex items-center gap-4">
                            <div className="h-28 w-28 rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] overflow-hidden flex items-center justify-center relative">
                              {previewImageUrl ? (
                                <img src={previewImageUrl} alt="Preview" className="h-full w-full object-cover" />
                              ) : (
                                <Utensils className="h-8 w-8 text-[#78716c]" />
                              )}
                              {uploadingImage && (
                                <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                                  <Loader2 className="h-5 w-5 animate-spin text-[#FF5200]" />
                                </div>
                              )}
                            </div>

                            <div className="space-y-2">
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploadingImage}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-1.5 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition"
                              >
                                <Camera className="h-3.5 w-3.5 text-[#FF5200]" />
                                <span>{previewImageUrl ? 'Replace Image' : 'Select Food Image'}</span>
                              </button>
                              <p className="text-[11px] text-[#57534e] leading-tight">
                                Any image format (auto-converted to optimized WebP).
                              </p>
                              {imageUploadStats && (
                                <p className="text-[11px] text-[#269B62] font-medium">
                                  {imageUploadStats}
                                </p>
                              )}
                              {uploadedImageKey && (
                                <p className="text-[10px] text-[#269B62] font-mono truncate max-w-[200px]">
                                  {uploadedImageKey}
                                </p>
                              )}
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleImageFileChange}
                                className="hidden"
                              />
                            </div>
                          </div>
                          {imageUploadError && (
                            <p className="mt-2 text-xs text-[#D94A43]">{imageUploadError}</p>
                          )}
                        </div>



                        <div className="pt-2 rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="block text-xs font-semibold text-[#1c1917]">Stock Mode</span>
                              <p className="text-[10px] text-[#57534e]">
                                {trackInventory
                                  ? 'Tracks fixed stock count in Inventory'
                                  : 'Unlimited orders without stock deduction'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setTrackInventory((prev) => !prev)}
                              className="relative grid grid-cols-2 items-center w-40 h-9 rounded-full bg-white p-1 border border-[#e7e5e4] cursor-pointer transition-colors flex-shrink-0"
                            >
                              <span
                                className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-2xs ${trackInventory ? 'translate-x-full bg-[#FF5200]' : 'translate-x-0 bg-emerald-600'
                                  }`}
                              />
                              <span className={`relative z-10 text-center text-[11px] font-bold ${!trackInventory ? 'text-white' : 'text-[#57534e]'}`}>
                                Unlimited
                              </span>
                              <span className={`relative z-10 text-center text-[11px] font-bold ${trackInventory ? 'text-white' : 'text-[#57534e]'}`}>
                                Stock
                              </span>
                            </button>
                          </div>
                        </div>

                        <div className="pt-2 rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-3">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <label htmlFor="newLowStockThreshold" className="block text-xs font-semibold text-[#1c1917]">
                                Alert Threshold
                              </label>
                              <p className="text-[10px] text-[#57534e]">
                                Works when Stock Mode is set to Stock
                              </p>
                            </div>
                            <input
                              id="newLowStockThreshold"
                              type="number"
                              min="0"
                              value={lowStockThreshold}
                              onChange={(e) => setLowStockThreshold(Math.max(0, parseInt(e.target.value || '0', 10)))}
                              className="w-20 rounded-xl border border-[#e7e5e4] bg-white px-2.5 py-1.5 font-mono text-center text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="pt-4 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowAddForm(false)}
                            className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-stone-50 transition"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={submitting}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition"
                          >
                            {submitting ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Saving Dish...</span>
                              </>
                            ) : (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>Save Item</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </form>
                  </>
                ) : (
                  <>
                    <h2 className="text-sm font-bold text-[#1c1917] flex items-center gap-2 mb-4">
                      <Layers className="h-4 w-4 text-[#FF5200]" />
                      <span>Add Menu Category</span>
                    </h2>

                    <form onSubmit={handleCreateCategory} className="grid gap-6 md:grid-cols-2">
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="catName">
                            Category Name
                          </label>
                          <input
                            id="catName"
                            type="text"
                            required
                            value={catName}
                            onChange={(e) => setCatName(e.target.value)}
                            placeholder="e.g. Breakfast, Snacks, Beverages"
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="catSortOrder">
                            Display Sort Order
                          </label>
                          <input
                            id="catSortOrder"
                            type="number"
                            value={catSortOrder}
                            onChange={(e) => setCatSortOrder(parseInt(e.target.value) || 0)}
                            placeholder="0"
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          />
                        </div>

                        <div className="rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-3 flex items-center justify-between">
                          <div>
                            <span className="block text-xs font-semibold text-[#1c1917]">Daily Stock Reset</span>
                            <span className="block text-[10px] text-[#78716c]">Wipe dish stock to 0 at 12:00 AM daily for morning replenishment</span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={catDailyReset}
                            onClick={() => setCatDailyReset(!catDailyReset)}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-[#FF5200] focus:ring-offset-2 ${catDailyReset ? 'bg-[#FF5200]' : 'bg-gray-200'
                              }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${catDailyReset ? 'translate-x-5' : 'translate-x-0'
                                }`}
                            />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="catDesc">
                            Description (Optional)
                          </label>
                          <textarea
                            id="catDesc"
                            rows={3}
                            value={catDescription}
                            onChange={(e) => setCatDescription(e.target.value)}
                            placeholder="Category summary..."
                            className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                          />
                        </div>

                        <div className="pt-4 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowAddForm(false)}
                            className="rounded-full border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-stone-50 transition"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={catCreating}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition"
                          >
                            {catCreating ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Saving Category...</span>
                              </>
                            ) : (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>Save Category</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </form>
                  </>
                )}
              </div>
            )}

            {activeTab === 'dishes' ? (
              loading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#57534e]">
                  <Loader2 className="h-8 w-8 animate-spin text-[#FF5200]" />
                  <p className="text-xs font-semibold">Fetching active menu catalog...</p>
                </div>
              ) : filteredMenuItems.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center">
                  <Utensils className="mx-auto h-8 w-8 text-[#78716c]" />
                  <h3 className="mt-3 text-sm font-bold text-[#1c1917]">
                    {normalizedSearch ? 'No Matching Dishes Found' : 'No Dishes in Menu'}
                  </h3>
                  <p className="mt-1 text-xs text-[#57534e]">
                    {normalizedSearch
                      ? `No menu items matched "${searchQuery}". Try clearing the search filter.`
                      : 'Click "New Item" to add your first dish.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 md:hidden">
                    {filteredMenuItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-3xl border border-[#e7e5e4] bg-white p-3 shadow-xs flex flex-col justify-between hover:border-[#FF5200]/30 transition"
                      >
                        <div>
                          <div className={`relative h-24 w-full rounded-2xl border border-[#e7e5e4] overflow-hidden flex items-center justify-center mb-2.5 ${
                            item.image_url ? 'bg-[#fafaf9]' : 'bg-[#f4ece6]'
                          }`}>
                            {item.image_url ? (
                              <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
                            ) : (
                              <img src="/logo/logo_clr.svg" alt="" className="h-9 w-9 object-contain opacity-90" />
                            )}
                            {item.is_archived && (
                              <span className="absolute top-1.5 left-1.5 rounded-full bg-red-600/90 text-white text-[9px] font-bold px-2 py-0.5 shadow-xs">
                                Hidden
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="rounded-md bg-[#fafaf9] border border-[#e7e5e4] px-1.5 py-0.5 text-[9px] font-semibold text-[#57534e] truncate max-w-[80px]">
                              {item.category_name || 'General'}
                            </span>
                            <span className="font-mono text-xs font-black text-[#1c1917] tabular-nums">
                              ₹{(item.price / 100).toFixed(0)}
                            </span>
                          </div>

                          <h3 className="font-bold text-[#1c1917] text-xs line-clamp-1">
                            {item.name}
                          </h3>
                        </div>

                        <div className="mt-2.5 space-y-1.5 pt-2 border-t border-[#e7e5e4]/80">
                          <button
                            type="button"
                            onClick={() => handleToggleAvailability(item)}
                            disabled={actionInProgress === item.id || item.is_archived}
                            className={`w-full inline-flex items-center justify-center gap-1 rounded-xl py-1 px-2 text-[10px] font-bold transition shadow-2xs ${item.is_available
                                ? 'bg-green-50 border border-green-200 text-[#269B62]'
                                : 'bg-red-50 border border-red-200 text-[#D94A43]'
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
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleTrackInventory(item)}
                            disabled={actionInProgress === item.id}
                            className="relative grid grid-cols-2 items-center w-full h-7 rounded-full bg-[#F4F4F5] p-0.5 border border-[#e7e5e4] cursor-pointer transition-colors disabled:opacity-40"
                            title="Switch between Unlimited and Stock mode"
                          >
                            <span
                              className={`absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full transition-transform duration-300 shadow-2xs ${item.track_inventory ? 'translate-x-full bg-[#FF5200]' : 'translate-x-0 bg-emerald-600'
                                }`}
                            />
                            <span className={`relative z-10 text-center text-[10px] font-bold ${!item.track_inventory ? 'text-white' : 'text-[#57534e]'}`}>
                              Unlimited
                            </span>
                            <span className={`relative z-10 text-center text-[10px] font-bold ${item.track_inventory ? 'text-white' : 'text-[#57534e]'}`}>
                              Stock
                            </span>
                          </button>

                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              disabled={actionInProgress === item.id}
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-[#e7e5e4] bg-[#fafaf9] hover:bg-[#fff1ea] py-1 text-[10px] font-bold text-[#1c1917] hover:text-[#FF5200] transition shadow-2xs disabled:opacity-30"
                              title="Edit dish"
                            >
                              <Edit3 className="h-2.5 w-2.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleArchive(item)}
                              disabled={actionInProgress === item.id}
                              className={`p-1 rounded-lg border text-[10px] transition disabled:opacity-30 ${item.is_archived
                                  ? 'border-green-200 bg-green-50 text-[#269B62]'
                                  : 'border-amber-200 bg-amber-50 text-[#F59E0B]'
                                }`}
                              title={item.is_archived ? 'Show dish' : 'Hide dish'}
                            >
                              {item.is_archived ? <RotateCcw className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item)}
                              disabled={actionInProgress === item.id}
                              className="p-1 rounded-lg border border-red-200 bg-red-50 text-[#D94A43] hover:bg-red-100 transition disabled:opacity-30"
                              title="Delete dish"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-hidden rounded-3xl border border-[#e7e5e4] bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#1c1917]">
                        <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                          <tr>
                            <th className="px-6 py-3.5 font-bold">Dish Details</th>
                            <th className="px-6 py-3.5 font-bold">Category</th>
                            <th className="px-6 py-3.5 font-bold">Price (₹)</th>
                            <th className="px-6 py-3.5 font-bold">Stock Mode</th>
                            <th className="px-6 py-3.5 font-bold">Kitchen Availability</th>
                            <th className="px-6 py-3.5 font-bold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e7e5e4] font-medium">
                          {filteredMenuItems.map((item) => (
                            <tr key={item.id} className="hover:bg-[#fff1ea]/30 transition-colors">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-3">
                                  <div className={`h-12 w-12 rounded-2xl border border-[#e7e5e4] overflow-hidden flex items-center justify-center flex-shrink-0 ${
                                    item.image_url ? 'bg-[#fafaf9]' : 'bg-[#f4ece6]'
                                  }`}>
                                    {item.image_url ? (
                                      <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
                                    ) : (
                                      <img src="/logo/logo_clr.svg" alt="" className="h-7 w-7 object-contain opacity-90" />
                                    )}
                                  </div>
                                  <div>
                                    <div className="font-bold text-[#1c1917] text-sm">{item.name}</div>
                                    {item.description && (
                                      <p className="text-[11px] text-[#57534e] line-clamp-1 max-w-xs mt-0.5">
                                        {item.description}
                                      </p>
                                    )}
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                      {item.is_archived && (
                                        <span className="inline-block rounded-full bg-red-50 border border-red-200 text-[#D94A43] text-[10px] font-bold px-2 py-0.5">
                                          Hidden
                                        </span>
                                      )}
                                      {item.track_inventory && (
                                        <span className="inline-block rounded-full bg-amber-50 border border-amber-200 text-[#B45309] text-[10px] font-bold px-2 py-0.5">
                                          Alert ≤ {item.low_stock_threshold ?? 5}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <span className="rounded-full bg-[#fafaf9] px-2.5 py-0.5 text-[11px] font-semibold text-[#1c1917] border border-[#e7e5e4]">
                                  {item.category_name || 'Uncategorized'}
                                </span>
                              </td>
                              <td className="px-6 py-4 font-mono text-sm font-extrabold text-[#1c1917] tabular-nums">
                                ₹{(item.price / 100).toFixed(2)}
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  type="button"
                                  onClick={() => handleToggleTrackInventory(item)}
                                  disabled={actionInProgress === item.id}
                                  className="relative grid grid-cols-2 items-center w-36 h-8 rounded-full bg-[#F4F4F5] p-0.5 border border-[#e7e5e4] cursor-pointer transition-colors disabled:opacity-40"
                                  title="Switch between Unlimited and Stock mode"
                                >
                                  <span
                                    className={`absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full transition-transform duration-300 shadow-2xs ${item.track_inventory ? 'translate-x-full bg-[#FF5200]' : 'translate-x-0 bg-emerald-600'
                                      }`}
                                  />
                                  <span className={`relative z-10 text-center text-[11px] font-bold ${!item.track_inventory ? 'text-white' : 'text-[#57534e]'}`}>
                                    Unlimited
                                  </span>
                                  <span className={`relative z-10 text-center text-[11px] font-bold ${item.track_inventory ? 'text-white' : 'text-[#57534e]'}`}>
                                    Stock
                                  </span>
                                </button>
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  onClick={() => handleToggleAvailability(item)}
                                  disabled={actionInProgress === item.id || item.is_archived}
                                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition shadow-xs ${item.is_available
                                    ? 'bg-green-50 border border-green-200 text-[#269B62] hover:bg-green-100'
                                    : 'bg-red-50 border border-red-200 text-[#D94A43] hover:bg-red-100'
                                    }`}
                                >
                                  {item.is_available ? (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5 text-[#269B62]" />
                                      <span>Available</span>
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="h-3.5 w-3.5 text-[#D94A43]" />
                                      <span>Sold Out</span>
                                    </>
                                  )}
                                </button>
                              </td>
                              <td className="px-6 py-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => openEditModal(item)}
                                    disabled={actionInProgress === item.id}
                                    title="Edit dish"
                                    className="inline-flex items-center justify-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] p-2 text-[#57534e] hover:text-[#FF5200] hover:bg-[#fff1ea] disabled:opacity-30 transition"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleToggleArchive(item)}
                                    disabled={actionInProgress === item.id}
                                    title={item.is_archived ? 'Show dish' : 'Hide dish'}
                                    className={`inline-flex items-center justify-center rounded-full border p-2 transition disabled:opacity-30 ${item.is_archived
                                      ? 'border-green-200 bg-green-50 text-[#269B62] hover:bg-green-100'
                                      : 'border-amber-200 bg-amber-50 text-[#F59E0B] hover:bg-amber-100'
                                      }`}
                                  >
                                    {item.is_archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                                  </button>
                                  <button
                                    onClick={() => handleRemoveItem(item)}
                                    disabled={actionInProgress === item.id}
                                    title="Permanently remove dish"
                                    className="inline-flex items-center justify-center rounded-full border border-red-200 bg-red-50 p-2 text-[#D94A43] hover:bg-red-100 disabled:opacity-30 transition"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )
            ) : (
              loading ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#57534e]">
                  <Loader2 className="h-8 w-8 animate-spin text-[#FF5200]" />
                  <p className="text-xs font-semibold">Fetching categories...</p>
                </div>
              ) : filteredCategories.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#e7e5e4] bg-[#fafaf9] p-12 text-center">
                  <Layers className="mx-auto h-8 w-8 text-[#78716c]" />
                  <h3 className="mt-3 text-sm font-bold text-[#1c1917]">
                    {normalizedSearch ? 'No Matching Categories Found' : 'No Categories Configured'}
                  </h3>
                  <p className="mt-1 text-xs text-[#57534e]">
                    {normalizedSearch
                      ? `No categories matched "${searchQuery}".`
                      : 'Click "New Category" to define your first menu category.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 md:hidden">
                    {filteredCategories.map((cat) => (
                      <div
                        key={cat.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#e7e5e4] bg-white p-3.5 shadow-xs hover:border-[#FF5200]/30 transition"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] font-bold text-[#78716c] bg-[#fafaf9] border border-[#e7e5e4] px-2 py-0.5 rounded-md">
                              #{cat.sort_order ?? 0}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleCategoryActive(cat)}
                              disabled={catTogglingId === cat.id}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition shadow-xs ${cat.is_active
                                  ? 'bg-green-50 border border-green-200 text-[#269B62]'
                                  : 'bg-stone-100 border border-stone-200 text-stone-500'
                                }`}
                            >
                              {cat.is_active ? (
                                <>
                                  <CheckCircle2 className="h-2.5 w-2.5 text-[#269B62]" />
                                  <span>Active</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-2.5 w-2.5 text-stone-500" />
                                  <span>Off</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div>
                            <div className="flex items-center gap-1.5">
                              <h4 className="font-bold text-xs text-[#1c1917] line-clamp-1">{cat.name}</h4>
                              {cat.daily_reset && (
                                <span className="rounded-full bg-orange-50 border border-orange-200 text-[#FF5200] px-1.5 py-0.2 text-[9px] font-bold shrink-0">
                                  12 AM
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-[#57534e] line-clamp-2 mt-0.5 min-h-[1.75rem]">
                              {cat.description || 'No description'}
                            </p>
                          </div>
                        </div>

                        <div className="pt-3 mt-2 border-t border-[#e7e5e4] flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditCategoryModal(cat)}
                            className="flex-1 py-1 px-2 rounded-lg border border-[#e7e5e4] bg-[#fafaf9] text-[#57534e] hover:text-[#FF5200] hover:bg-[#fff1ea] text-[11px] font-bold transition flex items-center justify-center gap-1"
                            title="Edit category"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat)}
                            disabled={deletingCatId === cat.id}
                            className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-[#D94A43] hover:bg-red-100 transition disabled:opacity-30"
                            title="Delete category"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-hidden rounded-3xl border border-[#e7e5e4] bg-white shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-[#1c1917]">
                        <thead className="bg-[#fafaf9] uppercase text-[10px] tracking-wider text-[#57534e] border-b border-[#e7e5e4]">
                          <tr>
                            <th className="px-6 py-3.5 font-bold">Sort Order</th>
                            <th className="px-6 py-3.5 font-bold">Category Name</th>
                            <th className="px-6 py-3.5 font-bold">Description</th>
                            <th className="px-6 py-3.5 font-bold">Status</th>
                            <th className="px-6 py-3.5 font-bold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e7e5e4] font-medium">
                          {filteredCategories.map((cat) => (
                            <tr key={cat.id} className="hover:bg-[#fff1ea]/30 transition-colors">
                              <td className="px-6 py-4 font-mono font-bold text-[#1c1917]">
                                {cat.sort_order ?? 0}
                              </td>
                              <td className="px-6 py-4 font-bold text-[#1c1917] text-sm">
                                <div className="flex items-center gap-2">
                                  <span>{cat.name}</span>
                                  {cat.daily_reset && (
                                    <span className="rounded-full bg-orange-50 border border-orange-200 text-[#FF5200] px-2 py-0.5 text-[10px] font-bold">
                                      Reset 12 AM
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4 text-[#57534e] max-w-xs truncate">
                                {cat.description || '-'}
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  onClick={() => handleToggleCategoryActive(cat)}
                                  disabled={catTogglingId === cat.id}
                                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition shadow-xs ${cat.is_active
                                      ? 'bg-green-50 border border-green-200 text-[#269B62] hover:bg-green-100'
                                      : 'bg-stone-100 border border-stone-200 text-stone-500 hover:bg-stone-200'
                                    }`}
                                >
                                  {cat.is_active ? (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5 text-[#269B62]" />
                                      <span>Active</span>
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="h-3.5 w-3.5 text-stone-500" />
                                      <span>Disabled</span>
                                    </>
                                  )}
                                </button>
                              </td>
                              <td className="px-6 py-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => openEditCategoryModal(cat)}
                                    title="Edit category"
                                    className="inline-flex items-center justify-center rounded-full border border-[#e7e5e4] bg-[#fafaf9] p-2 text-[#57534e] hover:text-[#FF5200] hover:bg-[#fff1ea] transition"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteCategory(cat)}
                                    disabled={deletingCatId === cat.id}
                                    title="Delete category"
                                    className="inline-flex items-center justify-center rounded-full border border-red-200 bg-red-50 p-2 text-[#D94A43] hover:bg-red-100 disabled:opacity-30 transition"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )
            )}
          </div>
        </main>
        <Footer />
      </div>

      {editingItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 admin-backdrop-enter"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingEdit) setEditingItem(null);
          }}
        >
          <div className="w-full max-w-2xl rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-[#e7e5e4] space-y-4 max-h-[90dvh] overflow-y-auto admin-modal-enter">
            <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
              <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-[#FF5200]" />
                <span>Edit Menu Item: {editingItem.name}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editModalError && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#D94A43]">
                <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                <span>{editModalError}</span>
              </div>
            )}

                  <form onSubmit={handleSaveEdit} className="grid gap-6 md:grid-cols-2">
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editCategory">
                          Category
                        </label>
                        <select
                          id="editCategory"
                          required
                          value={editCategoryId}
                          onChange={(e) => setEditCategoryId(e.target.value)}
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} {!c.is_active ? '(Inactive)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editName">
                          Item Name
                        </label>
                        <input
                          id="editName"
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="e.g. Masala Dosa, Paneer Roll"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editPrice">
                          Price (₹)
                        </label>
                        <input
                          id="editPrice"
                          type="number"
                          step="0.5"
                          min="0"
                          required
                          value={editPriceRupees}
                          onChange={(e) => setEditPriceRupees(e.target.value)}
                          placeholder="45.00"
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editDesc">
                          Description (Optional)
                        </label>
                        <textarea
                          id="editDesc"
                          rows={2}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          placeholder="Dish details..."
                          className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] placeholder:text-[#78716c] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <span className="block text-xs font-semibold text-[#1c1917] mb-1.5">Food Catalog Image</span>
                        <div className="flex items-center gap-4">
                          <div className="h-28 w-28 rounded-2xl bg-[#fafaf9] border border-[#e7e5e4] overflow-hidden flex items-center justify-center relative">
                            {editPreviewImageUrl ? (
                              <img src={editPreviewImageUrl} alt="Preview" className="h-full w-full object-cover" />
                            ) : (
                              <Utensils className="h-8 w-8 text-[#78716c]" />
                            )}
                            {editUploadingImage && (
                              <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
                                <Loader2 className="h-5 w-5 animate-spin text-[#FF5200]" />
                              </div>
                            )}
                          </div>

                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => editFileInputRef.current?.click()}
                              disabled={editUploadingImage}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7e5e4] bg-white hover:bg-[#fff1ea] px-4 py-1.5 text-xs font-bold text-[#1c1917] hover:text-[#FF5200] disabled:opacity-50 transition"
                            >
                              <Camera className="h-3.5 w-3.5 text-[#FF5200]" />
                              <span>{editPreviewImageUrl ? 'Replace Image' : 'Select Food Image'}</span>
                            </button>
                            {editPreviewImageUrl && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditUploadedImageKey(null);
                                    setEditPreviewImageUrl(null);
                                  }}
                                  className="text-[11px] text-[#D94A43] hover:underline"
                                >
                                  Remove current image
                                </button>
                              </div>
                            )}
                            {editImageUploadStats && (
                              <p className="text-[11px] text-[#269B62] font-medium">
                                {editImageUploadStats}
                              </p>
                            )}
                            <p className="text-[11px] text-[#57534e] leading-tight">
                              Any image format (auto-converted to optimized WebP).
                            </p>
                            <input
                              ref={editFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleEditImageFileChange}
                              className="hidden"
                            />
                          </div>
                        </div>
                        {editImageUploadError && (
                          <p className="mt-2 text-xs text-[#D94A43]">{editImageUploadError}</p>
                        )}
                      </div>

                      <div className="pt-2">
                        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#e7e5e4] bg-[#fafaf9] px-3 py-2.5">
                          <div>
                            <p className="text-xs font-medium text-[#1c1917]">Menu Visibility</p>
                            <p className="text-[11px] text-[#57534e]">
                              {editIsArchived ? 'Hidden from customer menu' : 'Shown on customer menu'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-[11px] font-medium ${!editIsArchived ? 'text-[#1c1917]' : 'text-[#999999]'}`}>
                              Show
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={editIsArchived}
                              aria-label="Toggle Show or Hide dish"
                              onClick={() => setEditIsArchived((prev) => !prev)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${editIsArchived ? 'bg-[#D94A43]' : 'bg-[#28965A]'
                                }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${editIsArchived ? 'translate-x-5' : 'translate-x-0.5'
                                  }`}
                              />
                            </button>
                            <span className={`text-[11px] font-medium ${editIsArchived ? 'text-[#D94A43]' : 'text-[#999999]'}`}>
                              Hide
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 rounded-lg border border-[#e7e5e4] bg-[#fafaf9] px-3 py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <span className="block text-xs font-medium text-[#1c1917]">Stock Mode</span>
                            <p className="text-[10px] text-[#57534e]">
                              {editTrackInventory
                                ? 'Fixed count tracked in Inventory'
                                : 'Unlimited ordering without count limit'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditTrackInventory((prev) => !prev)}
                            className="relative grid grid-cols-2 items-center w-40 h-9 rounded-full bg-white p-1 border border-[#e7e5e4] cursor-pointer transition-colors flex-shrink-0"
                          >
                            <span
                              className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full transition-transform duration-300 shadow-2xs ${editTrackInventory ? 'translate-x-full bg-[#FF5200]' : 'translate-x-0 bg-emerald-600'
                                }`}
                            />
                            <span className={`relative z-10 text-center text-[11px] font-bold ${!editTrackInventory ? 'text-white' : 'text-[#57534e]'}`}>
                              Unlimited
                            </span>
                            <span className={`relative z-10 text-center text-[11px] font-bold ${editTrackInventory ? 'text-white' : 'text-[#57534e]'}`}>
                              Stock
                            </span>
                          </button>
                        </div>
                      </div>

                      <div className="pt-2 rounded-lg border border-[#e7e5e4] bg-[#fafaf9] px-3 py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <label htmlFor="editLowStockThreshold" className="block text-xs font-medium text-[#1c1917]">
                              Alert Threshold
                            </label>
                            <p className="text-[10px] text-[#57534e]">
                              Low-stock alert triggers when Stock Mode is set to Stock
                            </p>
                          </div>
                          <input
                            id="editLowStockThreshold"
                            type="number"
                            min="0"
                            value={editLowStockThreshold}
                            onChange={(e) => setEditLowStockThreshold(Math.max(0, parseInt(e.target.value || '0', 10)))}
                            className="w-20 rounded-lg border border-[#e7e5e4] bg-white px-2.5 py-1.5 font-mono text-center text-xs font-bold text-[#1c1917] focus:border-[#FF5200] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="pt-4 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                        <button
                          type="button"
                          onClick={() => setEditingItem(null)}
                          className="rounded-xl border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-gray-50 transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={savingEdit || editUploadingImage}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition"
                        >
                          {savingEdit ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Saving Changes...</span>
                            </>
                          ) : (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>Update Dish</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {editingCategory && (
              <div
                className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 admin-backdrop-enter"
                onClick={(e) => {
                  if (e.target === e.currentTarget && !savingCatEdit) setEditingCategory(null);
                }}
              >
                <div className="w-full max-w-lg rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-[#e7e5e4] space-y-4 max-h-[90dvh] overflow-y-auto admin-modal-enter">
                  <div className="flex items-center justify-between border-b border-[#e7e5e4] pb-3">
                    <h3 className="text-sm font-bold text-[#1c1917] flex items-center gap-2">
                      <Edit3 className="h-4 w-4 text-[#FF5200]" />
                      <span>Edit Category: {editingCategory.name}</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingCategory(null)}
                      className="rounded-full p-1 text-[#57534e] hover:bg-gray-100 transition"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {editCategoryError && (
                    <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#D94A43]">
                      <AlertCircle className="h-4 w-4 flex-shrink-0 text-[#D94A43] mt-0.5" />
                      <span>{editCategoryError}</span>
                    </div>
                  )}

                  <form onSubmit={handleSaveCategoryEdit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editCatName">
                        Category Name
                      </label>
                      <input
                        id="editCatName"
                        type="text"
                        required
                        value={editCatName}
                        onChange={(e) => setEditCatName(e.target.value)}
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editCatSort">
                        Sort Order
                      </label>
                      <input
                        id="editCatSort"
                        type="number"
                        value={editCatSortOrder}
                        onChange={(e) => setEditCatSortOrder(parseInt(e.target.value) || 0)}
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#1c1917] mb-1" htmlFor="editCatDesc">
                        Description
                      </label>
                      <textarea
                        id="editCatDesc"
                        rows={3}
                        value={editCatDescription}
                        onChange={(e) => setEditCatDescription(e.target.value)}
                        className="w-full rounded-xl border border-[#e7e5e4] hover:border-gray-300 bg-white px-3.5 py-2.5 text-xs text-[#1c1917] focus:border-[#FF5200] focus:outline-none focus:ring-2 focus:ring-[#FF5200]/20 transition-all"
                      />
                    </div>

                    <div className="pt-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-[#1c1917]">
                        <input
                          type="checkbox"
                          checked={editCatIsActive}
                          onChange={(e) => setEditCatIsActive(e.target.checked)}
                          className="rounded border-[#e7e5e4] text-[#FF5200] focus:ring-0"
                        />
                        <span>Category Active (visible to customers)</span>
                      </label>
                    </div>

                    <div className="rounded-xl border border-[#e7e5e4] bg-[#fafaf9] p-3 flex items-center justify-between">
                      <div>
                        <span className="block text-xs font-semibold text-[#1c1917]">Daily Stock Reset</span>
                        <span className="block text-[10px] text-[#78716c]">Wipe dish stock to 0 at 12:00 AM daily for morning replenishment</span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={editCatDailyReset}
                        onClick={() => setEditCatDailyReset(!editCatDailyReset)}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-[#FF5200] focus:ring-offset-2 ${editCatDailyReset ? 'bg-[#FF5200]' : 'bg-gray-200'
                          }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${editCatDailyReset ? 'translate-x-5' : 'translate-x-0'
                            }`}
                        />
                      </button>
                    </div>

                    <div className="pt-4 flex items-center justify-end gap-2 border-t border-[#e7e5e4]">
                      <button
                        type="button"
                        onClick={() => setEditingCategory(null)}
                        className="rounded-xl border border-[#e7e5e4] bg-white px-4 py-2 text-xs font-bold text-[#57534e] hover:bg-gray-50 transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingCatEdit}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5200] hover:bg-[#E04800] px-5 py-2 text-xs font-black text-white shadow-md shadow-[#FF5200]/20 disabled:opacity-50 transition"
                      >
                        {savingCatEdit ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Save Changes</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
    </div>
  );
}
