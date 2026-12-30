# Cafteria Design System Manifesto

> **Scope:** Unified design philosophy and 100% theme parity across Customer and Admin frontends.  
> **Rule Requirement:** Developers and automated agents **MUST** update this document or the dedicated subsystem specifications when theme tokens, color palettes, or layout principles change.

---

## 1. Unified Design Philosophy

Cafteria provides a harmonious, appetizing, and ultra-crisp campus dining experience across both the customer mobile ordering app and the staff kitchen management dashboard:

1. **The Customer Experience (`customer/`):** Fast, appetizing, warm, and optimized for one-handed mobile ordering between lectures.
2. **The Operations & Kitchen Experience (`admin/`):** Matching visual parity on a warm `#fafaf9` canvas with pure-white elevated `rounded-3xl` cards, self-hosted `DM Sans` + `Bricolage Grotesque` + `JetBrains Mono` typography, single solid food-orange accents (`#FF5200`), soft peach active highlights (`#fff1ea`), a floating pill mobile navigation dock, and instant touch-first operational controls.

| Dimension | Customer Application | Admin & Kitchen Operations |
|---|---|---|
| **Primary Theme** | Single Swiggy Food Orange (`#FF5200`) & Clean Canvas (`#fafaf9`) | Single Swiggy Food Orange (`#FF5200`) & Warm Canvas (`#fafaf9`) |
| **Primary Goal** | Minimize time to order & reduce queue stress | Maximize order throughput, inventory tracking & dispatch |
| **Primary Target** | Mobile smartphones (360px–430px) | Tablets, kitchen dispatch displays (KDS), desktop browsers |
| **Target Contrast** | WCAG AA / AAA | WCAG AAA (>= 7:1) |
| **Touch Targets** | 44px–48px | 44px–56px |
| **Attribution** | Designed and Developed by IEDC CEV | Designed and Developed by IEDC CEV |

---

## 2. Shared Foundations

### 2.1 Typography
- **Customer Application (`customer/`):** Self-hosted via `next/font/google` (offline-ready for Web, Tauri Android APK, and OTA bundles) using **Bricolage Grotesque** (`--font-display`) for headings/display figures, **DM Sans** (`--font-sans` with `tabular-nums`) for body, buttons, stock counts, and currency (`₹`), and **JetBrains Mono** (`--font-mono`) strictly for pickup tokens (`CAF-...`), payment refs, OTPs, and thermal receipts. (Alternative presets Option 1 **Plus Jakarta Sans** and Option 3 **Manrope** archived in [docs/backups/font_options_backup_2026_12_30.md](docs/backups/font_options_backup_2026_12_30.md)).
- **Admin Application (`admin/`):** Self-hosted via `next/font/google` using **Bricolage Grotesque** (`--font-display`), **DM Sans** (`--font-sans`), and **JetBrains Mono** (`--font-mono`) with `tabular-nums` alignment and slightly enlarged `16.5px` screen root scale (leaving thermal print CSS untouched).

### 2.2 Iconography
Exclusively powered by `lucide-react` across both applications:
- Stroke width: `2px` (standard) or `1.5px` for dense admin tables.
- Standard sizes: `14px` (`h-3.5 w-3.5`) for badges, `16px`–`20px` for button actions, `24px` for headers.

### 2.3 Micro-Animations & Responsiveness
- Transitions are snappy: `duration-150 ease-out`.
- No sluggish or heavy layout shifts.
- All interactive elements must provide immediate active press feedback (`active:scale-95`).

---

## 3. Subsystem References

- **Unified Warm Canteen Theme & College Shop UI:**
  - **Color Palette & Accents:** Single solid Swiggy-inspired food-orange theme (`#FF5200`, hover `#E04800`, tint `#fff1ea`) replacing multi-stop orange gradients across headers, cards, controls, CTAs, loading screen, and native Android system bars, paired with neutral stone text tokens (`stone-900`, `stone-600`, `stone-400`).
  - **Dark Mode & Glassmorphic Engine:** Tailwind `class` dark mode with obsidian glass surfaces (`#0b0c0e` base, `#121316` surface, `#1a1b24` elevated, border `#22242e`, `.glass-surface` with `backdrop-blur-xl`).
  - **Dynamic Theme Icons & Logos:** Desktop Navbar and Footer utilize `logo title.svg`. Theme icon dynamically renders `cafe ico 1.png` on light surfaces and `cafe ico 2.png` on dark surfaces.
  - **Mobile Shell (`md:hidden`) & Loading Splash:**
    - Solid Food-Orange Loading Splash (`bg-[#FF5200] dark:bg-[#E04800]`): Centered layered porcelain plate (`Ellipse 229` rim circle over recessed `Ellipse 230` inner-shadow well) encircled by a soft-shadowed, smoothly rotating white spoon-and-fork ring (`Path 0` `.animate-plate-orbit`, 2s continuous clockwise revolution), unified cleanly across mobile and web loading boundaries.
    - Sticky Mobile Header & Category Rail (`md:hidden`): Solid `#FF5200` `rounded-b-[2rem]` header paired with `.pt-tauri-compact` / `.pt-tauri-header` dynamic `WindowInsets` clearance (Tauri Android only; `0px` on web/PWA) and a pinned horizontal circular Category Rail (`sticky top-0 z-30`) locking top navigation until the dish lists below.
    - Circular Dish Action Controls (`DishCartControl` + `DishDetailSheet`): Enlarged right-aligned `rounded-full` icon-only `#FF5200` `+` buttons transitioning smoothly into `rounded-full` `- qty +` steppers (`bg-white/10 backdrop-blur-md` 10% white glassmorphism on dark photo overlays) across Home, Menu, and Search results, plus card-tap dish detail sheet.
    - Popular 2×2 Showcase & Category-Grouped Dish Lists (`customer/src/app/page.tsx` & `customer/src/app/menu/page.tsx`): Top 4 in-stock popular dishes arranged in a clean 2×2 grid (`grid-cols-2 lg:grid-cols-4`, compact `h-48 sm:h-56` full-bleed dark-scrim cards, no horizontal overflow), followed on Home by clean category sections (heading + `"See all →"` when exceeding 6 items, without status dots) and on Menu by a single unified `rounded-[24px]` divided list sorted by user preference (order history & item taps first), featuring `h-14 w-14` thumbnails (warm `#f4ece6` + `/logo/logo_clr.svg` fallback), `₹price · N left`, right-aligned `+` circle, white/black top Wallet & Orders header pills in light mode, and slightly enlarged `17px` root screen typography.
    - Exclusive Deals: Vibrant circular offer badges.
    - Floating Pill Mobile Bottom Dock (`rounded-full`): Fixed 4-tab floating glass dock (`Home`, `Menu`, `Cart`, `Profile`) with trailing-slash-safe path matching, GPU-accelerated sliding orange pill highlight (`bg-[#FF5200]/15 dark:bg-[#FF5200]/20 border-[#FF5200]/25`), `[@media(hover:hover)]` hover tint, safe-area-bottom padding, and live cart badge counter.
    - Floating Cart & Checkout Pill Bar (`FloatingCartBar.tsx` + `.floating-cart-bottom`): Unified `rounded-full` bottom action bar (`Total` / reservation timer + full-pill orange `View Cart` / `Checkout` CTA) pinned cleanly above `MobileBottomNav` on Home, Menu, and Cart (and bottom-aligned on `/checkout`). Scroll padding expanded to `pb-44`.
  - **PC Desktop Layout (`hidden md:block`):**
    - Clean Unified Navbar (`Navbar.tsx`): Header across all desktop pages with `logo title.svg`, dynamic theme icon, `rounded-full` primary navigation links (`Home`, `Menu`, `Cart` with active highlighting), rounded Cart pill button with item count badge, and User Profile with preset avatar / Login button.
  - **Menu, Cart, Checkout & Wallet Column Layout:**
    - Grouped Cart/Checkout Reservation Card (`"Held for you, then released"` timer header, thumbnail + price + low-stock divider rows, soft-peach `rounded-full` `- qty +` steppers), standalone `+ Add more dishes` pill link, and sticky bottom `Total` + primary CTA pill dock (`MobileBottomNav` suppressed on `/checkout`).
    - Streamlined Wallet layout (`wallet/page.tsx`): burnt-orange back-button header (`Wallet` / `Pay for orders without cash`), stacked `Available balance` card, centered `Show this to add money` QR card, and `Recharge a friend` pill button.
  - **Post-Payment, Receipts & Pickup:**
    - High-contrast SVG QR collection pass displayed prominently at the TOP.
    - Itemized ordered dishes breakdown and paid total displayed directly BELOW the QR code.
    - Strict No-Refund & No-Cancellation Policy disclosed prominently across checkout, order tracking, and printable receipts.
  - **Profile & Settings Experience:**
    - 5 local preset avatars (`/avatars/avatar-X.svg`) replacing file uploads.
    - User classification role prominently displayed beneath name.
    - 3-Way Appearance Switcher (`Device`, `Dark`, `Light`) defaulting to `Light` with optional OS `Device` media query tracking.
    - Modal popup card for password changes.
    - Prominent red Sign Out button positioned at the bottom.
  - **Upgraded Campus Footer (`hidden md:block`):**
    - Visible on desktop and tablet views with `logo title.svg`, operating hours (8:00 AM – 7:00 PM), collection desk details, No-Refund Policy notice, and links to Privacy Policy (`/privacy`), Terms & Conditions (`/terms`), and Payment FAQs (`/payment-faq`).

For full color scales, component anatomy, layout grids, and interactive states:

- **Customer Design System Specification:** [docs/design_customer.md](docs/design_customer.md)
  - Color Tokens (`brand-50` to `brand-900`)
  - Veg / Non-Veg dietary badges
  - Menu cards & slot filters
  - Sticky bottom cart bar & checkout drawers
  - Order token cards

- **Admin & KDS Design System Specification:** [docs/design_admin.md](docs/design_admin.md)
  - Warm Canvas (`#fafaf9`) & Elevated White `rounded-3xl` Cards (`#FFFFFF`) with Single Swiggy Food Orange (`#FF5200` / hover `#E04800`) accents and Soft Peach (`#fff1ea`) active highlights
  - Dual-Mode Responsive Navigation (`AdminSidebar.tsx`) & Skeleton Transitions (`AdminPageSkeleton.tsx`):
    - Desktop (`md:` and above): Compact scrollable left-side vertical rail (`hidden md:flex md:w-20`) with role-gated navigation icons inside circular `rounded-full` buttons, a GPU-accelerated vertical sliding pill indicator (`bg-[#FF5200]/15 border-[#FF5200]/25 transition-transform duration-300 ease-out`) and active `scale-110` icon animations matching Customer's dock, plus circular bottom Sign Out (hidden for `staff`; `printer` scoped to `Printer` & `Printer Settings`).
    - Mobile (`< md`): Floating pill glass dock (`fixed bottom-3 left-3 right-3 rounded-full bg-white/95 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.12)]`) with the same sliding `#FF5200/15` rounded-full pill backdrop, `scale-110` active icon transition, `pb-28` scroll clearance, and horizontal overflow fallback for roles with 6+ links (e.g., `developer`). Pill-suited action buttons across Admin pages also use `rounded-full` styling.
    - Internal routes preserve the sidebar shell with structured `.admin-skeleton` placeholders and GPU-composited `.admin-page-enter` / `.admin-modal-enter` micro-animations instead of full-screen blocking splash transitions.
  - Inventory clickable full-bleed photo cards (`image_url` background with dark scrim) showing read-only **Mode: Stock** / **Mode: Unlimited** tags, enlarged full-width `h-12 sm:h-14` Stock Quantity adjusters, and slidable **Item Availability** (`Available`/`Not Available`) switches (while **Unlimited**/**Stock** mode switching lives on Menu Management cards, rows, and item modals)
  - GPay-style continuous optical camera QR scanner (`/scan`, `/staff`) with modal invalid QR popup and `Order Completed` / `Expired` states
  - Order State Machine badges (`ORDER_PLACED`, `READY_TO_PICK`, `COLLECTED`, Pay Later Due)
  - Hardware Thermal Printer Kiosk (`/printer`) & Printer/Scanner Auto-Detection Settings (`/printer/settings`) formatted for `80mm` thermal rolls with selectable Direct USB/Serial vs OS System Spooler dispatch (without terminal sound feedback)

---

## 4. Subsystem Design Guidelines

### 4.1 Testing Wallet & Demo Credit Notices [DEPRECATED & PURGED IN PHASE 5]
> **Deprecation Notice:** The testing wallet subsystem was permanently retired and purged from the database and frontends in Phase 5 via migrations `0011_remove_wallet.sql` / `20261124000002_remove_wallet.sql`. It is superseded by **Razorpay Standard Checkout** (for students and general diners) and **Faculty Pay Later** (for verified teachers).
- Historical context: Amber/Yellow badges (`bg-amber-500/10 text-amber-500`) and `"Testing Wallet — Demo Credits Only. No Real Money"` disclaimer notices previously identified simulated credits.

### 4.2 High-Contrast QR Code Pass & Verification
- **Token Format:** Unified with order identifier (`CAF-YYMMDD-XXXX`), displayed in bold monospace font (`font-mono text-lg font-bold`).
- **QR SVG Rendering:** Pure SVG client rendering (`qrcode` library) with dark module contrast (`#0f172a` or `#000000`) on high-contrast white card container with rounded corners and `p-4` padding, optimized for handheld optical camera recognition.
- **Scanner Viewfinder:** Responsive video viewport with optical scan guide overlay and instant manual token input fallback.
- **Service Day Cutoff:** Enforces configurable QR expiration policy (default 10:00 PM IST daily service cutoff, customizable from the Developer Console), after which uncollected orders display expired badges and reject verification.

### 4.3 Printable Receipts (`@media print`)
- **Monochrome & High Contrast:** Pure black-on-white typography (`#000000` text on `#ffffff` background) designed for standard `80mm` POS thermal roll printers (`576px` 203-DPI printhead width).
- **CSS Print Media Queries:** Strict `@media print` and top-level `@page` rules hiding headers, footers, breadcrumbs, action buttons, and navigation elements (`print:hidden`), setting `@page { size: 80mm auto; margin: 0mm; }`, constraining `html, body` to `width: 80mm` flush top-left (`margin: 0 !important; padding: 0 !important;`), fitting receipt containers within `74mm`, and appending `12mm` bottom padding (`pb-[12mm]`) so content cuts cleanly right after the footer.

### 4.4 Canonical Order Lifecycles & Collection UX
- **Canonical Stages:**
  - `ORDER_PLACED`: Amber status badge (`bg-amber-100 text-amber-800`), active waiting state.
  - `COLLECTED`: Neutral slate badge (`bg-stone-100 text-stone-700`), permanently fulfilled and expired QR state.
  - `CANCELLED`: Rose status badge (`bg-rose-100 text-rose-700`), uncollected order cancelled by Admin/Developer with full refund credited to student's Cafeteria Wallet.
- **Scanner Pre-flight Safety UX:**
  - Scanning a QR code displays full customer details and order item checklist without mutating state.
  - If scanned in `ORDER_PLACED`, displays active order checklist with 1-click `"Dispatch Meal (Mark as Collected)"` action.
  - If scanned in `COLLECTED`, displays a permanent notice: `"Order already collected"` with collection timestamp and action buttons disabled.
- **Customer QR Invalidation:**
  - When in `COLLECTED` stage, customer tracking and receipt pages replace the scannable SVG QR code with an `"Order Already Collected"` badge to prevent confusion or double pickup attempts.
- **Zero Cancellation Policy:**
  - Student self-cancellation remains disabled. Uncollected paid orders cancelled by Admin/Developer automatically refund back into the student's closed-loop Cafeteria Wallet (`CANCELLED` / `refunded`), while Customer & Admin Wallet Recharge transactions use popup confirmation modals.

### 4.5 Obsidian Admin Dashboard & Faculty Pay Later
- **Obsidian Dark Surface Tokens:** Deep black base (`#0d0e12`), dark card surfaces (`#16171d`), high border radius (`rounded-3xl`), and ultra-subtle borders (`border-white/[0.04]`).
- **Slim Icon Sidebar:** Minimal vertical rail (`w-20 lg:w-24`) with warm orange pill badge (`#F47721`) for active destination.
- **Velocity Wave Chart:** Dynamic SVG spline area chart with timeframe switcher (`Daily`, `Weekly`, `Monthly`).
- **Faculty Pay Later Benefit:**
  - Reserved exclusively for verified faculty and staff accounts (`account_type = 'staff_t'`).
  - Generates instant scannable QR ticket while setting `payment_status = 'unpaid'` and `payment_method = 'pay_later'`.
  - Surfaces current outstanding balance in customer checkout and profile.
  - Real-time Pay Later settlement logging and dues indicator on dashboard.

### 4.6 Phase 5 Design Upgrades: Razorpay Checkout, 5-Tier Roles, Settings & Developer Console
- **Razorpay Standard Checkout:** Responsive popup modal integration via Razorpay SDK with INR integer paise calculations. Seamless error recovery and instant verification redirect.
- **Circular Preset Profile Avatar:** Circular avatar display with edit badge opening the 5-option preset campus SVG picker (`/avatars/avatar-1.svg` through `avatar-5.svg`) persisted via `avatar_key`.
- **Customer Settings Page (`/settings`):** Clean stone-900 typography, light/dark card layout with Back button, Appearance 3-way switcher (`Device`, `Dark`, `Light`), Account Security (Password change modal, Google Link/Unlink, Sign out), and Account Information (Email, Role).
- **Admin 5-Tier Role Badges:** Color-coded role pills:
  - Developer: Purple/Indigo pill (`bg-purple-500/15 border-purple-500/30 text-purple-300`)
  - Admin: Rose/Pink pill (`bg-pink-500/15 border-pink-500/30 text-pink-300`)
  - Retail -> **Recharge**: Amber pill (`bg-amber-50 border-amber-200 text-amber-700`) for wallet counter operators (`recharge`)
  - Staff: Emerald pill (`bg-emerald-500/15 border-emerald-500/30 text-emerald-300`)
  - Printer: Cyan/Blue pill (`bg-cyan-500/15 border-cyan-500/30 text-cyan-300`)
- **Developer Console (`/developer`):** Obsidian dark system telemetry cards, user role assignment dropdowns, SMTP mailer verification tester, and diagnostic metrics.
- **Excel Report Export UI:** Quick-action `.xlsx` download button with loading spinner positioned alongside financial velocity chart filters.

### 4.7 Support Ticket System UI (Phase 5.1)
- **Customer Inquiry Desk (`customer/src/app/support/page.tsx`):**
  - Category pill selector (`general`, `order_issue`, `payment`, `food_quality`, `feedback`, `suggestion`, `other`).
  - Priority indicators (`low`, `medium`, `high`, `urgent`).
  - Auto-generated alphanumeric ticket tracking identifiers (`TICK-YYYYMMDD-XXXX`).
  - Ticket history drawer with real-time status pill badges (`open`, `in_progress`, `resolved`, `closed`).
- **Admin Support Desk (`admin/src/app/support/page.tsx`):**
  - High-density support queue table with category filter tabs and search.
  - Interactive status changer (`open` -> `in_progress` -> `resolved` -> `closed`).
  - Inline response modal dispatching transactional notification emails to the student or faculty member via the raw socket SMTP mailer.

### 4.8 Admin Open/Closed Sliding Switcher & Customer Closed Portal
- **Admin Sliding Switcher (`admin/src/app/page.tsx`):**
  - Tactile physical-switch appearance replacing standard search button in dashboard header.
  - Active Green pill (`bg-emerald-500` / `border-emerald-600`) with `"CANTEEN OPEN"` and radiant pulse dot (`animate-pulse`) when accepting orders.
  - Urgent Red pill (`bg-rose-500` / `border-rose-600`) with `"CANTEEN CLOSED"` and moon icon (`Moon`) when closed.
  - Smooth 200ms spring-glide circular knob (`w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200`) sliding left/right based on status.
  - Instant optimistic client feedback paired with live `PATCH /api/v1/admin/store-status` synchronization.
- **Customer "We Are Closed" Portal (`customer/src/components/CanteenClosedView.tsx` & `/closed`):**
  - Full-screen distraction-free blocking modal/view rendering whenever canteen status is closed.
  - Soft warm surface canvas (`bg-[#fafaf9]` / `dark:bg-[#0d0e12]`) with blurred glow accents and frosted card container.
  - Prominent `/logo/logo_clr.svg` badge, `"CAFETERIA CEV"` header, and high-contrast `"We Are Closed"` heading.
  - Operating Hours schedule box displaying `Monday – Friday: 9:00 AM – 4:00 PM`, `Break Time(Closed): 2:00 PM - 2:30 PM`, and `Saturday(Special Class): 9:00 AM - 4:00 PM`.
- **Interactive `"Check If Open"` orange gradient button with rotating spinner indicator.**
  - Suppresses `MobileBottomNav` and guards all ordering paths (`/`, `/menu`, `/cart`, `/checkout`, `/orders`) while preserving access to legal terms, privacy policies, and authentication pages.

### 4.9 Profile Spending Analytics, Customer Notifications & Square Scanner Viewports
- **Customer Monthly Spending Chart (`customer/src/components/MonthlySpendingChart.tsx`):** Responsive column comparison chart (`6M` / `12M` switcher) plotting monthly IST cafeteria totals with online vs Faculty Pay Later breakdown, hover tooltips, and prior-month delta comparisons.
- **Customer Notification Bell & Inbox (`customer/src/components/NotificationBell.tsx`):** Header bell with unread badge, animated slide-over inbox drawer, in-app toast banner, and native Android tray bridge (`NotificationBridge`) filtered dynamically by Developer settings.
- **Admin Square Camera Scanner (`admin/src/app/scan/page.tsx`, `admin/src/app/staff/page.tsx`):** `aspect-square` scanner preview containers on both Dedicated Scan and Staff Dashboard for natural mobile & desktop camera framing.
- **Developer Notifications & Payments Telemetry (`admin/src/components/DeveloperNotificationsTab.tsx`, `admin/src/app/developer/page.tsx`):** Pure white & `#F47721` toggle switches controlling customer notification categories, poll interval, and live announcements alongside searchable Gateway, DB, and Webhook event payment tables.

---

## 5. Subsystem Behavioral Guides

- [docs/order-lifecycle.md](docs/order-lifecycle.md): Strict 3-stage order lifecycle (`ORDER_PLACED` -> `READY_TO_PICK` -> `COLLECTED`), QR invalidation, atomic collection, and 5-step verification guide.
- [docs/orders.md](docs/orders.md): Order status progression, token format (`#CAF-YYMMDD-XXXX`), and concurrency locking.
- [docs/inventory.md](docs/inventory.md): Stock tracking, threshold warning states, and cancellation restoration rules.
- [docs/cart-and-checkout.md](docs/cart-and-checkout.md): Shopping cart persistence, review flow, and unpaid development state.
- [docs/testing-wallet.md](docs/testing-wallet.md): Non-monetary testing wallet, integer paise, auditable transaction ledger, and admin adjustments.
- [docs/qr-verification.md](docs/qr-verification.md): QR verification tokens, camera scanner, counter collection state transitions, and printable receipts.
