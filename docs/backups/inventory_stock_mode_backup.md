# Inventory Stock Mode Backup Snapshot

> Saved on `2026-12-09` before restricting `Stock Mode` (`Unlimited` / `Stock`) toggling and Unlimited-item stock editing for `staff` / non-admin users. Use this snapshot if restoring full `Stock Mode` controls to `staff` users later.

---

## 1. Frontend Backup (`admin/src/app/inventory/page.tsx`)

### Original `handleSaveInventory`

```tsx
  const handleSaveInventory = async () => {
    if (!editingItem || !session?.access_token) return;

    const resolvedAvailable =
      editTrack && editStock === 0
        ? false
        : editTrack && editingItem.stock_quantity === 0 && editStock > 0
          ? true
          : editAvailable;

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
          track_inventory: editTrack,
          is_available: resolvedAvailable,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || 'Failed to update inventory');
      }

      const finalAvailable = data.data?.is_available !== undefined ? Boolean(data.data.is_available) : resolvedAvailable;

      setItems((prev) =>
        prev.map((i) =>
          i.id === editingItem.id
            ? {
              ...i,
              stock_quantity: editStock,
              low_stock_threshold: i.low_stock_threshold,
              track_inventory: editTrack,
              is_available: finalAvailable,
              is_low_stock: editTrack && editStock <= i.low_stock_threshold,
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
```

### Original Modal `Stock Mode` Toggle UI

```tsx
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
```

---

## 2. Backend Backup (`backend/src/routes/adminInventory.ts`)

### Original `handleInventoryUpdate`

```ts
const handleInventoryUpdate = async (c: any) => {
  const adminClient = getSupabaseAdminClient(c.env);
  const user = c.get('user');
  const menuItemId = c.req.param('menuItemId');
  const payload = c.req.valid('json');

  if (!adminClient) {
    return c.json(
      { success: false, error: { code: 'DATABASE_ERROR', message: 'Database unconfigured' } },
      500
    );
  }

  const { data: item, error: fetchErr } = await adminClient
    .from('menu_items')
    .select('*')
    .eq('id', menuItemId)
    .maybeSingle();

  if (fetchErr || !item) {
    return c.json(
      { success: false, error: { code: 'ITEM_NOT_FOUND', message: 'Menu item not found' } },
      404
    );
  }

  const nextTrack = payload.track_inventory !== undefined ? payload.track_inventory : item.track_inventory;
  const nextStock = payload.stock_quantity !== undefined ? payload.stock_quantity : item.stock_quantity;
  const nextThreshold = payload.low_stock_threshold !== undefined ? payload.low_stock_threshold : item.low_stock_threshold;
  let nextAvailable = payload.is_available !== undefined ? payload.is_available : item.is_available;

  if (nextTrack && nextStock === 0) {
    nextAvailable = false;
  } else if (nextTrack && item.stock_quantity === 0 && nextStock > 0) {
    nextAvailable = true;
  }

  const qtyChange = nextStock - item.stock_quantity;

  const { data: updatedItem, error: updateErr } = await adminClient
    .from('menu_items')
    .update({
      track_inventory: nextTrack,
      stock_quantity: nextStock,
      low_stock_threshold: nextThreshold,
      is_available: nextAvailable,
      updated_at: new Date().toISOString(),
    })
    .eq('id', menuItemId)
    .select('*, categories(name)')
    .single();
```
