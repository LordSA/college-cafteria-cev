# Project Memory — Cafteria Platform

> **Status:** Phase 5.1 Production Hardened (Payments, 5-Tier Roles, Staff/Printer Portals, Unified Order IDs, Configurable QR Expiry, Support Desk & SMTP Mailer)  
> **Last Updated:** 2026-11-30  
> **Rule Requirement:** Developers and automated agents **MUST** read this document before making any changes and update it whenever files, schemas, endpoints, or conventions change.

---

## 1. System Overview

Cafteria is a full-stack digital canteen ordering and management platform purpose-built for college campuses. It enables students and faculty to browse daily menu items, order meals ahead, pay digitally via Razorpay Standard Checkout or Faculty Pay Later, and pick up without physical queueing, while providing canteen staff with real-time kitchen operations, inventory controls, and auditable Excel reporting.

### Architectural Structure
The repository contains **three completely decoupled, independent applications** without monorepo workspace baggage:

```
college-canteen-cev/
├── customer/                 # Port 3000: Next.js 16 App Router (Customer Ordering Web App)
├── admin/                    # Port 3001: Next.js 16 App Router (Staff & Kitchen Management)
├── backend/                  # Port 8787: Hono REST API on Cloudflare Workers
├── docs/                     # Technical specifications, design systems & rules
├── supabase/migrations/      # Supabase CLI-compatible SQL migration files
├── AGENTS.md                 # Strict operating rules for automated agents & developers
├── CODE_OF_CONDUCT.md        # Collaborator and repository conduct standards
├── CONTRIBUTING.md           # Contribution guidelines, developer attribution & proprietary notice
├── LICENSE                   # Proprietary License — All Rights Reserved (Copyright © 2026 Shibili Aman TK)
├── SECURITY.md               # Security architecture & responsible vulnerability disclosure policy
├── design.md                 # Unified design system index & cross-app guidelines
├── changelogs.md             # Chronological record of codebase modifications
├── project_memory.md         # Persistent system memory & file/function register
└── README.md                 # Standard project overview, features, roles & contributors
```

---

## 2. Application Architecture & File Register

### 2.1 Customer Application (`customer/`)
* **Role:** Student and faculty ordering portal.
* **Stack:** Next.js 16.4.6 (App Router), React 19, TypeScript (Strict), Tailwind CSS, Lucide React, `@supabase/supabase-js`, `qrcode`.
* **Target:** Cloudflare Pages (Static export via `output: 'export'`).
* **Dev Port:** `3000` (`http://localhost:3000`).
* **Environment:** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`. (Razorpay key is delivered dynamically by backend API responses).
* **Key Files:**
  - `src/lib/siteConfig.ts`: Canonical `SITE_URL`, Google Search Console verification token (`GOOGLE_SITE_VERIFICATION`), and `createPublicPageMetadata` helper for SEO sub-pages.
  - `src/app/robots.ts`: Static export crawler rules (`export const dynamic = 'force-static'`) using default-deny (`Disallow: /`) with strict allowlist for `/$`, `/privacy`, `/terms`, `/payment-faq`, `/support`, `/_next/static/`, and branding/sitemap/manifest assets.
  - `src/app/sitemap.ts`: Static `sitemap.xml` generator indexing strictly the public routes (`/`, `/payment-faq/`, `/support/`, `/terms/`, `/privacy/`).
  - `src/app/manifest.ts`: Static PWA web app manifest (`manifest.webmanifest`) defining app branding, theme color (`#ff5e3a`), and SVG/PNG icons.
  - `src/app/layout.tsx`: Root HTML shell with `ThemeProvider`, `StoreStatusProvider`, `AuthProvider`, `CartProvider`, `StoreStatusGuard`, and `MobileBottomNav` wrappers, plus Google site verification (`metadata.verification.google`), canonical URL, `robots` directive, `manifest`, icons, OpenGraph, Twitter card metadata (`banner.png`), and JSON-LD `WebSite` + `CafeOrCoffeeShop` structured data.
  - `src/app/download/page.tsx` & `src/app/download/layout.tsx`: Dedicated customer app installation hub featuring OS auto-detection (highlighting Android APK, iOS Safari PWA Home Screen 2-step guide modal with non-Safari in-app browser detection, and Desktop multi-column + `QRCodeSvg` view), live APK release config fetched from `GET /api/v1/store-status/download-config` (latest release version/stability/size/notes, expandable older builds list, unknown-apps allow prompt note), and Google Play Store / Apple App Store badges (redirecting when configured or showing muted Coming Soon / Unavailable toast when blank).
  - `src/app/privacy/layout.tsx`, `src/app/terms/layout.tsx`, `src/app/payment-faq/layout.tsx`, `src/app/support/layout.tsx`, `src/app/download/layout.tsx`: Route-level SEO metadata layouts providing per-page titles, descriptions, canonicals, and OpenGraph cards for public indexed routes.
  - `src/context/ThemeContext.tsx`: Client-side theme provider supporting 3 modes (`device` | `dark` | `light`), live OS media query tracking (`prefers-color-scheme: dark`), and local storage persistence.
  - `src/app/globals.css`: Base Tailwind directives, `.dark` color variables, glassmorphic surfaces (`.glass-surface`), safe-area positioning (`.safe-area-bottom`), responsive elevated cart bar positioning (`.floating-cart-bottom`), and custom scrollbar resets.
  - `src/components/WelcomeLanding.tsx`: Welcome splash screen for unauthenticated users featuring hero visual, "Welcome to Cafeteria CEV", "Start with email", Google OAuth button, and "Sign In" link.
  - `src/app/page.tsx`: Unified campus dining portal featuring auth gate displaying `WelcomeLanding` to guests, warm coral/orange gradient theme with dark mode glassmorphic styling, mobile category filter modal (`SlidersHorizontal` trigger with active filter indicator), clearable search bar with `X` button, real-time dedicated Search Results list view (bypassing static rails and displaying matching item count, dish details, and add-to-cart steppers in a clean list), interactive category rail, "Hot Products", elevated floating bottom cart checkout bar (`.floating-cart-bottom` preventing `MobileBottomNav` overlap), and generous scroll padding (`pb-44`).
  - `src/app/privacy/page.tsx`: Privacy Policy page detailing campus data handling, profile safety, payment processing, and RLS data security.
  - `src/app/terms/page.tsx`: Terms & Conditions page specifying college canteen operating rules, Counter #1 collection, payment policies, and strict No-Refund & No-Cancellation policy.
  - `src/app/payment-faq/page.tsx`: Payment FAQs page with interactive accordion covering Razorpay payments, Counter #1 pickups, strict No-Refund policy, faculty pay later, and QR pass security. Pay at Counter removed.
  - `src/components/MobileBottomNav.tsx`: Persistent floating pill dock navigation (`md:hidden`, `rounded-full`, `backdrop-blur-xl`) with 4 destinations (`Home`, `Menu`, `Cart`, `Profile`), trailing-slash-safe active route normalization, GPU-accelerated `rounded-full` horizontal sliding active indicator (`bg-[#ff5e3a]/15 dark:bg-[#ff5e3a]/20 border-[#ff5e3a]/25`), `[@media(hover:hover)]` pointer hover tint, and live cart count badge. Hidden on auth pages, closed mode, and for unauthenticated guests.
  - `src/components/SidebarDrawer.tsx`: Slide-over drawer with user profile, dynamic theme icon (`cafe ico 1.png` / `cafe ico 2.png`), quick navigation links, dining hours, and auth actions.
  - `src/components/Navbar.tsx`: Desktop PC navigation header (`hidden md:block`) with `logo title.svg`, dynamic theme icon, `rounded-full` `Home`, `Menu`, and `Cart` navigation links with active highlight state on `/cart`, cart pill button with item count badge, and user profile avatar / Login button. (Re-exported via `Header.tsx` as `Header`).
  - `src/components/Header.tsx`: Re-exports `Navbar as Header` for backward compatibility.
  - `src/components/Footer.tsx`: Modern campus canteen footer with `logo title.svg`, dark mode glassmorphic styling, and No-Refund policy statement.
  - `src/app/login/page.tsx`: Redesigned minimalist sign-in page with email, password with show/hide eye toggle, orange pill button, and "Continue with Google" OAuth.
  - `src/app/signup/page.tsx`: Minimalist registration page creating default Student accounts. (Teacher management is handled directly by administrators in the Admin portal).
  - `src/app/verify-email/page.tsx`: 6-digit OTP verification page with resend cooldown timer and automatic redirection to home (`/`).
  - `src/app/forgot-password/page.tsx`: Email password recovery dispatch page.
  - `src/app/reset-password/page.tsx`: New password submission page.
  - `src/app/settings/page.tsx`: Dedicated Account Settings page featuring Appearance & Theme 3-way toggle (`Device`, `Dark`, `Light`), Account Security (Change Password modal popup card, Google Account Link/Unlink, Sign Out), and Account Information with campus classification badges.
  - `src/app/orders/page.tsx`: My Orders list displaying today's orders by default, with an expandable section to review past historical orders and 2-stage status badges (`ORDER_PLACED`, `COLLECTED`). Auth-gated with automatic redirect to `/login`.
  - `src/context/CartContext.tsx`: Manages shopping cart state, real-time portions validation against inventory, 4-second reservation expiration timer (`EXPIRED_NOTICE_DURATION_MS = 4000`), second-by-second auto-expiration, atomic server locking (`/api/v1/cart/lock`, `/unlock`, `/release-all`), and local storage sync.
  - `src/context/StoreStatusContext.tsx`: Real-time store status and QR expiry configuration provider polling `/api/v1/store-status` every 20 seconds and upon window `visibilitychange` to maintain live open/closed and expiry rule synchronization across customer tabs.
  - `src/components/CanteenClosedView.tsx`: Campus-branded full-screen "We Are Closed" component displaying `/logo/logo_clr.svg`, operating hours (`Mon–Fri 9:00 AM–4:00 PM`, `Break 2:00 PM–2:30 PM`, `Saturday 9:00 AM–4:00 PM`), and `"Check If Open"` status refresh trigger.
  - `src/components/CustomerLoadingScreen.tsx` & `src/app/loading.tsx`: Branded loading screen (`CAFETERIA CEV` with `/logo/logo_clr.svg` and coral spinner) used across route loading boundaries, store-status initialization, and post-payment order loading.
  - `src/components/StoreStatusGuard.tsx`: Route guard wrapper displaying `CustomerLoadingScreen` during initial status resolution and blocking access to ordering, menu, and cart flows when the canteen is closed, rendering `CanteenClosedView` across non-exempt pages while preserving access to legal, auth, informational, and hosted `/pay/` pages.
  - `src/app/pay/page.tsx`: Hosted browser Razorpay redirect checkout & confirmation bridge (`/pay/`) used by Tauri Android APK sessions via `redirect: true` and `callback_url` so 3DS/Netbanking/UPI popups execute cleanly in the system browser without requiring browser auth and return via `cafeteria://payment` deep links.
  - `src/app/closed/page.tsx`: Standalone static "We Are Closed" page.
  - `src/app/profile/page.tsx`: Account profile with role and classification displayed under name (Student, Teacher / Faculty `staff_t`, Guest Diner `guest`), circular profile avatar with camera overlay badge opening interactive preset SVG avatar selection modal, phone number input, Pay Later custom dues settlement via Razorpay modal (with native Android SDK `com.razorpay:checkout` bridge inside Tauri APK and `/pay/` Chrome fallback only when bridge is unavailable) with flexible custom amount input and live debt deduction, gear icon link to `/settings`, and prominent bottom red Sign Out button.
  - `src/app/menu/page.tsx`: Menu page featuring curved gradient header (`rounded-b-[2.5rem]` mobile, `rounded-3xl` desktop), real-time live search bar (hiding stock-out items on default browse lists while surfacing matching dishes labeled `Stock Out` when searching), category filter modal, live ₹ pricing, stock display, item quantity steppers, 5-minute reservation timer banner, generous bottom scroll padding (`pb-44`), and elevated floating bottom cart bar (`.floating-cart-bottom` maintaining 16px clearance above `MobileBottomNav`). Auth-gated with automatic redirect to `/login`.
  - `src/app/cart/page.tsx`: Shopping cart management page featuring curved gradient header, line items, line totals, 5-minute lock countdown with automatic expired item eviction, 1-minute auto-dismissing reservation expiry notice, clear cart control, disabled increment buttons at max stock, and "My Orders" access buttons. Auth-gated with automatic redirect to `/login`.
  - `src/app/orders/track/page.tsx`: Live order tracking page with unified Order ID (`order_number`) counter pickup QR pass, ordered dishes list, 2-stage progress indicator (`1. Order Placed` -> `2. Collected`), and dynamic developer-configured QR expiration detection via `StoreStatusContext`.
  - `src/app/orders/receipt/page.tsx`: Printable `80mm` customer receipt (`@page { size: 80mm auto; margin: 0mm; }` flush top-left `html, body` with `74mm` container and `12mm` bottom cutter-feed padding) with pre-decoded `/logo/logo_bl.svg`, unified Order ID QR verification pass, dynamic QR expiration notice, itemization, and strict No-Refund policy disclosure.
  - `src/app/checkout/page.tsx`: Takeaway checkout page featuring real-time menu availability validation (`?t=${Date.now()}` with `{ cache: 'no-store' }`), Razorpay Standard Checkout modal integration on web browsers, native in-app `com.razorpay:checkout` SDK bridge inside Tauri Android APK (`isTauriApp()`) with `/pay/` external Chrome fallback strictly if native SDK is unavailable, order ID resolution (`data.data.id || data.data.order_id`), server payment verification dispatch (`POST /api/v1/orders/verify-payment`), faculty pay later submission strictly reserved for approved `staff_t` accounts, and strict No-Refund policy disclosure. Pay at Counter (`counter_cash`) and Testing Wallet options completely removed.
  - `src/app/checkout/success/page.tsx`: Order confirmation screen featuring the mechanical `ReceiptPrinterAnimation` thermal takeaway ticket, live pickup token, and quick action buttons. Records a StrictMode-safe `sessionStorage` completion flag after animation completes so any subsequent page refresh automatically redirects to `/orders/track/?id=<orderId>`. Supports both `order_id` and `id` query parameters (`searchParams.get('order_id') || searchParams.get('id')`).
  - `src/app/support/page.tsx`: Customer Support portal with ticket submission form (type, subject, message), feedback categories (`bug`, `complaint`, `feedback`, `inquiry`, `other`), auto-generated ticket numbers, ticket history list, and live developer reply review.
  - `src/app/not-found.tsx`: Clean 404 error page.
  - `src/context/AuthContext.tsx`: Client authentication provider listening to Supabase session changes, fetching profile metadata authoritatively via `GET /api/v1/auth/me` (passing `session.access_token` across `initializeSession`, `signIn`, `signUp`, and `onAuthStateChange` to avoid direct `supabase.co/rest/v1/profiles` DNS failures), persisting preset/custom profile avatars via `PATCH /api/v1/auth/me/profile` (`updateAvatarKey`), Google OAuth sign-in, profile phone update, and role resolution.
  - `src/lib/tauriAuth.ts` & `src/lib/tauriPayment.ts`: Tauri Android native Google Credential Manager bridge (`GetGoogleIdOption` + `GetSignInWithGoogleOption` in-app fallback + R8/ProGuard keep rules, cancellation detection, Cloudflare Worker `POST /api/v1/auth/google-id-token` DNS fallback, and Chrome Custom Tab fallback), native `AndroidRazorpay` SDK bridge (`openNativeRazorpayInApp`), `cafeteria://auth/callback` and `cafeteria://payment` deep-link dispatcher, external system browser launcher (`@tauri-apps/plugin-opener`), and `localStorage` pending payment resumption helpers.
  - `src/lib/razorpay.ts`: Reusable dynamic script loader for Razorpay Checkout (`loadRazorpayScript()`) with DOM duplicate script protection.
  - `src/lib/orderExpiry.ts`: Dynamic order QR code expiration utility (`QrExpiryConfig`) evaluating `daily_cutoff` (IST HH:MM) or rolling `duration_hours` modes with disabled mode support.
  - `src/lib/supabase.ts`: Singleton browser client for Supabase Auth.
  - `src/components/ReceiptPrinterAnimation.tsx`: Mechanical thermal receipt printer component with stepped feed CSS keyframes, dark machine housing, digital screen status, serrated tooth clip-path edge, embedded SVG QR code, and dynamic payment method badges (PAID ONLINE or FACULTY CREDIT).
  - `src/components/QRCodeSvg.tsx`: Zero-dependency SVG QR code generator component.
  - `src/components/ApiHealthBadge.tsx`: Client-side polling component testing connectivity to `/health`.

### 2.2 Admin Application (`admin/`)
* **Role:** Operations management, kitchen dispatch (KDS), cashier operations, QR scanner, teacher administration, support ticket triage, catalog, and developer console.
* **Stack:** Next.js 16.4.6 (App Router), React 19, TypeScript (Strict), Tailwind CSS, Lucide React, `@supabase/supabase-js`, `qrcode`.
* **Theme:** Campus Canteen Minimalist & Warm Culinary Orange (`#F47721` primary, `#E06310` hover, `#FFF7F0` soft peach surface, `#FFFFFF` pure-white canvas, `#252525` high-contrast text, `#EEEEEE` borders, `#269B62` success, `#D94A43` error, `#F59E0B` warning). 100% theme parity with customer portal, featuring organic wave footer with IEDC CEV attribution.
* **Target:** Cloudflare Pages (Static export via `output: 'export'`).
* **Dev Port:** `3001` (`http://localhost:3001`).
* **Environment:** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
* **Key Files:**
  - `src/app/layout.tsx`: Root HTML shell with `AdminAuthProvider` and clean white background.
  - `src/app/globals.css`: Brand theme variables, Inter typography, `.btn-glazed-orange`, `.focus-ring`, and safe area spacing.
  - `src/components/AdminSidebar.tsx`: Pure white responsive navigation rail on desktop (`hidden md:flex md:w-20`) with Cafeteria.cev branding, brand logo, role-gated icon navigation, and active `#F47721` orange pill highlight on `#FFF7F0`. Filtered dynamically according to 5 operational roles (`developer`, `admin`, `staff`, `retail`, `printer`). For `staff` accounts, renders strictly **Home** (`/staff`), **Scan** (`/scan`), and **Inventory** (`/inventory`) with no sidebar Sign Out; for `printer` accounts, renders **Printer** (`/printer`) and **Settings** (`/printer/settings`).
  - `src/components/Header.tsx`: Content area top header featuring Cafeteria.cev identity, role badges (`DEVELOPER`, `ADMIN`, `RETAIL`, `STAFF`, `PRINTER`), user profile avatar, and sign out control.
  - `src/components/Footer.tsx`: Organic curved wave SVG vector grounding into the `#F47721` orange footer with mandatory institutional attribution: `Designed and Developed by IEDC CEV · CAFETERIA · College of Engineering Vadakara`.
  - `src/components/ApiHealthBadge.tsx`: Standalone pill badge monitoring `/health` status with primary orange accent.
  - `src/app/page.tsx`: Operations Command Center with persistent `AdminSidebar` navigation rail, tactile animated sliding Open/Closed switcher in the top header with live optimistic state syncing via `PATCH /api/v1/admin/store-status`, role-based entry redirection (`staff` -> `/staff`, `retail` -> `/inventory`, `printer` -> `/printer`), real kitchen order queue stream, pantry low-stock alerts, registered teachers directory metric, real-time interactive SVG financial velocity chart (isolated `Daily` / `Weekly` / `Monthly` IST data points with active tab underline, non-distorted circular tooltips, and inline chart error/loading feedback), Teachers Pay Later live logs with settled/unsettled dues status redirecting to per-teacher ledgers, Today's Live Payments ledger, and Excel export.
  - `src/app/staff/page.tsx`: Staff-only Home Page (`role === 'staff'` exclusive access gate) built using the Dashboard UI design and assets (`/logo/logo_clr.svg`, `/lg_title_blk.svg`, `/icons/cafe ico 1.png`), featuring a mobile header with Sign Out inline on the `DashBoard` row and the sliding Open/Close canteen switcher (`PATCH /api/v1/admin/store-status`) before Refresh (desktop: Open/Close -> Refresh -> Sign Out), an embedded QR Camera Scanner card hiding items automatically for already-collected orders, invalid QR popup handling, `Order Completed` / `Expired` status notices, Today's Order List (strictly capped at 5 today's IST orders with `View More` to `/orders`), and Inventory Stocks panel (strictly capped at 4 items with `View More` to `/inventory`).
  - `src/app/financial/page.tsx`: Dedicated Financial Ledger displaying dual-view real-time payment transaction logs (Razorpay API live logs + Database ledger), dedicated Teachers Pay Later and Bank Settlements tabs, clickable teacher Pay Later rows redirecting to `/staff-requests/teacher/?id=<teacherId>`, live search, and 6-column Excel export.
  - `src/app/developer/page.tsx`: Developer Console restricted exclusively to `developer` with system diagnostics (payment mode, webhook health, runtime), SMTP diagnostic mailer testing card (`/api/v1/admin/system/test-email`), dynamic QR Expiration Configuration panel (`GET/PATCH /api/v1/admin/system/qr-expiry`), **APK Configure** tab (`GET/PATCH /api/v1/admin/system/download-config` with swappable `Stable`/`Pre-Release`/`Beta`/`Unstable` sliding toggles, **New Release** modal archiving previous releases into editable old builds, and Google Play / App Store redirect URLs with live preview), and user role authority table (`GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/:id/role`).
  - `src/app/orders/page.tsx`: Kitchen dispatch and live order management dashboard for `developer`, `admin`, and `staff` with status tab pills (`all`, `ORDER_PLACED`, `COLLECTED`), search pill, stage badges, Pay Later payment indicators, items checklist drawer, and direct links to scan/complete orders.
  - `src/app/orders/receipt/page.tsx`: Cashier printable register bill layout (`@page { size: 80mm auto; margin: 0mm; }` flush top-left `html, body` with `74mm` printable container and `12mm` bottom cutter-feed padding) powered by `GET /api/v1/admin/orders/:id/receipt`.
  - `src/app/scan/page.tsx`: GPay-style continuous optical QR code scanner that auto-starts the camera on page open (without Stop or Camera Switch buttons), featuring dual-engine `BarcodeDetector` and `jsQR` frame analysis, animated target viewfinder with laser sweep (`animate-scanner-laser`), flashlight toggle, QR image upload, Web Audio chime, haptic vibration, modal popup alert for invalid QR codes, `Order Completed` and `Expired` status cards (hiding the items list when already collected, with clean non-checkable rows), and instant "Dispatch Meal (Mark as Collected)" fulfillment action.
  - `src/app/printer/page.tsx`: Dedicated hardware kiosk & `80mm` pure black-and-white thermal bill printer interface (`Printer Dashboard`, `Manual Printer`) with inline printer selector, dual direct/spooler dispatch honoring `printDispatchMode` (silent ESC/POS or immediate `window.print()`), WebUSB driver-lock warning surfacing, preloaded monochrome SVG logo, flush top-left `80mm auto` print sizing, and `12mm` bottom cutter-feed margin.
  - `src/app/printer/settings/page.tsx`: Dedicated hardware settings page for `printer` role auto-detecting connected printers (WebUSB, Web Serial, OS System Print Driver) and hardware scanners (WebHID, WebUSB, Optical Cameras, and live HID keyboard-wedge keystroke speed detector), `Print Dispatch Method` pill toggle (`Auto`, `Direct`, `Spool`), configurable Serial COM baud rate (`9600`, `38400`, `115200`), print format engine (`Exact Preview Image` vs `Text-Only Driver`), `80mm` roll options, copies, margins, auto-focus, WebUSB lock diagnostics, and calibration test slip printing.
  - `src/lib/printerSettings.ts`: Typed local storage persistence for `printer` terminal and `80mm` roll configuration (`printDispatchMode`, `serialBaudRate`, `printMode`, `copies`, `printMarginMm`, hardware IDs).
  - `src/lib/thermalReceipt.ts`: Pure monochrome 2x supersampled (`1152px` canvas scaled onto `576px` / `72mm–74mm` printable `80mm` roll) receipt PNG generator using unified monospace typography (`RECEIPT_MONO_FONT`, `23px@1x` `400`-weight body, `26px@1x` `700`-weight letterspaced `CAFETERIA CEV` title, `24px@1x` `600`-weight totals, `lum < 175` monochrome snap), pre-rasterized pure-black `/logo/logo_bl.svg` caching, 24-row banded `GS v 0` ESC/POS raster slicing with `12ms` inter-band pacing and `[0x1b, 0x64, 0x05, 0x1d, 0x56, 0x42, 0x00]` partial cut, configurable Web Serial baud rate (`115200` default), structured Windows `USBPRINT.SYS` driver-lock detection, and 42-column padded ASCII plain-text formatter (`Rs.`) matching exact preview alignment (with Order Status omitted from bills).
  - `src/app/support/page.tsx`: Support tickets administration dashboard for managing campus customer inquiries, bug reports, and complaints with category filtering, status progression (`open`, `in_progress`, `resolved`, `closed`), and developer inline reply modal dispatching user notification emails.
  - `src/app/inventory/page.tsx`: Pantry inventory management displaying clickable full-bleed background image item cards (`image_url` with dark gradient scrim) across responsive grids (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`), opening an edit modal with slidable pill switches for **Stock Mode** (`Unlimited` vs `Stock`), numeric stock quantity adjusters (auto-switching `0 -> >0` stock to `Available` and `0` to `Sold Out`), and **Item Availability**; low-stock threshold configuration lives on Menu Management (`admin/src/app/menu/page.tsx`). Accessible to `developer`, `admin`, `staff`, and `retail`.
  - `src/app/login/page.tsx`: Restricted admin sign-in with clean white & orange container card, directing users to their designated role dashboard upon authentication.
  - `src/app/forgot-password/page.tsx`: Administrator password recovery request card.
  - `src/app/reset-password/page.tsx`: Administrator password reset submission card.
  - `src/app/staff-requests/page.tsx` & `src/app/staff-requests/teacher/page.tsx`: Teachers Management portal featuring dual tabs (`Teachers Directory` vs `Teacher Expense` showing Pay Later logs) and a dedicated Teacher Expense Ledger ID page (`/staff-requests/teacher/?id=<teacherId>`) displaying per-teacher dues summary, itemized orders, and online settlements, plus teacher creation/promotion/revocation.
  - `src/app/menu/page.tsx`: Unified Menu Management portal integrating both Menu Item catalog management and Category configuration via a dual-tab switcher (`Menu Dishes` vs `Categories`), featuring responsive 2-column mobile box cards (`grid grid-cols-2 gap-3 md:hidden`), category addition, editing modal with `daily_reset` midnight stock reset option, **Show / Hide** slidable visibility switch (replacing legacy archive/immediate checkboxes), presettable per-item **Alert Threshold** (`low_stock_threshold`, active whenever Inventory Stock Mode is `Stock`), "Reset 12 AM" / "Hidden" / `Alert <= N` badges, sorting, active toggling, dish editing, permanent dish deletion (`?permanent=true`), and fixed image upload presigning.
  - `src/app/unauthorized/page.tsx`: Access denied screen for non-admin accounts.
  - `src/app/not-found.tsx`: Clean 404 administration error page.
  - `src/context/AdminAuthContext.tsx`: Admin session provider verifying 5-tier roles (`developer`, `admin`, `staff`, `retail`, `printer`) with permission flags (`isDeveloper`, `isAdmin`, `isStaff`, `isRetail`, `isPrinter`, `canAccessDeveloper`, `canAccessDashboard`, `canManageUsers`, `canManageInventory`, `canUpdateStockOnly`, `canManageMenu`, `canManageOrders`, `canScanQr`, `canReviewStaff`, `canViewReports`).
  - `src/lib/supabase.ts`: Singleton browser client for Supabase Auth.

### 2.3 Backend API (`backend/`)
* **Role:** Single source of truth for database operations, authentication, payments, QR verification, uploads, menu catalog, reporting, and business logic.
* **Stack:** Hono framework, TypeScript (Strict), Cloudflare Workers, Wrangler (`^4.158.0`), `@cloudflare/workers-types` (`^5.20261107.1`), Zod, Vitest, `xlsx`.
* **Target:** Cloudflare Workers (Global Edge Network).
* **Dev Port:** `8787` (`http://localhost:8787`).
* **Key Files:**
  - `src/index.ts`: Primary Hono router, global middleware binding, route mounting, and 404/error handler.
  - `src/middleware/auth.ts`: Reusable `requireAuth` (Bearer token verification), `requireRole(allowedRoles)`, `requireAdmin`, and `requireDeveloper` middlewares with context caching.
  - `src/middleware/cors.ts`: Dynamic CORS origin matching against `ALLOWED_ORIGINS` binding with localhost, 127.0.0.1, and private local network IP allowances, Idempotency-Key and x-session-id header support.
  - `src/lib/mailer.ts`: Raw socket SMTP mail client supporting port 587 (STARTTLS) and port 465 (Direct TLS), support ticket alerts, and developer email delivery. Designed for Cloudflare Workers `node:tls` socket compatibility (omitting unsupported `rejectUnauthorized`) and RFC 5321 `extractEmail()` envelope sanitization to eliminate Gmail 555 syntax rejections.
  - `src/middleware/logger.ts`: Sanitized JSON request logger redacting authorization headers and sensitive query parameters.
  - `src/middleware/error.ts`: Centralized error handling returning structured JSON envelopes.
  - `src/lib/razorpay.ts`: Standard Razorpay payment gateway client, order generation, checkout signature verification, webhook signature verification, live payments listing (`fetchRazorpayPayments`), and bank settlements listing (`fetchRazorpaySettlements`) using Web Crypto HMAC SHA-256 and constant-time comparison.
  - `src/lib/supabase.ts`: Token verification and database profile retrieval (`id`, `display_name`, `avatar_key`, `account_type`, `app_role`, `created_at`, `updated_at`) via Supabase Admin/User clients with self-healing profile recovery.
  - `src/lib/storage/`: Provider-independent storage service (`types.ts`, `supabaseProvider.ts`, `r2Provider.ts`, `index.ts`).
  - `src/routes/health.ts`: Unauthenticated `/health` check reporting uptime, worker version, and timestamp.
  - `src/routes/api.ts`: `/api/v1` router mounting all sub-routers.
  - `src/routes/auth.ts`: `POST /api/v1/auth/google-id-token` (public Cloudflare Worker fallback exchanging Google ID tokens with Supabase for DNS-restricted networks), `GET /api/v1/auth/me`, and `PATCH /api/v1/auth/me/profile` for updating display name and avatar key.
  - `src/routes/admin.ts`: `GET /api/v1/admin/me`, `GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/:id/role`, `GET /api/v1/admin/diagnostics`, `POST /api/v1/admin/system/test-email`, `GET/PATCH /api/v1/admin/system/qr-expiry`, and `GET/PATCH /api/v1/admin/system/download-config`.
  - `src/utils/appDownloadConfig.ts`: Normalization & persistence helpers (`AppDownloadConfig`, `AppReleaseChannel`, `getAppDownloadConfig`) storing dynamic Android APK & store URL settings inside `store_settings` (`app_download_config`).
  - `src/routes/reports.ts`: Financial metrics `GET /api/v1/admin/reports/stats` (with IST `Asia/Kolkata` calendar bounds, full 24h daily slot coverage, rolling 4-week monthly chart bounds preventing empty month-start weeks, live Razorpay today payments, and teachers count), live Razorpay payments `GET /api/v1/admin/reports/razorpay-payments`, payments ledger `GET /api/v1/admin/reports/payments`, fund flow `GET /api/v1/admin/reports/funds`, Bank Settlements `GET /api/v1/admin/reports/razorpay-settlements`, Teachers Pay Later logs `GET /api/v1/admin/reports/pay-later-logs`, individual faculty ledger `GET /api/v1/admin/reports/teachers/:id/ledger`, and 6-column Excel workbook export `GET /api/v1/admin/reports/export` (`Order No`, `Payment Date`, `Customer Name`, `Order Items`, `Total Bill Amount`, `Payment Status` + trailing `Total Amount` row).
  - `src/lib/razorpayOrderPayment.ts`: Shared idempotent server-side completion helpers (`completeRazorpayOrderPayment` and `applyPayLaterSettlementOrders`) used across `/verify-payment`, `/razorpay-callback`, `/pay-later/verify-settlement`, and webhooks.
  - `src/routes/webhooks.ts`: Razorpay webhook listener `POST /api/v1/webhooks/razorpay` with raw payload HMAC SHA-256 signature verification, event deduplication via `payment_webhook_events`, and automatic handling for both direct order checkouts and `pay_later_settlement` payments.
  - `src/routes/staffRequests.ts`: Admin endpoints for reviewing staff requests as well as direct teacher administration without Teacher ID: `GET /teachers/list`, `GET /teachers/candidates`, `POST /teachers/create`, `POST /teachers/assign`, and `POST /teachers/revoke`.
  - `src/routes/categories.ts`: Public `GET /api/v1/categories` (with strict `Cache-Control: no-store` revalidation headers), Admin `GET`, `POST`, `PATCH /api/v1/admin/categories` supporting `daily_reset` boolean attribute.
  - `src/routes/storeStatus.ts`: Public `GET /api/v1/store-status` (with lazy midnight IST daily reset catch-up and active `qr_expiry_config`), public `GET /api/v1/store-status/download-config`, and Admin `PATCH /api/v1/admin/store-status` (toggling `is_open` and `message`, restricted to `developer` and `admin`).
  - `src/routes/menu.ts`: Public `GET /api/v1/menu` (with strict `Cache-Control: no-store` revalidation headers), Admin `GET`, `POST`, `PATCH`, `DELETE /api/v1/admin/menu`.
  - `src/routes/uploads.ts`: Unified storage endpoints `POST /presign`, `POST /verify`, `GET /avatar`, `PUT /mock-sink`.
  - `src/routes/cart.ts`: Cart item locking endpoints `POST /api/v1/cart/lock`, `POST /api/v1/cart/unlock`, `POST /api/v1/cart/release-all`, `GET /api/v1/cart/status`.
  - `src/routes/orders.ts`: Customer endpoints `POST /api/v1/orders` (enforces canteen open validation returning `400 CANTEEN_CLOSED` when closed, supports `razorpay`, `counter_cash`, and faculty `pay_later`, unifying `qr_verification_token` with `order_number`, returning explicit `id` and `order_id`), unauthenticated signature-verified `POST /api/v1/orders/razorpay-callback` for Razorpay redirect mode (`type=order` & `type=settlement`), `POST /api/v1/orders/verify-payment` (supports optional `order_id` with fallback lookup by `razorpay_order_id`), `GET /api/v1/orders/me` (returns `order_stage`), `GET /api/v1/orders/pay-later/pending`, `POST /api/v1/orders/pay-later/settle`, `POST /api/v1/orders/pay-later/initiate-settlement`, `POST /api/v1/orders/pay-later/verify-settlement`, `GET /api/v1/orders/pay-later/settlement-status`, `GET /:id`, `GET /:id/receipt`. Customer cancellation endpoint permanently removed.
  - `src/routes/adminOrders.ts`: Admin endpoints `GET /api/v1/admin/orders` (role-checked), `GET /:id`, `POST /:id/ready` (`ORDER_PLACED` -> `READY_TO_PICK`), `PATCH /:id/status` (handles valid transitions without cancellation), `POST /verify-qr` (resolves via `findOrderByQrOrOrderNumber`, validates dynamic `getQrExpiryConfig()`, allows `paid` or teacher `pay_later`), `POST /collect-qr` (direct atomic collection permitting `paid` or unpaid `pay_later` orders and rejecting expired passes with `QR_EXPIRED`), `POST /:id/collect` (allows `paid` or `pay_later`), `GET /:id/receipt`. Order cancellation permanently removed from database, backend, and all admin/customer portals.
  - `src/routes/support.ts`: Campus support tickets router mounting public/customer `POST /api/v1/support` (submit ticket with category, subject, description, priority), `GET /api/v1/support/me` (user ticket history), and admin `GET /api/v1/admin/support` (search, category, status filters), `PATCH /api/v1/admin/support/:id/status` (status updates), and `POST /api/v1/admin/support/:id/reply` (reply with transactional email alert).
  - `src/utils/orderExpiry.ts`: Dynamic QR expiration utility (`QrExpiryConfig`, `getQrExpiryConfig`, `isOrderQrExpired`, `formatCutoffTimeLabel`) evaluating IST `daily_cutoff` or `duration_hours` policy rules from `store_settings`.
  - `src/routes/adminInventory.ts`: Admin endpoints `GET /api/v1/admin/inventory` (with resolved `image_key` & `image_url`), `PATCH /:menuItemId` and `PUT /:menuItemId` (protected with `requireRole(['developer', 'admin', 'retail', 'staff'])`), and `POST /api/v1/admin/inventory/daily-reset` to invoke `public.reset_daily_category_stock()` on-demand.
  - `src/types/env.ts`: AppRole enum (`developer`, `admin`, `retail`, `staff`, `customer`, `printer`), Payment interface, PaymentWebhookEvent interface. Wallet types permanently removed.
  - `backend/migrations/` & `supabase/migrations/`:
    - `0001_create_profiles.sql` / `20261020000000_create_profiles_and_auth_schema.sql`: Initial user profiles schema and `handle_new_user()` trigger.
    - `0002_staff_approvals_and_menu.sql` / `20261020000001_staff_approvals_and_menu.sql`: Initial staff approval columns and menu categories.
    - `0003_storage_buckets.sql` / `20261020000002_storage_buckets.sql`: Storage buckets and access policies.
    - `0004_orders_and_inventory.sql` / `20261021000000_orders_and_inventory.sql`: Orders, order items, and inventory tracking tables.
    - `0005_wallet_and_qr_verification.sql` / `20261021000001_wallet_and_qr_verification.sql`: Initial testing wallet and QR token schemas (wallet later removed).
    - `0006_foreign_keys_profiles.sql` / `20261022000000_foreign_keys_profiles.sql`: Foreign key relationships to profiles.
    - `0007_phase4_2_order_stages_and_qr_lifecycle.sql` / `20261022000001_phase4_2_order_stages_and_qr_lifecycle.sql`: Strict 3-stage order tracking and single-use QR invalidation.
    - `0008_remove_profile_role_lock.sql` / `20261028000000_remove_profile_role_lock.sql`: Dynamic role updates and security fixes.
    - `0009_add_profile_email.sql` / `20261111000000_add_email_to_profiles.sql`: Migration adding `email text` to `public.profiles` with backfill from `auth.users` and trigger sync.
    - `0009_cart_item_locks.sql` / `20261106000000_cart_item_locks.sql`: Real-time stock reservation lock table and atomic functions.
    - `0010_database_cleanup.sql` / `20261124000001_database_cleanup.sql`: Database cleanup migration dropping unused `storage_assets`, obsolete staff approval columns, non-negative inventory constraint, and security-hardened `lock_cart_item()` with explicit `SET search_path = public`.
    - `0010_reconfigure_roles_and_account_types.sql` / `20261121000000_reconfigure_roles_and_account_types.sql`: Transition to clean 5-tier role and account type structure.
    - `0011_remove_wallet.sql` / `20261124000002_remove_wallet.sql`: Complete permanent removal of wallet schema, dropping `public.wallets`, `public.wallet_transactions`, and related stored procedures.
    - `0012_fix_stock_locks_and_profile_sync.sql` / `20261124000003_fix_stock_locks_and_profile_sync.sql`: Updated `handle_new_user()` to only insert active columns, hardened `lock_cart_item()` to exclude caller's own locks by `user_id` and `session_id`, claiming session locks upon login.
    - `0013_remove_order_cancellation.sql` / `20261124000004_remove_order_cancellation.sql`: Removal of order cancellation database schema, functions, constraints, and logging reasons.
    - `0014_support_tickets.sql` / `20261124000005_support_tickets.sql`: Support tickets system table with auto-generated ticket numbers, user feedback categories, and RLS policies.
    - `0015_fix_stock_and_profile_recovery.sql` / `20261124000006_fix_stock_and_profile_recovery.sql`: Comprehensive stock locks, cart limits, and profile schema recovery migration ensuring non-deducting `lock_cart_item`, zero negative inventory, and PostgREST schema cache reload.
    - `0016_daily_reset_and_store_status.sql` / `20261127000000_daily_reset_and_store_status.sql`: Category daily stock reset and store status migration adding `daily_reset` boolean to `categories`, `'daily_reset'` reason to `inventory_logs_reason_check`, creating `store_settings` table, and stored procedure `public.reset_daily_category_stock()`.
    - `0017_unify_qr_token_with_order_number.sql` / `20261129000000_unify_qr_token_with_order_number.sql`: Unifies `qr_verification_token` with `order_number` (`CAF-YYMMDD-XXXX`), backfills existing orders, and updates `public.verify_qr_token()` to resolve by `qr_verification_token`, `order_number`, or UUID `id`.
    - `0018_qr_expiry_config.sql` / `20261129000001_qr_expiry_config.sql`: Seeds `qr_expiry_config` in `public.store_settings` and updates `public.verify_qr_token()` to enforce developer-configured expiration policies dynamically.
    - `0019_pay_later_collection.sql` / `20261129000002_pay_later_collection.sql`: Updates `public.collect_order()` so verified teacher/faculty `pay_later` orders with `unpaid` status can be collected and printed in `ORDER_PLACED` / `READY_TO_PICK` stage, while keeping non-`pay_later` unpaid orders blocked.

---

## 3. Communication & Decoupling Contracts

1. **No Next.js Server Routes:** Neither frontend is permitted to implement `/api/*` routes or server-side DB connections.
2. **Standard API Envelope:** All backend JSON responses follow standard schemas:
   - Success: `{ "success": true, "data": { ... }, "timestamp": "..." }`
   - Error: `{ "success": false, "error": { "code": "...", "message": "..." }, "timestamp": "..." }`
3. **Dynamic CORS:** Only origins listed in `ALLOWED_ORIGINS` (comma-separated, e.g. `http://localhost:3000,http://localhost:3001`) are granted `Access-Control-Allow-Origin`.
4. **Log Sanitization:** Sensitive headers (`Authorization`, `Cookie`, `X-Api-Key`, `X-Webhook-Signature`) are systematically replaced with `[REDACTED]` before printing.
5. **Zero-Trust Role Enforcement:** Roles and classifications are resolved exclusively from the verified database record; browser metadata is ignored.

---

## 4. Phase Implementation Tracker

| Phase | Title | Status | Scope |
|---|---|---|---|
| **Phase 1** | Project Foundation | **Completed** | Decoupled client scaffolding, static exports, Hono Worker API, CORS, logging, health probes. |
| **Phase 2** | Authentication & RBAC | **Completed** | Supabase Auth, `public.profiles` schema, RLS policies, Hono `requireAuth` & `requireAdmin`, customer login/signup/profile, admin login/unauthorized/dashboard. |
| **Phase 3** | Menu Engine, Staff Approval & Storage | **Completed** | Categories, menu items, integer paise pricing, availability toggles, staff approval review board, OTP email verification, password recovery, temporary Supabase Storage provider with preserved R2 support. |
| **Phase 4** | Order Lifecycle & Inventory Control | **Completed** | Shopping cart, checkout validation, atomic inventory decrement and restock on cancel, order number generation, kitchen order display queue. |
| **Phase 4.1** | Testing Wallet, QR Order Verification & Bill Printing | **Completed (Wallet Purged in Phase 5)** | Demo credit testing wallet with auditable ledger, non-negative balance enforcement, instant wallet checkout, QR verification pass, admin scanner, atomic order collection, and printable receipts. (Testing wallet subsystem permanently superseded by Razorpay & Faculty Pay Later in Phase 5). |
| **Phase 5** | Production Payment Integration, 5-Tier Roles & Excel Reports | **Completed** | Razorpay Standard Checkout in integer paise, Webhook HMAC SHA-256 deduplication, 5-tier roles (developer/admin/staff/retail/printer), developer console, strict 3-stage order lifecycle, customer settings, circular avatar upload, and multi-sheet Excel reporting. |
| **Phase 5.1** | Production Hardening, Support Desk & Infrastructure Maturation | **Completed** | Campus support ticket desk (`/api/v1/support`, `/api/v1/admin/support`), raw socket SMTP mailer (ports 587/465, STARTTLS/TLS, Cloudflare Workers `node:tls` compatibility, RFC 5321 envelope address sanitization), atomic non-deducting cart reservations (`cart_item_locks`), permanent purge of legacy wallet and cancellation schemas, 10:00 PM IST daily QR service cutoff, and PostgREST schema cache recovery. |
| **Phase 6** | Advanced Analytics & Predictive Inventory | Planned | Rush hour predictive modeling, demand forecasting, automated re-ordering triggers. |

---

## 5. Strict Zero-Comment Mandate in Source Code

Whenever modifying source files in this repository:
1. **Never leave developer or agent commentary** (`// explanation`, `/* block */`, `{/* JSX */}`).
2. **Delete file headers** like `// src/app/page.tsx`.
3. **Only preserve tool-required comments** (e.g., `/// <reference types="next" />` in `next-env.d.ts` or essential ESLint ignore directives).
4. **Keep documentation synchronized** in `project_memory.md`, `design.md`, `changelogs.md`, and `README.md`.
