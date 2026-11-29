# Customer App Design System — Cafteria

> **Audience:** Students, Faculty, and Campus Visitors  
> **Target Devices:** Mobile-First (Smartphones 360px–430px) with responsive desktop portal  
> **Personality:** Fast, Appetizing, Warm, Intuitive, Glassmorphic (Light & Dark Modes)  
> **Framework:** Next.js 16.4.6 (Static Export), Tailwind CSS 3.4, Lucide React

---

## 1. Visual Identity & Color Tokens

The Customer interface combines warm culinary coral/orange gradients with clean light stone surfaces and an obsidian glassmorphic dark mode (`ThemeProvider`: `device` | `dark` | `light`).

### 1.1 Brand Palette & Theme Surfaces
| Token / Surface | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| **Primary Accent** | `#ff5e3a` | `#ff5e3a` | Active pills, CTAs, icons, price emphasis |
| **Header Gradient** | `from-[#ff5e3a] via-[#ff7043] to-[#ffa040]` | `dark:bg-[#121316]/95` / warm gradient | Curved mobile headers (`rounded-b-[2.5rem]`) & banners |
| **Action Gradient** | `from-[#ff4b4b] to-[#ff7844]` | `from-[#ff4b4b] to-[#ff7844]` | Checkout buttons, "+" steppers |
| **Page Canvas** | `#fafaf9` | `#0d0e12` | Root viewport canvas |
| **Card / Glass Surface** | `bg-white` (`border-stone-200`) | `bg-[#161820]` / `#161822` (`border-white/10`) | Product cards, cart rows, `.glass-surface` |

### 1.3 Semantic & Dietary Status Colors
- **Veg (Vegetarian):** Emerald green (`#10b981`), `border-emerald-600`, with a green dot inside a square frame.
- **Non-Veg:** Crimson red (`#ef4444`), `border-red-600`, with a red triangle/dot inside a square frame.
- **Egg / Eggetarian:** Amber (`#f59e0b`), `border-amber-600`.
- **Special / Chef Pick:** Violet / Indigo badge (`bg-indigo-50 text-indigo-700`).
- **Low Stock (< 5 left):** Flame orange pill (`bg-orange-100 text-orange-800`).
- **Sold Out:** Stone / Gray muted badge (`bg-stone-200 text-stone-600`).

---

## 2. Typography Hierarchy

Using modern sans-serif typography (`Inter` / system-ui default):

| Level | Size / Weight | Line Height | Application |
|---|---|---|---|
| **Display / Hero** | `text-3xl` to `text-5xl` font-extrabold | Tight | Welcome banner, hero headline |
| **Section Title** | `text-xl` to `text-2xl` font-bold | Snug | Category headlines ("Breakfast Specials") |
| **Item Title** | `text-base` font-semibold | Snug | Food item names ("Masala Dosa") |
| **Price Tag** | `text-base` font-bold | None | Item pricing (`₹60.00`) |
| **Body / Description** | `text-sm` font-normal | Relaxed | Item ingredients, canteen policy notes |
| **Metadata / Badges** | `text-xs` font-semibold | Normal | Preparation time ("10 mins"), Diet tags |
| **Micro Caption** | `text-[10px]` font-medium | Tight | Disclaimer, token disclaimer, footer |

---

## 3. Layout, Spacing & Mobile Touch Targets

### 3.1 Mobile-First Philosophy
Because over 85% of campus orders originate from student smartphones while walking between classrooms:
- **Minimum Touch Target:** All interactive controls (buttons, add/remove steppers, category pills) must measure at least **44x44px** (preferably 48x48px).
- **One-Thumb Reachability:** Essential actions (Floating Cart bar, Checkout CTA, Category switcher) are pinned to the bottom or easily reachable in the thumb zone.
- **Container Constrain:** Max width on desktop is capped at `max-w-6xl` (`1152px`) or centered single column `max-w-md` (`448px`) for checkout steps.

### 3.2 Spacing Grid
- Standard spacing unit is 4px (Tailwind scale: `p-2` = 8px, `p-4` = 16px, `p-6` = 24px).
- Card gutter: `gap-4` on mobile, `gap-6` on tablet/desktop.

---

## 4. Key Component Specifications

### 4.1 Desktop Navbar & Mobile Bottom Dock
- **Desktop (`Navbar.tsx`):** `hidden md:block` sticky orange bar (`bg-[#ff5e3a] dark:bg-[#121316]/95`) with `logo title.svg`, `rounded-full` nav links (**Home**, **Menu**, **Cart**), rounded Cart pill button with active highlight ring and item badge, and profile avatar pill.
- **Mobile Bottom Dock (`MobileBottomNav.tsx`):** `md:hidden` floating `rounded-full` frosted glass bar over a 4-column grid (**Home**, **Menu**, **Cart**, **Profile**) with a GPU-accelerated `translateX` sliding `rounded-full` active indicator (`bg-[#ff5e3a]/15 dark:bg-[#ff5e3a]/20 border-[#ff5e3a]/25`), trailing-slash-safe route matching (`trailingSlash: true`), `[@media(hover:hover)]` hover tint, and cart count badge.

### 4.4 Floating Cart Bar & Closed Mode
- **Floating Cart Bar (`.floating-cart-bottom`):** Pinned at `calc(7rem + max(0.75rem, env(safe-area-inset-bottom, 0px)))` on mobile (falling back to `1.5rem` on `md:`), keeping clean clearance above `MobileBottomNav`.
- **Canteen Closed Portal (`CanteenClosedView.tsx`):** Displays `/logo/logo_clr.svg`, `CAFETERIA CEV`, `We Are Closed`, operating hours (`Mon–Fri 9:00 AM–4:00 PM`, `Break Time 2:00 PM–2:30 PM`, `Saturday 9:00 AM–4:00 PM`), and the `"Check If Open"` refresh button while suppressing `MobileBottomNav`.

### 4.5 Order Status Tracker & 3-Inch Receipts
- **2-Stage Progress:** `1. Order Placed` -> `2. Collected` (`ORDER_PLACED` -> `COLLECTED`) with SVG QR code unified to `order_number` (`CAF-YYMMDD-XXXX`) and dynamic QR expiration banners synced from `/api/v1/store-status`.
- **3-Inch Print Receipts (`/orders/receipt`):** `@page { size: 76.2mm auto; margin: 2mm; }` monospace thermal print framing.

---

## 5. Accessibility & Motion Rules

- **Contrast:** All text meets WCAG AA standards (minimum 4.5:1 against background).
- **Reduced Motion:** Respects `prefers-reduced-motion` for transitions.
- **Haptic/Visual Feedback:** Active button press transitions (`active:scale-95 transition-transform duration-100`).
