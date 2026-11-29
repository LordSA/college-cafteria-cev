# Cart & Checkout Specification — Cafteria Platform

> **Status:** Phase 5.1 Live  
> **Scope:** 5-Minute Stock-Locked Cart Persistence, Server-Side Authoritative Pricing, Razorpay Standard Checkout & Faculty Pay Later.

---

## 1. Client-Side Cart Persistence

The shopping cart is managed via `customer/src/context/CartContext.tsx` and persisted in browser `localStorage` under `cafteria_customer_cart`.

### Cart Item Shape:
```typescript
export interface CartItem {
  id: string;             // Menu Item UUID
  name: string;           // Display Name
  price: number;          // Price in paise
  image_url: string | null;
  category_name?: string;
  quantity: number;       // Integer 1–50
}
```

### Safety Controls:
- **Quantity Caps:** Minimum 1, maximum 50 per individual dish to prevent accidental overflow.
- **Availability Guard:** Adding items to the cart is only permitted for dishes with `is_available = true`.
- **Dynamic Updates:** Modifying quantities to `0` removes the item from the cart.
- **Sticky Floating Bar:** When `itemCount > 0`, a mobile-optimized floating bar at the bottom of the screen displays total items, rupee amount, and a direct link to `/cart`.

---

## 2. Server-Authoritative Price & Inventory Validation

The client-side cart is never treated as a trusted boundary:
1. When the customer proceeds to `/checkout`, the page fetches the latest catalog from `GET /api/v1/menu`.
2. Any items that have been disabled, 86'd, or archived since being added to the cart are highlighted with warnings.
3. Upon submitting `POST /api/v1/orders`:
   - The payload sends **only** `menu_item_id` and `quantity`.
   - The server completely ignores client prices and subtotals.
   - The server queries `public.menu_items`, verifies `is_available = true`, checks stock, and computes line totals and grand totals using server integer prices in paise.

---

## 3. Order Placement Flow

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Student / Staff
    participant Web as Customer Next.js App
    participant API as Hono REST API (Worker)
    participant DB as PostgreSQL (Supabase)

    Customer->>Web: Adds dishes to cart & clicks "Proceed to Order"
    Web->>API: GET /api/v1/menu (Verify live availability)
    API-->>Web: Active catalog & prices
    Web->>Customer: Displays itemized review & total ₹
    Customer->>Web: Clicks "Confirm & Place Order"
    Web->>API: POST /api/v1/orders (Bearer token, items, idempotency_key)
    API->>DB: CALL place_order() [FOR UPDATE row lock, stock check & deduction]
    DB-->>API: Created order ID & server-calculated total
    API-->>Web: HTTP 201 Created { success: true, data: order }
    Web->>Web: Clears localStorage cart
    Web->>Customer: Redirects to /orders/track/?id=... (Live tracking)
```

---

## 4. Live Phase 5.1 Payment Channels

| Feature | Student & Guest Diners | Approved Faculty (`staff_t`) |
|---|---|---|
| Order Stage on Placement | `ORDER_PLACED` after payment verification | `ORDER_PLACED` immediately (or upon online pay) |
| Supported Payment Methods | Razorpay Standard Checkout (INR paise) | Razorpay Standard Checkout or **Faculty Pay Later** |
| Pay at Counter (`counter_cash`) | Removed from Customer UI | Removed from Customer UI |
| Stock Reservation | 5-minute atomic `cart_item_locks` | 5-minute atomic `cart_item_locks` |
| QR Token Generation | Unified `order_number` (`CAF-YYMMDD-XXXX`) on `verify-payment` | Unified `order_number` generated immediately |
