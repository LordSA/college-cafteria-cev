# Changelogs — Cafteria Platform

All notable changes to the Cafteria platform are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), adhering to Semantic Versioning.

> **Rule Requirement:** Developers and automated agents **MUST** log every codebase modification, file creation, or schema change in this file under an appropriate section.

---

## [Unreleased]

### Added & Changed
  - **Print Sheet Date Fix, Receipt Date & Lockfile Sync (`2026-12-31`, `backend/`, `admin/`)**:
    - Fixed off-by-one day offset (`+ 1`) in `formatShortIstDate()` in [reports.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/reports.ts) so printed 80mm sales sheets display the exact selected/today IST date instead of tomorrow.
    - Added `Date:` (current IST date) across `renderThermalReceiptPng`, `formatThermalReceiptPlainText`, and [printer/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/printer/page.tsx) receipt output.
    - Regenerated `package-lock.json` in `backend/` to match `vitest` and `vite` dependencies for `npm ci`.
  - **Bottom Nav Double-Back Close, Home-Only Splash & Worker OTA Proxy (`2026-12-31`, `backend/`, `customer/`)**:
    - Updated [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt) so pressing/swiping back on any bottom-navbar root route (`/`, `/menu`, `/cart`, `/profile`) shows `"Press back once more to close"` and exits on the second press, and cleared WebView disk cache (`clearCache(true)`) on OTA reload.
    - Updated [StoreStatusGuard.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/StoreStatusGuard.tsx) so `<CustomerLoadingScreen />` only displays on `/` (Home) startup rather than blocking `/menu`, `/cart`, `/profile`, or other sub-routes.
    - Updated `GET /api/v1/store-status/ota-manifest` in [storeStatus.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/storeStatus.ts) to serve `ota/customer/*.zip` bundles via the Cloudflare Worker `/api/v1/store-status/ota-bundle/` endpoint so Android OTA downloads succeed without depending on external R2 custom domain routing.
  - **Suppress Update Notifications on Latest App Version (`2026-12-31`, `backend/`, `customer/`)**:
    - Updated `GET /api/v1/notifications/feed` in [notifications.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/notifications.ts) to accept `app_version` and compare against `latest_version` via `compareSemverCore`, omitting `app_updates` alerts whenever the installed APK is already up-to-date.
    - Updated [NotificationContext.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/context/NotificationContext.tsx) to read the installed `versionName` from `AndroidAppUpdater.getAppVersionInfo()`, pass `app_version` to `/api/v1/notifications/feed`, and filter out `app_updates` items whose target version is not newer than the installed app.
  - **Initial Loading Splash, Auth-Gated OTA Refresh Pill & Adaptive Android Status Bar (`2026-12-31`, `customer/`)**:
    - Restored `<CustomerLoadingScreen />` on initial app/web startup in [StoreStatusGuard.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/StoreStatusGuard.tsx) and [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx) (`authLoading`).
    - Updated [OtaUpdateBridge.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/OtaUpdateBridge.tsx) to keep `confirmBoot()` active on mount while hiding/disabling the `"Tap to refresh"` pill and OTA sync whenever unauthenticated or on auth routes (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`).
    - Fixed [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt) `setupNativeSystemBarFraming` and `SystemBarsBridge.setSystemBarAppearance` (`#FF5200` matching header, `window.decorView` insets listener, `bringToFront()` on `topStrip`/`bottomStrip`, plus `window.statusBarColor` / `navigationBarColor` / `decorView` color sync) and [WelcomeLanding.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/WelcomeLanding.tsx) so the device notification bar adapts seamlessly to the screen header color.
  - **R2 Old OTA Bundle Cleanup (`2026-12-31`, `backend/`, `admin/`)**:
    - Updated `PATCH /api/v1/admin/system/ota-config` in [admin.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/admin.ts) to diff previously referenced `ota/customer/*.zip` keys against the saved configuration and automatically delete orphaned old OTA bundles from Cloudflare R2 (`deleteObject`).
    - Added per-bundle delete and **Clear All** buttons in [DeveloperOtaTab.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/DeveloperOtaTab.tsx) so developers can prune archived OTA bundles from both config and R2 storage.
  - **Android Native Back-to-Close Prompt & Internal `tauri.localhost` Navigation Fix (`2026-12-31`, `customer/`)**:
    - Updated [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt) `shouldOverrideUrlLoading` to return `false` directly for `tauri.localhost` / `tauri://` internal routes so `WebView` loads navigated pages directly through `shouldInterceptRequest`, and updated `OnBackPressedCallback` to step back through WebView history first and require two presses within 2 seconds (`"Press back once more to close"` bottom Toast) before closing the app.
    - Hardened `isTauriApp()` in [tauriAuth.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/lib/tauriAuth.ts) to also detect injected `AndroidOtaUpdater` / `AndroidSystemBars` / `AndroidAppUpdater` bridges.
  - **Tauri Client Page Navigation Fix (`2026-12-31`, `customer/`)**:
    - Added [tauriNav.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/lib/tauriNav.ts) (`normalizeRoutePath`, `navigateApp`) and [TauriLinkHandler.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/TauriLinkHandler.tsx) mounted in [layout.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/layout.tsx), plus wired `navigateApp` into [MobileBottomNav.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/MobileBottomNav.tsx) and [NotificationBell.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/NotificationBell.tsx), bypassing Next.js 16 static-export RSC `.txt` fetch stalls inside `https://tauri.localhost` via direct local `window.location.assign(...)` transitions while keeping SPA routing on web.
  - **Tauri Mobile Notification Panel Portal & Bottom Nav Fix (`2026-12-30`, `customer/`)**:
    - Updated [NotificationBell.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/NotificationBell.tsx) to portal both the active notification toast and modal drawer into `document.body` via `createPortal` (escaping the `sticky` `backdrop-blur-md` header containing block on mobile), added `--tauri-safe-top` / `safe-area-bottom` inset clearance, normalized notification routes with trailing slashes, and aligned colors with `#FF5200` tokens.
    - Updated [MobileBottomNav.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/MobileBottomNav.tsx), [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx), and [DishCartControl.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/DishCartControl.tsx) to eliminate `pointer-events-none` + `backdrop-blur-xl` Android `LAYER_TYPE_HARDWARE` touch hit-test drops, set `z-[45]` (above `FloatingCartBar`, below modals), and use `touch-manipulation` controls with trailing-slash routes (`/`, `/wallet/`, `/menu/`, `/cart/`, `/profile/`) so bottom tabs and home buttons respond reliably inside Tauri Android WebView.
  - **Single-Line Financial Velocity Bar, Tab Scroll Jump Fix & Developer Title (`2026-12-30`, `admin/`)**:
    - Updated [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/page.tsx) Real-time Financial Velocity header so `Gross`, `UPI`, and `Faculty Post-Pay` pills sit on the same non-wrapping single line alongside `Daily | Weekly | Monthly`, `Print Sheet`, and `Export (.xlsx)`.
    - Fixed viewport scroll-to-top jump in [SlidingTabs.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/SlidingTabs.tsx) when infinite-scroll lists (such as Developer Users pagination) re-render `items` by replacing ancestor-scrolling `scrollIntoView` with internal horizontal container `scrollTo` scoped strictly to active `value` changes.
    - Restored the heading title in [developer/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/developer/page.tsx) to `Developer Kottaa`.
  - **UI/UX Refinements, Developer Console Overhaul, Wallet Recharge Camera Fix & Monthly Archive 500 Fix (`2026-12-30`, `customer/`, `admin/`, `backend/`)**:
    - **Monthly Archive 500 Fix & Custom SMTP Composer ([monthlyWorkbook.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/lib/monthlyWorkbook.ts), [admin.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/admin.ts))**: Removed non-existent `fee` and `tax` columns from `public.payments` queries in [monthlyWorkbook.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/lib/monthlyWorkbook.ts) and replaced unsafe `.catch()` chains on PostgREST builders with `try/catch` blocks, resolving the `POST /api/v1/admin/system/monthly-archive-run` `500 Internal Server Error`; added `POST /api/v1/admin/system/send-custom-email` for developer HTML/plain-text emails.
    - **Customer App Update Prompt ([AppUpdatePrompt.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/AppUpdatePrompt.tsx))**: Simplified the native update modal to match the Customer `#FF5200` / `#fafaf9` / `rounded-3xl` / `rounded-full` design system without decorative icon boxes, channel badges, or file-size clutter.
    - **Developer Console Overhaul ([developer/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/developer/page.tsx), [DeveloperOtaTab.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/DeveloperOtaTab.tsx))**: Standardized page organization and removed verbose copy from monthly workbook download, SMTP, QR Expiry, APK Configure, and OTA Updates tabs; added 20-item `IntersectionObserver` infinite scroll on the Users tab; added **Write Custom Email** modal (`z-[60]`) with auto-saving `localStorage` drafts; removed the `<QrCode />` icon box in QR Expiry; and moved **Older Versions** into the right column of APK Configure.
    - **Menu Search, Inventory Cards, Wallet Recharge & Financial Palette ([menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/menu/page.tsx), [inventory/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/inventory/page.tsx), [recharge/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/recharge/page.tsx), [financial/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/financial/page.tsx))**: Aligned the Menu Management search pill to the right of `<SlidingTabs />` on the same row; simplified Inventory full-bleed cards to display status, name, price, and clean stock count/unlimited badge; fixed `useEffect` double-camera start `AbortError`, added a `BarcodeDetector` busy lock, image error handling, `Reset Scanner` pill label, and `z-[60]` modals in Store Wallet Recharge; and simplified Financial Overview copy while unifying rainbow card/badge colors to standard white/stone/`#FF5200`/`#269B62`/`#D94A43` tokens.
  - **Simplified Admin Orders Cards & Reusable Sliding Pill Tabs (`2026-12-30`, `admin/`)**:
    - Streamlined [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/orders/page.tsx) cards to show clean two-line rows (`Order #` + single `Order Placed`/`Collected` badge, `{customer} · {time} · {method}` subtitle, inline `₹` total, circular `Receipt` & expand icon buttons, and `Scan` CTA only on placed orders), eliminating duplicate `Collected`, `PAID`, and role noise while moving collection timestamp into the expanded items view.
    - Created reusable GPU-accelerated [SlidingTabs.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/SlidingTabs.tsx) (`ResizeObserver` + `translate3d` pill swipe + `scrollIntoView`) and wired it across all Developer tabs ([developer/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/developer/page.tsx), [DeveloperPrintDatasheetTab.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/DeveloperPrintDatasheetTab.tsx)) and Admin filter strips ([orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/orders/page.tsx), [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/page.tsx), [inventory/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/inventory/page.tsx), [menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/menu/page.tsx), [financial/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/financial/page.tsx), [staff-requests/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/staff-requests/page.tsx), [staff-requests/teacher/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/staff-requests/teacher/page.tsx), [support/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/support/page.tsx)).
  - **Persistent Admin Sidebar Shell & Aligned Swipe Indicator (`2026-12-30`, `admin/`)**:
    - Added [AdminAppShell.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminAppShell.tsx) wired in [layout.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/layout.tsx) so [AdminSidebar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminSidebar.tsx) stays persistently mounted across all workspace route transitions instead of unmounting per page, enabling true GPU-composited sliding pill transitions between pages.
    - Fixed cumulative `rem`-scale pixel offset in [AdminSidebar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminSidebar.tsx) desktop icons by switching to exact `3.25rem` grid tracks (`translate3d(0, activeIndex * 100%, 0)`) and auto-centering active tabs in scrollable rails, while removing duplicate per-page `<AdminSidebar />` mounts across [AdminPageSkeleton.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminPageSkeleton.tsx) and workspace routes.
  - **Admin Circular Sidebar Sliding Pill Animation & `rounded-full` Buttons (`2026-12-30`, `admin/`)**:
    - Updated [AdminSidebar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminSidebar.tsx) so all desktop rail navigation icons and Sign Out use `rounded-full` circles (`h-12 w-12` / `h-11 w-11`), paired with a sliding pill indicator (`bg-[#FF5200]/15 border-[#FF5200]/25`, `transition-transform duration-300 ease-out`) and `scale-110` active icon animations matching Customer's [MobileBottomNav.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/MobileBottomNav.tsx) on both desktop and mobile floating pill docks.
    - Upgraded pill-suited action, export, print, scanner, modal, and auth buttons across Admin (`page.tsx`, `staff/page.tsx`, `orders/page.tsx`, `menu/page.tsx`, `inventory/page.tsx`, `categories/page.tsx`, `staff-requests/page.tsx`, `developer/page.tsx`, `DeveloperPrintDatasheetTab.tsx`, `printer/page.tsx`, `printer/settings/page.tsx`, `recharge/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `not-found.tsx`) to `rounded-full`.
  - **Admin UI/UX Customer Parity Overhaul (`2026-12-30`, `admin/`)**:
    - Unified Admin typography and theme tokens in [layout.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/layout.tsx), [globals.css](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/globals.css), [tailwind.config.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/tailwind.config.ts), and [manifest.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/manifest.ts) to use self-hosted `DM Sans`, `Bricolage Grotesque`, and `JetBrains Mono` (`16.5px` screen root scale without affecting thermal prints), `#fafaf9` warm stone canvas, and single solid Swiggy food orange (`#FF5200` / `#E04800` hover / `#fff1ea` highlight) with flat `.btn-glazed-orange` and solid `#FF5200` [AdminLoadingScreen.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminLoadingScreen.tsx).
    - Upgraded [AdminSidebar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminSidebar.tsx) with rounded-2xl active rail pills on desktop and a floating frosted pill bottom dock (`rounded-full`, `pb-28` mobile page spacing) matching Customer's `MobileBottomNav`, alongside clean initial avatars and `#FF5200` wave branding in [Header.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/Header.tsx) and [Footer.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/Footer.tsx).
    - Normalized all non-print Admin pages (`page.tsx`, `staff/page.tsx`, `orders/page.tsx`, `menu/page.tsx`, `inventory/page.tsx`, `financial/page.tsx`, `scan/page.tsx`, `recharge/page.tsx`, `categories/page.tsx`, `developer/page.tsx`, `support/page.tsx`, `staff-requests/`, `login/page.tsx`) to `rounded-3xl` white cards, `#FF5200` / `#e7e5e4` / `#fafaf9` tokens, `/logo/logo_clr.svg` dish card fallbacks, flat non-gradient KPI cards, and pill login controls.
  - **Menu Unified Preference-Sorted Dish List (`2026-12-30`, `customer/`)**:
    - Removed category section grouping on [customer/src/app/menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/menu/page.tsx) so all dishes appear in one clean `rounded-[24px]` divided card list while retaining category filter pills/modal.
    - Added user preference sorting on [customer/src/app/menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/menu/page.tsx) combining past order quantities (`GET /api/v1/orders/me`) and local tap counts (`cafteria_item_clicks`) so a student's or faculty member's most preferred dishes appear at the top.
  - **Menu Grouped Card Alignment, Top Wallet/Orders Contrast & Font Scale Bump (`2026-12-30`, `customer/`)**:
    - Styled top Wallet pill on [customer/src/app/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx) and top Orders pill on [customer/src/app/cart/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/cart/page.tsx) with crisp white surfaces and black text (`bg-white text-stone-900`) in light theme.
    - Updated [customer/src/app/menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/menu/page.tsx) and Home Search cards to match the grouped `rounded-[24px]` divided dish rows (`/logo/logo_clr.svg` warm fallback thumbnails, clean `₹price · N left` line without status icons).
    - Slightly increased base screen font size (`@media screen { html { font-size: 17px; } }` in [customer/src/app/globals.css](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/globals.css) plus `text-[15px]` dish titles / `text-[13px]` price metadata).
  - **Customer Home 2×2 Popular Grid, Category-Grouped Lists & Single Food-Orange Theme (`2026-12-30`, `customer/`)**:
    - Redesigned `Popular` on [customer/src/app/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx) to show strictly the top 4 in-stock popular dishes inside a non-scrolling 2×2 responsive grid (`grid-cols-2 lg:grid-cols-4`, `h-48 sm:h-56`) with readable overlay cards.
    - Replaced the flat `Dishes` grid with grouped per-category sections (`categorizedSections`) displaying each active category's top items (up to 6 on `all`, with `"See all →"` linking to `/menu/?category=...`), inside a unified `rounded-[24px]` divided container with square `h-14 w-14` thumbnails (`/logo/logo_clr.svg` fallback), `₹price · N left`, and right-side circular `+` controls, while removing the heading status dot.
    - Replaced multi-stop orange gradients across Customer pages (`page.tsx`, `menu/page.tsx`, `cart/page.tsx`, `checkout/page.tsx`, `checkout/success/page.tsx`, `orders/page.tsx`, `orders/track/page.tsx`, `orders/receipt/page.tsx`, `wallet/page.tsx`, `profile/page.tsx`, `settings/page.tsx`, `support/page.tsx`, `download/page.tsx`, `pay/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `verify-email/page.tsx`, `loading.tsx`, `not-found.tsx`, `manifest.ts`), shared components (`DishCartControl.tsx`, `DishDetailSheet.tsx`, `FloatingCartBar.tsx`, `Navbar.tsx`, `MobileBottomNav.tsx`, `CanteenClosedView.tsx`, `CustomerLoadingScreen.tsx`, `AppUpdatePrompt.tsx`, `MonthlySpendingChart.tsx`), and Android status bar framing ([MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt)) with single solid Swiggy food orange (`#FF5200` / `#E04800`).
  - **Scan Token, Staff Scanner & Customer Home Wallet Balance (`2026-12-30`, `admin/`, `customer/`)**:
    - Removed redundant `collectSuccess` duplicate green confirmation banner in [scan/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/scan/page.tsx) and [staff/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/staff/page.tsx), keeping a single concise `Order Collected` status card.
    - Updated the top Wallet button on [customer/src/app/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx) to fetch live balance via `GET /api/v1/wallet/me` and render the `₹` balance instead of the word `Wallet`.
- **Direct Admin Login Redirects, Scan Token Simplification, Menu Modal Fix, Support UI Overhaul, Android Camera Permission & Dependency Upgrades (`2026-12-30`, `customer/`, `admin/`, `backend/`)**:
  - **Direct Login Redirects & No Restrict Screens**: Added `getAdminRoleHomePath` in [AdminAuthContext.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/context/AdminAuthContext.tsx), updated [login/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/login/page.tsx), [unauthorized/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/unauthorized/page.tsx), [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/page.tsx), [staff/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/staff/page.tsx), and all protected admin routes (`categories`, `developer`, `financial`, `inventory`, `menu`, `orders`, `printer`, `printer/settings`, `recharge`, `scan`, `staff-requests`, `staff-requests/teacher`, `support`) to redirect unauthenticated sessions straight to `/login` (`router.replace`), sign out non-admin accounts back to `/login?unauthorized=1`, and eliminate "Access Restricted" blocking screens.
  - **Menu Management Popup Window Fixes**: Fixed CSS `transform` containment on `.admin-page-enter` in [globals.css](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/globals.css), moved `editingItem` and `editingCategory` modals in [menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/menu/page.tsx) to root level at `z-[60]` above the mobile bottom dock with `max-h-[90dvh] overflow-y-auto`, added Escape/backdrop dismissal and inline modal validation/API error alerts (`editModalError`, `editCategoryError`), and bumped [PrintSheetModal.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/PrintSheetModal.tsx) to `z-[60]`.
  - **Scan Token & Support UI/UX Upgrades**: Simplified [scan/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/scan/page.tsx) into a centered `Scan Token` view with pill token verification, crisp item breakdown, `Dispatch Meal (Collected)` pill CTA, and `z-[60]` modal; upgraded [customer/src/app/support/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/support/page.tsx) (`New Ticket` / `My Tickets` pill toggle, curved burnt-orange mobile header with back button, topic pills) and [admin/src/app/support/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/support/page.tsx) (`Support Desk` KPI cards, mobile cards + desktop table, skeleton loading, `z-[60]` inspect modal).
  - **Android Tauri Camera Permission**: Added `android.permission.CAMERA` to [AndroidManifest.xml](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/AndroidManifest.xml), preserved `PermissionsBridge` in [proguard-rules.pro](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/proguard-rules.pro), implemented `WebChromeClient.onPermissionRequest`, `onRequestPermissionsResult`, and `AndroidPermissions` JS bridge in [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt), and integrated pre-flight Android camera prompting inside [wallet/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/wallet/page.tsx).
  - **Dependency Upgrades**: Updated Next.js (`16.5.3`), React (`19.3.1`), `@supabase/supabase-js` (`2.121.0`), `lucide-react` (`1.97.0`), `tailwind-merge` (`3.7.3`), `@tauri-apps/cli` (`2.13.1`), `hono` (`4.13.28`), `@aws-sdk/client-s3` / `s3-request-presigner` (`3.1199.0`), `@cloudflare/workers-types`, `wrangler` (`4.177.0`), and toolchain types across `customer/`, `admin/`, and `backend/`.
- **Fixed Staff Dashboard Order Count Cap (`50`) & Smoothed Admin UI/UX Navigation (`2026-12-30`, `admin/`, `backend/`)**:
  - Updated `GET /api/v1/admin/orders` in [adminOrders.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/adminOrders.ts) to support `all=true` (paginating across 1,000-row batches cleanly without caps) and return `placed_count` and `collected_count` inside `pagination`.
  - Updated [staff/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/staff/page.tsx) to fetch `/api/v1/admin/orders?date=today&all=true` instead of `?limit=50`, [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/page.tsx) to fetch `?date=today&all=true` (reading `pagination.placed_count` instead of `?limit=6`), and [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/orders/page.tsx) to fetch `?date=...&all=true`.
  - Created [AdminPageSkeleton.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminPageSkeleton.tsx), added GPU-composited smooth page/modal entrance keyframes and `.admin-skeleton` shimmer in [globals.css](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/globals.css), updated [loading.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/loading.tsx) and internal admin pages (`page.tsx`, `staff/page.tsx`, `orders/page.tsx`, `inventory/page.tsx`, `scan/page.tsx`, `menu/page.tsx`, `financial/page.tsx`, `staff-requests/page.tsx`, `support/page.tsx`, `recharge/page.tsx`, `developer/page.tsx`, `categories/page.tsx`) to use non-blocking sidebar skeletons and smooth transitions instead of flashing the full-screen splash, refined [AdminSidebar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/AdminSidebar.tsx) with scrollable vertical nav and frosted mobile dock, and replaced `alert(...)` on Excel export in [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/page.tsx) with an inline dismissible error banner.
- **Fixed Active Order QR False-Expiry & Tauri Android OTA Bundle Delivery (`2026-12-30`, `customer/`, `admin/`, `backend/`, `supabase/`)**:
  - Updated `public.verify_qr_token` in [20261230000000_fix_verify_qr_token_expiry.sql](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/supabase/migrations/20261230000000_fix_verify_qr_token_expiry.sql) and [0022_fix_verify_qr_token_expiry.sql](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/migrations/0022_fix_verify_qr_token_expiry.sql) to prioritize active uncollected rows (`ORDER BY (active uncollected), created_at DESC LIMIT 1`) and advance the `daily_cutoff` expiry date by `+1 day` when an order is created at or after the IST cutoff time.
  - Updated `isOrderQrExpired` in [backend/src/utils/orderExpiry.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/utils/orderExpiry.ts) and [customer/src/lib/orderExpiry.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/lib/orderExpiry.ts) with the same post-cutoff rollover guard, made `POST /api/v1/admin/orders/:id/collect` in [adminOrders.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/adminOrders.ts) honor `getQrExpiryConfig()`, removed hardcoded `22:00` client expiry fallbacks from [scan/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/scan/page.tsx) and [staff/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/staff/page.tsx), and added server-authoritative `is_expired`, `server_now`, and `qr_expiry_config` fields to `GET /api/v1/orders/:id` and `/receipt` consumed by [orders/track/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/track/page.tsx) and [orders/receipt/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/receipt/page.tsx).
  - Hardened release APK WebView bridges in [proguard-rules.pro](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/proguard-rules.pro) and updated [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt) to forward all `RustWebViewClient` lifecycle callbacks, return 6-arg `WebResourceResponse` headers (`200 OK`, `Cache-Control: no-store`, CORS), follow HTTP redirects with `User-Agent`, unwrap nested `out/index.html` ZIP structures, clear WebView cache on OTA reload while returning to the app origin, expose `lastError`/`lastSyncAt`/`isSyncing`/`forceSyncOta`, and wire diagnostics into [OtaUpdateBridge.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/OtaUpdateBridge.tsx), [settings/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/settings/page.tsx), and [DeveloperOtaTab.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/DeveloperOtaTab.tsx) (**Test Live Manifest**).
- **Eliminated Excess Mobile Header-to-Content Gap Across Customer Pages (`2026-12-30`, `customer/`)**:
  - Replaced `space-y-*` container wrappers with `flex flex-col gap-*` across [menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/menu/page.tsx), [cart/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/cart/page.tsx), [checkout/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/checkout/page.tsx), [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/page.tsx), [orders/track/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/track/page.tsx), [support/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/support/page.tsx), and [wallet/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/wallet/page.tsx) (plus tightened mobile top padding `pt-3.5`) so `display: none` desktop hero blocks (`hidden md:block`) no longer trigger double top margins below the mobile header/category rail.
- **Native Android Safe-Area Container Framing (`MainActivity.kt`, `ThemeContext.tsx`) (`2026-12-30`, `customer/`)**:
  - Updated [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt) (`setupNativeSystemBarFraming`) to frame Tauri's `android.R.id.content` WebView container cleanly below Android's status/notification/cutout bars and above navigation icon/gesture/IME bars using native `WindowInsetsCompat` margins with dedicated top (`#FF683B` / `#FAFAF9` / `#0D0E12`) and bottom (`#FAFAF9` / `#0D0E12`) backdrop strips synced via `SystemBarsBridge.setSystemBarAppearance` from [ThemeContext.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/context/ThemeContext.tsx), eliminating top/bottom system bar UI overlaps without double-padding CSS variables.
- **Admin Dashboard Print Sheet Date & Timeframe Selector Modal (`2026-12-30`, `admin/`)**:
  - Created [PrintSheetModal.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/PrintSheetModal.tsx) and added `fetchAndPrintSalesSheet` in [thermalReceipt.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/lib/thermalReceipt.ts) allowing admins on [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/page.tsx) to pick **Today**, **Yesterday**, **Selected Date**, or **Selected Timeframe** before printing the 80mm thermal sales sheet.
- **Cart Mobile Header Back Button Removal (`2026-12-30`, `customer/`)**:
  - Removed the redundant back button from [cart/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/cart/page.tsx) mobile header since Cart is accessible directly in [MobileBottomNav.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/MobileBottomNav.tsx) and [Navbar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/Navbar.tsx).
- **Customer Self-Hosted Font System (`Bricolage Grotesque` + `DM Sans` + `JetBrains Mono`) (`2026-12-30`, `customer/`, `docs/`)**:
  - Removed the unused external `Quicksand` Google Fonts `@import` in [globals.css](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/globals.css) and configured self-hosted `.woff2` variables (`--font-display`, `--font-sans`, `--font-mono`) via `next/font/google` in [layout.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/layout.tsx) and [tailwind.config.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/tailwind.config.ts) for identical offline rendering across Web, Tauri Android APK, and OTA bundles.
  - Mapped `h1, h2, h3, .font-display` to **Bricolage Grotesque**, set UI body text and prices/timers/quantities across [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx), [menu/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/menu/page.tsx), [cart/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/cart/page.tsx), [checkout/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/checkout/page.tsx), [wallet/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/wallet/page.tsx), [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/page.tsx), [orders/track/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/track/page.tsx), [profile/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/profile/page.tsx), and shared controls to **DM Sans** with `tabular-nums`, and reserved **JetBrains Mono** (`font-mono`) strictly for order IDs, OTPs, and thermal receipts.
  - Archived drop-in **Option 1 (`Plus Jakarta Sans`)** and **Option 3 (`Manrope`)** configurations in [docs/backups/font_options_backup_2026_12_30.md](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/docs/backups/font_options_backup_2026_12_30.md).
- **Crash-Proof Server-Side OTA Web Bundle System, Play Store Update Prompt & Cancel/Refund Removal (`2026-12-30`, `customer/`, `admin/`, `backend/`, `docs/`)**:
  - Added crash-safe local-cached Over-The-Air (`ota`) static bundle delivery to [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt) (`OtaUpdaterBridge` + `WebViewClient.shouldInterceptRequest` + SHA-256 verification + Zip Slip traversal guard + 15-second / 2-failure boot-loop rollback watchdog + automatic cleanup on native APK version upgrades), paired with [OtaUpdateBridge.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/OtaUpdateBridge.tsx), [layout.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/layout.tsx), and [publish-ota.mjs](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/scripts/publish-ota.mjs).
  - Added [otaConfig.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/utils/otaConfig.ts), public `GET /api/v1/store-status/ota-manifest` & `GET /api/v1/store-status/ota-bundle/*` in [storeStatus.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/storeStatus.ts), developer-only `GET/PATCH /api/v1/admin/system/ota-config` & `POST /api/v1/admin/system/ota-upload` in [admin.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/admin.ts), [DeveloperOtaTab.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/components/DeveloperOtaTab.tsx) inside [developer/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/developer/page.tsx), [ota_updates.test.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/tests/ota_updates.test.ts), and full engineering reference [OTA_IMPLEMENTATION.md](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/docs/OTA_IMPLEMENTATION.md).
  - Updated [AppUpdatePrompt.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/AppUpdatePrompt.tsx), `AppUpdaterBridge.openPlayStore` in [MainActivity.kt](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src-tauri/gen/android/app/src/main/java/xyz/shibili/campus/cafeteria/MainActivity.kt), and [notifications.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/notifications.ts) so configuring `google_play_url` prompts Tauri Android users with **Update on Play Store** (`market://` with HTTPS fallback) whenever `latest_version` exceeds installed `versionName`.
  - Permanently removed admin Cancel & Refund to Wallet controls, modal, `CANCELLED` stage filter, `POST /api/v1/admin/orders/:id/cancel` route, and `cancelPaidOrderToWallet` from [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/orders/page.tsx), [adminOrders.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/adminOrders.ts), [walletLedger.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/lib/walletLedger.ts), [terms/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/terms/page.tsx), and [payment-faq/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/payment-faq/page.tsx).
- **Order Count Integrity, Webhook Race Fix & Thermal Receipt Print Stabilization (`2026-12-29`, `customer/`, `backend/`, `admin/`)**:
  - Updated [CartContext.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/context/CartContext.tsx) with per-item async lock serialization (`enqueueItemOp`), optimistic planned-quantity tracking (`pendingQtyRef`), sequence guards, and synchronous refs (`latestItemsRef`, `expiresAtRef`) so rapid `+`/`-` taps never overwrite or desync locked item counts.
  - Updated [checkout/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/checkout/page.tsx) to lock quantity steppers while order submission or pending Tauri verification is active and clear stale `PENDING_WEB_ORDER_KEY` state before creating a new order.
  - Updated [razorpayOrderPayment.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/lib/razorpayOrderPayment.ts) and [orders.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/backend/src/routes/orders.ts) to eliminate concurrent webhook/verification races before deleting `rzp_intent` (backfilling missing `order_items` and running `sanitizeReceiptItems` across raced and already-paid orders), enforce `line_total === unit_price * quantity`, and replace 4-character `Math.random()` UTC order numbers with collision-checked 6-character crypto-random IST order numbers (`generateUniqueOrderNumber`).
  - Updated [printer/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/printer/page.tsx) and [thermalReceipt.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/lib/thermalReceipt.ts) to serialize hardware ESC/POS sends (`enqueueEscPosPrint`), avoid duplicate PNG re-renders, await DOM frame commits plus `<img>` decoding (`waitForPrintAreaReady`) before calling `window.print()`, sum total item quantities in `recentBills`, and widen `80mm` `QTY x RATE` and `TOTAL` column clearance.
- **10% White Glassmorphic Overlay Steppers, Splash-Free Skeleton Navigation & Order Track / Receipt Redesign (`2026-12-29`, `customer/`)**:
  - Updated [DishCartControl.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/DishCartControl.tsx) `overlay` stepper pill to translucent `bg-white/10 backdrop-blur-md border-white/25` and improved `+` icon visibility on max-stock/disabled states (`bg-white/15 border-white/25 text-white/75`).
  - Removed blocking `CustomerLoadingScreen` interruptions from [loading.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/loading.tsx), [StoreStatusGuard.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/StoreStatusGuard.tsx), [page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/page.tsx), and [checkout/success/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/checkout/success/page.tsx), replacing them with instant route-matching skeleton placeholders while still enforcing closed-canteen gating when `StoreStatusContext` resolves closed.
  - Audited and redesigned [orders/track/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/track/page.tsx) and [orders/receipt/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/receipt/page.tsx) with curved burnt-orange mobile header + circular navigation/action pills, `No. XXXX` counter-token hero card, 15-second + focus live status auto-refresh while `ORDER_PLACED`, `rounded-full` stage steps, grouped item list, and screen-only receipt toolbar skeletons (keeping `80mm` thermal `@media print` intact).
- **Customer Floating Checkout Pill Bar, Orders Page Redesign & Rounded-Full UI Polish (`2026-12-29`, `customer/`)**:
  - Created shared [FloatingCartBar.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/FloatingCartBar.tsx) styling the floating cart bar across Home (`/`), Menu (`/menu`), and Cart (`/cart`) after the rounded-full Checkout bar (`Total` / timer + full-pill orange CTA).
  - Preserved the 4-destination [MobileBottomNav.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/components/MobileBottomNav.tsx) (`Home`, `Menu`, `Cart`, `Profile`) with upgraded frosted glass/smooth indicator polish, removed the duplicate Settings row in [profile/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/profile/page.tsx) (keeping the header gear icon), and added a circular Back button to [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/page.tsx).
  - Renamed Home's `All Categories` section heading (`/` in `customer/src/app/page.tsx`) to `Dishes` and removed the item count badge from the section header.
  - Redesigned [orders/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/orders/page.tsx) with a burnt-orange queue status header, prominent `Order placed` counter-token hero cards (`Show this at the counter`, itemized totals, full-width `View details` pill), and a grouped `Past orders` thumbnail card resolving dish photos via `/api/v1/menu`.
  - Standardized pill inputs, alert chips, payment rows, modals, and `transition-all duration-200 ease-out` feedback across Cart, Checkout, Wallet, Profile, Settings, Menu, and Home.
- **Customer Mobile-First UX Redesign, Unified Add Controls, Locked Top Categories & Tauri Android Top Safe-Area Inset (`2026-12-29`, `customer/`, `docs/backups/`)**:
  - Saved a complete pre-redesign file snapshot in `docs/backups/pre_ux_redesign_2026_12_29/` referencing base commit `dea639b`.
  - Updated `MainActivity.kt`, `customer/src/app/globals.css`, and `customer/src/context/ThemeContext.tsx` to read real device `WindowInsetsCompat.Type.statusBars() | displayCutout()` via `ViewCompat.setOnApplyWindowInsetsListener` inside Tauri Android only (leaving web and PWA `0px`), injecting `--tauri-safe-top` / `--tauri-safe-bottom` CSS custom properties, utility classes (`.pt-tauri-header`, `.pt-tauri-compact`, `.pt-tauri-page`, `.pt-tauri-only`), and dynamic light/dark status-bar icon contrast via `SystemBarsBridge` without obstructing mobile notification bars.
  - Created shared `DishCartControl.tsx` and `DishDetailSheet.tsx` (`customer/src/components/`) delivering unified large right-side `rounded-full` icon-only `+` add buttons, circular `- qty +` steppers, and quick dish preview sheets across Home (`/`), Search, Popular cards, and Menu (`/menu`).
  - Updated `customer/src/app/page.tsx` and `customer/src/app/menu/page.tsx` to pin the top mobile header, search bar, and category strip (`sticky top-0 z-30`) so page scrolling stays locked until the top Categories section on Home and quick category chips stay fixed on Menu, with skeleton loaders while fetching.
  - Redesigned `customer/src/app/cart/page.tsx` and `customer/src/app/checkout/page.tsx` with compact grouped `"Held for you, then released"` item cards, soft-peach pill steppers, standalone `+ Add more dishes` pills, streamlined payment method selection, and fixed bottom `Total` + primary CTA pill docks (hiding `MobileBottomNav` during `/checkout`).
  - Redesigned `customer/src/app/wallet/page.tsx` into a focused single-column layout featuring the burnt-orange curved back-button header, `Available balance` card, centered `Show this to add money` QR card, and full-width `Recharge a friend` pill button.
  - Streamlined `customer/src/app/profile/page.tsx`, `customer/src/app/settings/page.tsx`, and `customer/src/app/orders/page.tsx` with compact navigation shortcut rows, labeled `System`/`Dark`/`Light` theme toggles, top `Today` / `Past` order tabs with direct `QR Pass` pills, and skeleton loading states; applied Tauri safe-area clearance across `WelcomeLanding.tsx`, `CanteenClosedView.tsx`, `login`, `signup`, `support`, `orders/track`, and `orders/receipt`.
- **Comprehensive Backend REST Endpoint Verification Suite (`2026-12-28`, `backend/tests/all_endpoints.test.ts`)**:
  - Added unified endpoint sweep suite `backend/tests/all_endpoints.test.ts` exercising 116 endpoint invocations across root/health/meta, auth, public catalog & store status, notifications, Cloudflare R2 uploads, cart locks/pause/resume, closed-loop wallet & friend recharge, customer orders & faculty Pay Later flows, support tickets, Razorpay webhooks, and admin/operations/reports/developer endpoints (`15` test files / `141` Vitest tests passing cleanly alongside `tsc --noEmit`).
- **Automated Month-End Multi-Sheet Report Email, Dev Timeframe Workbook Download & Safe Order Archival (`2026-12-28`, `supabase/migrations/`, `backend/`, `admin/`)**:
  - Added migration `supabase/migrations/20261228000000_monthly_archive_and_order_purge.sql` (`backend/migrations/0021_monthly_archive_and_order_purge.sql`) updating `payments.order_id` to `ON DELETE SET NULL`, updating `prevent_wallet_tx_mutation` so FK `ON DELETE SET NULL` keeps financial columns strictly immutable when old orders are removed, and adding `public.purge_orders_in_window` (preserving unpaid `pay_later` dues).
  - Extended `backend/src/lib/mailer.ts` with RFC 2045/2046 MIME `multipart/mixed` file attachment encoding, and created `backend/src/lib/monthlyWorkbook.ts` building a single 6-sheet Google Sheets / Excel `.xlsx` workbook (`Summary`, `Order Logs`, `Item Sales`, `Payment Logs`, `Wallet Ledger`, `Pay Later` — excluding user PII and system logs).
  - Wired automated `00:00 IST` month-end execution in `backend/src/index.ts` sending the ended month's workbook to all `developer` and `admin` emails and purging strictly the previous month of the ended month (`M - 1`) ONLY after confirming email delivery succeeded.
  - Added `GET /api/v1/admin/system/payments-workbook`, `GET /api/v1/admin/system/monthly-archive-status`, and `POST /api/v1/admin/system/monthly-archive-run` (`backend/src/routes/admin.ts`), mounted a timeframe selector (`Single Day`, `Month`, `7-Day Week`, `Custom Range`, `All Time`) + **Download Sheet (.xlsx)** & archive status card inside Developer **Payments** (`admin/src/app/developer/page.tsx`), and verified with `backend/tests/monthly_archive.test.ts`.
- **Wallet Checkout Fix, Unified Non-Expiring Wallet QR, Recharge Popups, Financial Ledger Move & Admin Mobile Fixes (`2026-12-28`, `backend/`, `customer/`, `admin/`, `docs/backups/`)**:
  - Fixed Cafeteria Wallet checkout bug in `customer/src/app/checkout/page.tsx`: unwrapped `json.data.wallet?.balance_paise` instead of `undefined` top-level `balance_paise`, moved the insufficient-balance check before order creation, and ensured paid wallet orders redirect smoothly to `/checkout/success`; updated wallet payment indicators in `orders/page.tsx`, `orders/receipt/page.tsx`, and `ReceiptPrinterAnimation.tsx`.
  - Unified wallet QR generation (`backend/src/lib/walletQr.ts`, `wallet.ts`, `adminWallet.ts`) into a single permanent, non-expiring HMAC-SHA256 `CEV-WLT-1.<uid>.<sig>` token (while retaining backward validation for legacy prefixes) that triggers Friend Online Razorpay popup when scanned by another student in `/wallet` or Store Cash popup when scanned by Recharge/Admin/Developer operators in `/recharge`.
  - Simplified `customer/src/app/wallet/page.tsx` to show Balance, Single Permanent Wallet QR, and `Recharge a Friend` camera/image flow opening a Razorpay popup modal; removed `MonthlySpendingChart` from `customer/src/app/profile/page.tsx`; and archived all removed components/code in `docs/backups/removed_wallet_profile_features_backup.md`.
  - Simplified `admin/src/app/recharge/page.tsx` to auto-starting Camera QR Scanner + Upload only (removing COM serial controls, manual token textbox, and inline ledger) with a **Store Cash Recharge Popup Modal**; added automatic Wallet QR redirect from `admin/src/app/scan/page.tsx` (`?token=...`); moved the full **Wallet Recharge Ledger** (`GET /api/v1/admin/wallet/recharges`) into `admin/src/app/financial/page.tsx`; and fixed Admin mobile UI overflow/clipping across `AdminSidebar.tsx`, `page.tsx`, `financial/page.tsx`, `orders/page.tsx`, and `recharge/page.tsx`.
- **Closed-Loop Digital Wallet System, `recharge` Role & Financial Accounting Audit (`2026-12-26`, `supabase/migrations/`, `backend/`, `customer/`, `admin/`)**:
  - Added database migration `supabase/migrations/20261226000000_closed_loop_wallet_and_recharge_role.sql` (mirrored in `backend/migrations/0020_closed_loop_wallet_and_recharge_role.sql`) renaming role `'retail'` -> `'recharge'`, creating `public.wallets` and immutable append-only `public.wallet_transactions` (with mutation-blocking trigger and unique `razorpay_payment_id` / `order_id` constraints), adding `'wallet'` payment method & `'CANCELLED'` order support, allowing `payments.order_id NULL` for wallet top-ups, and creating atomic SQL RPCs `credit_wallet_atomic`, `debit_wallet_for_order`, and `cancel_paid_order_to_wallet`.
  - Implemented dual-mode HMAC-SHA256 QR tokens (`backend/src/lib/walletQr.ts`: `CEV-WST-1...` Store vs `CEV-WFR-1...` Friend with strict `WRONG_QR_MODE` rejection) and atomic ledger wrappers (`backend/src/lib/walletLedger.ts`), plus student wallet endpoints (`backend/src/routes/wallet.ts`), operator recharge endpoints (`backend/src/routes/adminWallet.ts`), webhook-only friend top-up crediting (`backend/src/routes/webhooks.ts`), atomic `'wallet'` food checkout (`backend/src/routes/orders.ts`), and Admin/Developer paid-order cancellation to wallet (`POST /api/v1/admin/orders/:id/cancel` in `backend/src/routes/adminOrders.ts`).
  - Audited and updated `backend/src/routes/reports.ts`: excluded cancelled/refunded orders from stats, exports, and sales sheets; fixed `/funds` SQL/column bug & separated wallet recharges from direct food online collections; separated `wallet_recharge` in `/razorpay-payments`; added `razorpay_food_paise` (direct orders only) and `wallet_spent_paise` to `/today-sales-sheet` and `/sales-sheet`; and added `GET /api/v1/admin/reports/wallet-accounting` tracking (1) Unspent Wallet Liability, (2) Cash Intake (Store Cash vs Online Top-ups), and (3) Realized Food Sales (Direct Razorpay vs Wallet Orders).
  - Created Student Wallet page (`customer/src/app/wallet/page.tsx`) with Store/Friend QR toggle, camera (`BarcodeDetector` + `jsQR`) & image friend scanner, Razorpay web/Tauri top-up (₹10 minimum, ~2%+GST notice), and activity history; integrated `Cafeteria Wallet` into `checkout/page.tsx`, navigation links (`Navbar`, `SidebarDrawer`, `page.tsx`, `profile/page.tsx`), `MonthlySpendingChart`, cancelled-order badges (`orders/page.tsx`, `orders/track/page.tsx`), and legal disclosures (`terms/page.tsx`, `payment-faq/page.tsx`).
  - Renamed `retail` -> `recharge` across `admin/` (`AdminAuthContext`, `AdminSidebar`, `Header`, `developer/page.tsx`, role redirects), built `admin/src/app/recharge/page.tsx` with BOXP BPS700P COM (`serialScanner.ts`) + HID + Camera + Image verification and IST recharge history (matching `/verify-store-qr`, `/recharge` `qr_token`, and `/recharges` contracts cleanly), added Cancel & Refund modal to `admin/src/app/orders/page.tsx`, added `Fund through Razorpay` + `Wallet Spent` to `thermalReceipt.ts` & `DeveloperPrintDatasheetTab.tsx`, and added **Wallet Accounting** & filters to `admin/src/app/financial/page.tsx`.
  - Scoped customer notifications (`NotificationProvider` & `NotificationBell`) exclusively to Tauri Android app sessions (`useIsTauriApp()`) so standard web and webapp browsers do not poll or show notification controls.
- **Admin Orders Today Default & Past Date Selector (`2026-12-24`, `backend/src/routes/adminOrders.ts`, `admin/src/app/orders/page.tsx`)**:
  - Added IST calendar-day `date` filtering (`today` or `YYYY-MM-DD`, returning `400 INVALID_DATE` on malformed dates) to `GET /api/v1/admin/orders` and exposed `pagination.date`.
  - Updated `admin/src/app/orders/page.tsx` to load only today's IST orders by default and added a `Today` / `Date Mode` toggle with `Yesterday` quick select and calendar `<input type="date">` picker for reviewing past days' orders.
- **Permanent Cloudflare R2 Storage Migration & Low-Size WebP Optimization (`2026-12-24`, `backend/`, `admin/`)**:
  - Switched backend default and active `STORAGE_PROVIDER` permanently to Cloudflare R2 (`'r2'`) across `backend/src/lib/storage/index.ts`, `backend/wrangler.toml`, `backend/.dev.vars`, and `GET /api/v1/admin/system/diagnostics` (plus updated storage telemetry card in `admin/src/app/developer/page.tsx`).
  - Upgraded `R2StorageProvider` (`backend/src/lib/storage/r2Provider.ts`, `types.ts`) and `backend/src/routes/uploads.ts` to enforce `image/webp` uploads, resolve single-bucket `R2_BUCKET_NAME` cleanly in `verifyObject` and `deleteObject`, add `POST /api/v1/uploads/direct` fallback + `GET /api/v1/uploads/media/*` edge-cached R2 proxy with `public, max-age=31536000, immutable`, disable `/mock-sink` in production, and auto-delete replaced/removed `food/` R2 objects in `backend/src/routes/menu.ts`.
  - Upgraded `convertAndOptimizeToWebp` and `uploadOptimizedFoodImage` (`admin/src/lib/imageUpload.ts`) plus `admin/src/app/menu/page.tsx` to convert any uploaded image format to `<= 160 KB` (`1080px` max dimension, progressive quality & scale passes) WebP, display compression savings feedback, store relative keys, and fall back automatically from presigned R2 `PUT` to `POST /api/v1/uploads/direct`.
  - Added `backend/scripts/migrate-supabase-to-r2.mjs` to download existing Supabase `food-images` assets, optimize them into `<= 160 KB` `.webp` images inside R2 `cafeteriacev`, verify via `HeadObjectCommand`, and update `menu_items.image_key` once `R2_PUBLIC_URL` serves HTTP 200; updated `backend/tests/storage.test.ts` and `backend/tests/phase3.test.ts`.
- **Duplicate Receipt Items Prevention, SQL Deduplication & Atomic Order Items Guard (`supabase/migrations/20261218000000_deduplicate_order_items.sql`, `backend/`, `admin/src/app/printer/page.tsx`)**:
  - Added migration `20261218000000_deduplicate_order_items.sql` to clean duplicate `order_items` rows, enforce `uq_order_items_order_menu_item` (`UNIQUE (order_id, menu_item_id) WHERE menu_item_id IS NOT NULL`), and introduce `public.insert_order_items_once` using `pg_advisory_xact_lock` so concurrent `verify-payment`, `webhooks.ts`, and `reconcile` requests never double-insert order items.
  - Added `ensureOrderItemsRecorded` and `sanitizeReceiptItems` (`backend/src/lib/razorpayOrderPayment.ts`), merged duplicate `menu_item_id` entries in `POST /api/v1/orders` (`backend/src/routes/orders.ts`), guarded `webhooks.ts` backfills, and sanitized receipt item arrays across `adminOrders.ts` (`/receipt`, `/verify-qr`, `/collect-qr`, `/:id/collect`, `/`, `/:id`) and `orders.ts` (`/me`, `/verify-payment`, `/intent-status`, `/reconcile-pending`, `/:id`, `/:id/receipt`).
  - Added defensive item deduplication inside `toThermalInput` and a `3.5s` duplicate-token cooldown in `processScannedToken` (`admin/src/app/printer/page.tsx`).
- **Admin Total Revenue Date Filter, Full Payment Details & 20-Item Infinite Scroll (`backend/src/routes/reports.ts`, `admin/src/app/financial/page.tsx`)**:
  - Updated `getDateRangeBounds` (`parseIstBoundary`) and `GET /api/v1/admin/reports/payments` in `backend/src/routes/reports.ts` to filter IST date windows (`today`, `7d`, `30d`, `all`, `custom` `from`/`to`), method, status, and search queries, exclude abandoned unpaid online rows, return full-range server-computed KPI totals (`summary`: `total_collected_paise`, `razorpay_paid_paise`, `pay_later_settled_paise`, `pay_later_unpaid_paise`, `total_count`), enrich rows with `order_items`, `profiles`, and `public.payments` gateway references, and paginate cleanly at `limit=20` with `offset`, `total_count`, and `has_more`.
  - Upgraded the **Total Revenue** tab in `admin/src/app/financial/page.tsx` with IST date filter presets & custom date range inputs, method/status filters, Excel export sync (`handleExportExcel`), server-accurate KPI cards, full-detail table columns with explicit `Asia/Kolkata` formatting, a **Full Payment Details** inspection modal (`inspectingRecord`) with itemized breakdown & receipt link, and `IntersectionObserver` bottom infinite scrolling loading 20 items per batch with a loading spinner and manual fallback trigger.
- **Debited Razorpay Payment Order Recovery & Schema Alignment (`backend/`, `customer/`)**:
  - Added `fetchRazorpayOrderPayments` (`backend/src/lib/razorpay.ts`), `reconcileRazorpayOrderIntent`, and `reconcileUserPendingIntents` (`backend/src/lib/razorpayOrderPayment.ts`) to query Razorpay directly (`GET /v1/orders/:id/payments`) and materialize paid intents even when mobile browser UPI/3DS redirects reload tabs or delay webhooks.
  - Updated `POST /api/v1/orders` (`backend/src/routes/orders.ts`) to fail closed (`500 INTENT_PERSIST_FAILED`) if `store_settings` intent persistence errors, updated `POST /api/v1/orders/cancel-intent` and `GET /api/v1/orders/intent-status/:razorpayOrderId` to check Razorpay and materialize captured/authorized payments before cancelling/returning status, added `POST /api/v1/orders/reconcile-pending`, and integrated user intent reconciliation into `GET /api/v1/orders/me`.
  - Aligned `payments` inserts/updates (`razorpayOrderPayment.ts`) and `payment_webhook_events` (`backend/src/routes/webhooks.ts`) with migration columns (`status`, `payment_method`), removing invalid `provider`/`payload`/`processing_status` writes and safeguarding `order_items` backfill.
  - Updated `customer/src/app/checkout/page.tsx` and `customer/src/app/orders/page.tsx` to persist Web `rzp_order` sessions (`cafteria_pending_web_order`), refresh live Supabase tokens via `supabase.auth.getSession()`, auto-reconcile on return/`focus`/`visibilitychange`, and stop `modal.ondismiss` / `payment.failed` from deleting active intents while UPI/bank authorization may still settle.
- **Notification Auto-Hide on Read, Auth-Only Web Gate & Support Ticket Pipeline Fix (`backend/`, `customer/`)**:
  - Updated `NotificationProvider` (`customer/src/context/NotificationContext.tsx`) and `NotificationBell` (`customer/src/components/NotificationBell.tsx`) so notifications only poll and display when authenticated (`user && session.access_token`) and immediately remove read notifications from the list and unread count via `markAsRead` (card click, toast click, or individual dismiss `X`) and `markAllAsRead`, persisted in `localStorage`.
  - Gated `GET /api/v1/notifications/feed` behind `requireAuth` (`backend/src/routes/notifications.ts`) so unauthenticated requests return `401`.
  - Hardened `POST /api/v1/support` (`backend/src/routes/support.ts`), `mailer.ts` (`backend/src/lib/mailer.ts`), and `customer/src/app/support/page.tsx` with explicit `VALIDATION_ERROR` formatting, optional Bearer `user_id` extraction, parallel SMTP dispatch with `7000ms` socket timeout and safe `STARTTLS` upgrade error handling, client-side length validation, and non-JSON/Zod error parsing.
- **Cart Timer Preservation & Checkout Pause/Resume, Post-Payment Receipt Animation Smoothing, Customer Monthly Spending Graph & Notification System (`customer/`, `admin/`, `backend/`, `supabase/migrations/`)**:
  - **Cart Timer Lock Preservation & Razorpay Checkout Pause/Resume (`supabase/migrations/20261216000000_cart_timer_pause_and_notifications.sql`, `backend/src/routes/cart.ts`, `customer/src/context/CartContext.tsx`, `customer/src/app/cart/page.tsx`, `customer/src/app/checkout/page.tsx`)**:
    - Updated `public.lock_cart_item` SQL RPC so adding, updating, or removing items reuses the caller's existing earliest active lock `expires_at` rather than extending the 5-minute countdown, and added `public.pause_cart_locks` / `public.resume_cart_locks` RPCs backed by `POST /api/v1/cart/pause` and `POST /api/v1/cart/resume`.
    - Updated `CartContext` (`CartProvider`) to anchor `expiresAt` on first item addition until empty or expired, persist `pausedRemainingMs` (`cafteria_cart_paused_remaining_ms`) during Razorpay checkout (`pauseTimer()` before modal/SDK/browser handoff and `resumeTimer()` on dismiss/failure/return), and render the paused timer banner state on `/cart`.
  - **Smooth Post-Payment Receipt Printing Transition (`customer/src/components/ReceiptPrinterAnimation.tsx`, `customer/src/app/checkout/page.tsx`, `customer/src/app/checkout/success/page.tsx`)**:
    - Cached verified checkout orders in `sessionStorage` (`cafteria_receipt_preview_<orderId>`) and switched to `router.replace(...)` so `/checkout/success` mounts `ReceiptPrinterAnimation` immediately without a `CustomerLoadingScreen` flash.
    - Updated `ReceiptPrinterAnimation` to use GPU-composited `translate3d` / `willChange: 'transform'`, removed competing opacity transitions and slot z-index overlaps, and stabilized the completion timer hook (`onCompleteRef` keyed on `[order.id]`).
  - **Customer Profile Monthly Spending Graph (`backend/src/routes/orders.ts`, `customer/src/components/MonthlySpendingChart.tsx`, `customer/src/app/profile/page.tsx`)**:
    - Added `GET /api/v1/orders/me/monthly-spending?months=6|12` (positioned before `/:id`) returning IST-bucketed monthly spending split into `onlinePaise` vs `payLaterPaise`, total range spend, current vs prior month totals, and order counts.
    - Created interactive `MonthlySpendingChart` (`6M` / `12M` toggle, month-by-month comparison bars, online vs Pay Later breakdown) and mounted it on `/profile`.
  - **Admin Razorpay Ledger Fix, Pagination Cap Removal, Square QR Scanners, Menu Search & Developer Payments Overhaul (`backend/`, `admin/`)**:
    - Added paginated `fetchAllRazorpayPayments` (`backend/src/lib/razorpay.ts`), chunked `fetchAllQueryRows` (`backend/src/routes/reports.ts`), raised `GET /api/v1/admin/orders` default limit from `50` to `200` (max `1000`) with `pagination.total_items_count` (`backend/src/routes/adminOrders.ts`), and cross-referenced Razorpay gateway records with DB `orders`/`payments` by `razorpay_order_id` while subtracting `amount_refunded` for net captured totals (`backend/src/routes/reports.ts`, `backend/src/routes/admin.ts`).
    - Updated `admin/src/app/financial/page.tsx` (full-range paginated fetch, dynamic `filteredRazorpay` net totals, `Asia/Kolkata` formatting, Pay Later settlement & refund indicators, spelling fixes), `admin/src/app/page.tsx` (removed `count=50` cap and fixed `Received` typo), and `admin/src/app/orders/page.tsx` (`limit=500` + live total orders & items header counts).
    - Converted camera scanner preview frames in `admin/src/app/scan/page.tsx` and `admin/src/app/staff/page.tsx` to square `aspect-square` viewports.
    - Added a live Search Bar filtering dishes & categories in `admin/src/app/menu/page.tsx`, and upgraded Developer Console **Payments** (`admin/src/app/developer/page.tsx`) with a live search & sync bar, KPI summary cards, enriched Gateway & DB tables, and **Razorpay Webhook Events** inspection.
  - **Configurable Customer Notifications & Android Native Tray Bridge (`backend/`, `admin/`, `customer/`)**:
    - Seeded `app_notification_config` and `app_notification_announcements` in `store_settings`, added `backend/src/utils/notificationConfig.ts`, `GET /api/v1/notifications/feed` (`backend/src/routes/notifications.ts`), and Developer endpoints (`GET/PATCH /api/v1/admin/system/notification-config`, `POST/DELETE /api/v1/admin/system/notifications/announcements` in `backend/src/routes/admin.ts`).
    - Created `DeveloperNotificationsTab` (`admin/src/components/DeveloperNotificationsTab.tsx`) mounted under **Notifications** in `/developer` to toggle individual customer notification categories (`order_updates`, `canteen_status`, `app_updates`, `pay_later_dues`, `announcements`), toggle Android tray alerts, configure poll intervals, and publish/delete custom announcements.
    - Built `NotificationProvider` (`customer/src/context/NotificationContext.tsx`), `NotificationBell` (`customer/src/components/NotificationBell.tsx`) mounted in desktop `Navbar` and mobile Home header, plus native Android `NotificationBridge` (`window.AndroidNotifications`) and `POST_NOTIFICATIONS` support in `customer/src-tauri/gen/android/.../MainActivity.kt` & `AndroidManifest.xml`.
- **Support Developer Email Delivery Fix (`backend/src/lib/mailer.ts`, `backend/src/routes/support.ts`, `backend/src/routes/admin.ts`)**:
  - Awaited `sendTicketCreatedEmails` inside `POST /api/v1/support` (instead of an unawaited floating promise that Cloudflare Workers terminated upon returning `201`) and returned non-fatal `email_status` telemetry (`developer_notified`, `user_notified`, `error`).
  - Fixed `sendRawSmtp` on port `587` where post-`STARTTLS` `EHLO` reset `step = 1` without setting an active-TLS flag and looped `STARTTLS` repeatedly (`isTlsActive` guard added).
  - Normalized SMTP `DATA` line endings to CRLF (`\r\n`), added RFC 5321 leading-dot stuffing (`..`), added multi-recipient `RCPT TO` support (`DEVELOPER_EMAIL`), escaped interpolated HTML ticket fields, added `Reply-To` pointing to the ticket reporter, sent developer alerts before customer confirmations sequentially, and surfaced `smtp_configured` / `developer_email_target` in `GET /api/v1/admin/diagnostics`.
- **Unified Plate & Orbiting Cutlery Loading Screen (`customer/`, `admin/`)**:
  - Updated `customer/src/components/CustomerLoadingScreen.tsx`, created `admin/src/components/AdminLoadingScreen.tsx` and `admin/src/app/loading.tsx`, and added `@keyframes plateOrbitSpin` / `.animate-plate-orbit` in `customer/src/app/globals.css` and `admin/src/app/globals.css`.
  - Built the new loading animation from the supplied SVG layers (`Ellipse 229` outer plate rim, `Ellipse 230` recessed inner-shadow plate center, and `Path 0` spoon-and-fork trails spinning smoothly clockwise around the exact geometric center with directional soft drop-shadow) over the warm amber-to-coral vertical gradient (`from-[#FF9C3B] via-[#FF7337] to-[#FF4C33]`).
  - Wired `CustomerLoadingScreen` into `customer/src/app/page.tsx` (`authLoading`), `loading.tsx`, `StoreStatusGuard.tsx`, and `checkout/success/page.tsx`, and wired `AdminLoadingScreen` into `admin/src/app/loading.tsx` and full-screen auth/privilege verification guards (`page.tsx`, `staff/page.tsx`, `developer/page.tsx`, `financial/page.tsx`, `menu/page.tsx`, `categories/page.tsx`, `staff-requests/page.tsx`, `support/page.tsx`).
- **Menu Stock Mode Relocation, Enlarged Inventory Controls, Daily Reset Hardening, Developer Financials Link & APK Auto-Updater (`admin/`, `backend/`, `customer/`, `supabase/migrations/`)**:
  - Moved `Unlimited` vs `Stock` (`track_inventory`) switching permanently out of `admin/src/app/inventory/page.tsx` into `admin/src/app/menu/page.tsx` (added interactive pill toggles directly on mobile dish cards, desktop menu rows, Add Dish form, and Edit Dish modal), restricted `PATCH /api/v1/admin/menu/:id` `track_inventory` changes to `admin`/`developer`, and rejected `track_inventory` mutations on `PATCH/PUT /api/v1/admin/inventory/:menuItemId`.
  - Updated `admin/src/app/inventory/page.tsx` to display read-only `Mode: Stock` / `Mode: Unlimited` badges on cards and inside the edit modal, and enlarged the Stock Quantity stepper/input box (`h-12 sm:h-14`, full-width flex layout) for easier touch operation.
  - Added `supabase/migrations/20261212000000_harden_daily_stock_reset.sql` (`reset_daily_category_stock` with `FOR UPDATE` IST-date idempotency lock explicitly preserving `track_inventory` while resetting only `stock_quantity = 0` & `is_available = false` for tracked items) and fixed `backend/src/routes/storeStatus.ts` to trigger catch-up reset even when `last_daily_reset_date` is empty.
  - Added **Financials** (`/financial`) link to `AdminSidebar` (`admin/src/components/AdminSidebar.tsx`) for `developer` role.
  - Added `notify_update` boolean to `AppDownloadConfig` (`backend/src/utils/appDownloadConfig.ts`, `backend/src/routes/admin.ts`) and added **Notify Mobile App Users About This Update** checkboxes to both the Latest Release editor and New Release modal in `admin/src/app/developer/page.tsx`.
  - Implemented in-app APK updater for the Tauri Android app: added `REQUEST_INSTALL_PACKAGES` permission (`customer/src-tauri/gen/android/app/src/main/AndroidManifest.xml`), `AppUpdaterBridge` (`AndroidAppUpdater` JS interface in `MainActivity.kt` reading installed `PackageInfo.versionName`, downloading APKs with redirects & progress callbacks into `FileProvider` cache, opening unknown-apps settings when needed, and launching `ACTION_VIEW` installer), and `AppUpdatePrompt` mounted in `customer/src/app/layout.tsx` (automatically stopping prompts once installed version reaches `latest_version`).
- **Developer Print Datasheet Tab (`admin/src/components/DeveloperPrintDatasheetTab.tsx`, `admin/src/app/developer/page.tsx`, `admin/src/lib/thermalReceipt.ts`, `backend/src/routes/reports.ts`)**:
  - Added `GET /api/v1/admin/reports/sales-sheet` supporting IST filtering across `day`, `hour` (`start_hour`–`end_hour`), `week` (custom start-day to end-day), `month` (`YYYY-MM`), `range` (`start_date`–`end_date`), and multi-select `dates` (`YYYY-MM-DD,...`), reusing shared `aggregateSalesSheet` logic.
  - Built standalone `DeveloperPrintDatasheetTab` component (`admin/src/components/DeveloperPrintDatasheetTab.tsx`) with interactive calendar multi-day selection, basis controls, saved `80mm` printer settings badge (`paperWidthMm`, `printMode`, `copies`, `printMarginMm`, `serialBaudRate`), live 80mm black-and-white receipt preview, and explicit **Saved (Auto)** / **Direct Print (USB/COM)** / **Spool Print (OS)** dispatch switcher.
  - Mounted `DeveloperPrintDatasheetTab` under the **Print Datasheet** tab in `admin/src/app/developer/page.tsx` and upgraded `printTodaySalesSheet` (`thermalReceipt.ts`) with optional `title` and `dispatchOverride` support.
- **No Unpaid Online Orders (Deferred Order Creation Until Payment Verification) & 80mm Today's Sales Sheet Print (`backend/`, `customer/`, `admin/`)**:
  - Updated `POST /api/v1/orders` (`backend/src/routes/orders.ts`) and `completeRazorpayOrderPayment` / `materializeOrderFromIntent` (`backend/src/lib/razorpayOrderPayment.ts`) so `payment_method = 'razorpay'` stores a temporary checkout intent (`rzp_intent:<razorpayOrderId>` in `store_settings`) without creating any `orders` row, `payments` row, or stock deduction until signature + Razorpay gateway verification succeeds (`verify-payment`, `razorpay-callback`, or `webhooks.ts`).
  - Added `POST /api/v1/orders/cancel-intent`, `GET /api/v1/orders/intent-status/:razorpayOrderId`, and filtered legacy unpaid online rows out of `GET /api/v1/orders/me`, `GET /api/v1/admin/orders`, and `backend/src/routes/reports.ts` (`/stats`, `/export`, `/today-sales-sheet`), keeping Faculty `pay_later` unaffected.
  - Updated `customer/src/app/checkout/page.tsx` and `customer/src/app/pay/page.tsx` so cancelled or failed Razorpay/GPay payments call `/cancel-intent`, preserve the user's cart & reset `idempotencyKey`, and clearly report `"Order was not placed"`.
  - Added `GET /api/v1/admin/reports/today-sales-sheet` (`backend/src/routes/reports.ts`) aggregating today's IST sold items, sold counts, single unit rates, per-item total rates (`unit_price * count`), and `total_income_paise`.
  - Added `renderTodaySalesSheetPng`, `buildTodaySalesPlainTextLines`, `printTodaySalesSheet`, and `fetchAndPrintTodaySalesSheet` (`admin/src/lib/thermalReceipt.ts`) with pure B&W logo header (`CAFETERIA CEV`, `TODAY'S SALES SHEET`) on `80mm` receipt paper dispatching directly via paired WebUSB/Serial ESC/POS receipt printer or hidden `80mm auto` print fallback, plus **Print Sheet** buttons beside **Export (.xlsx)** in `admin/src/app/page.tsx` and `admin/src/app/financial/page.tsx`.
- **Animated Coffee Mug Customer Loading Screen (`customer/src/components/CustomerLoadingScreen.tsx`, `customer/src/app/globals.css`)**:
  - Replaced the static spinning-logo loader in `CustomerLoadingScreen` with the warm yellow (`#FFE680`, dark `#12110E`) animated coffee mug splash featuring crisp rounded vector outlines, saucer line & dash, dual opposing-phase animated amber/orange liquid waves inside a clipped white cup cavity (`animate-mug-wave-back` / `animate-mug-wave-front`), and centered `loading ...` text styled with `.font-agile` (`Agile` with rounded geometric `Quicksand`/`Nunito`/`Varela Round` fallbacks).
- **Staff Inventory Stock Mode Restriction & Backup (`admin/src/app/inventory/page.tsx`, `backend/src/routes/adminInventory.ts`, `docs/backups/inventory_stock_mode_backup.md`, `backend/tests/reconfigured_roles.test.ts`)**:
  - Removed the `Stock Mode` (`Unlimited` vs `Stock`) toggle button for non-admin users (`staff` / `retail`) in `admin/src/app/inventory/page.tsx` while preserving full `Stock Mode` switching for `admin` and `developer`.
  - When an item is set to `Stock` mode by an admin (`track_inventory === true`), `staff` can still edit `Stock Quantity` and availability; when set to `Unlimited` (`track_inventory === false`), `staff` see a read-only lock notice and cannot edit stock quantities.
  - Enforced the same rules server-side in `backend/src/routes/adminInventory.ts` (`handleInventoryUpdate`), returning `403 FORBIDDEN` if a non-admin attempts to toggle `track_inventory` or edit `stock_quantity` on an `Unlimited` item, and saved a verbatim restore backup of the original functions in `docs/backups/inventory_stock_mode_backup.md`.
- **Full-Bleed Image Overlay Cards for Home Hot Products (`customer/src/app/page.tsx`)**:
  - Updated the **Hot Products** cards in `customer/src/app/page.tsx` to match the full-bleed background card aesthetic of Admin Inventory Management (`image_url` filling the entire card with hover zoom, dark gradient scrim `from-black/90 via-black/45 to-black/25`, frosted top category & live stock pills, and bottom white dish title, description, ₹ price, and frosted stepper / Add controls).
- **Automatic WebP Conversion & Optimization for Image Uploads (`admin/src/lib/imageUpload.ts`, `admin/src/app/menu/page.tsx`)**:
  - Added `convertAndOptimizeToWebp` and `uploadOptimizedFoodImage` utilities in `admin/src/lib/imageUpload.ts`, accepting any browser-decodable image (`accept="image/*"` up to 25 MB raw), resizing oversized images cleanly to max `1200px` with high-quality smoothing, and stepping WebP encoding quality (`0.86` down to `0.68`) toward a `350 KB` target to deliver crisp visuals at small file sizes.
  - Updated both Create Dish (`handleImageFileChange`) and Edit Dish (`handleEditImageFileChange`) flows in `admin/src/app/menu/page.tsx` to use `uploadOptimizedFoodImage` before presigned `PUT` upload.
- **Customer Default Light Theme (`customer/src/context/ThemeContext.tsx`)**:
  - Changed the initial default `themeMode` and fallback context value in `ThemeProvider` / `useTheme` from `'device'` to `'light'` so new customer sessions launch in Light Mode while still supporting `Device`, `Dark`, and `Light` overrides in `/settings`.
- **Simple Icon-Free Terms & Conditions, Privacy Policy, Payment FAQs & Download Page Cleanup (`customer/`)**:
  - Redesigned `customer/src/app/terms/page.tsx`, `customer/src/app/privacy/page.tsx`, and `customer/src/app/payment-faq/page.tsx` in a clean, standard, icon-free editorial layout (`max-w-3xl`) removing all Guest mode and `Counter #1` references, separating uncaptured Razorpay auto-refunds (5–7 business days) from completed non-refundable orders, adding special-Saturday hours (`9:00 AM–4:00 PM` on designated campus working Saturdays), stating same-day collection and end-of-day expiry rules, Faculty Pay Later terms, and official support contact (`cafeteriacev@gmail.com` + `/support`).
  - Renamed footer and metadata titles from `Terms & Strict No Refund` / `Payment FAQs & No Refund Policy` to **Terms & Conditions** and **Payment FAQs** (`customer/src/components/Footer.tsx`, `terms/layout.tsx`, `payment-faq/layout.tsx`).
  - Trimmed redundant instructional and explanatory copy from `customer/src/app/download/page.tsx`, leaving concise planned essentials (latest/older Android APK builds, iOS Safari add-to-Home-Screen install + 2-step guide, Store links, and desktop QR code).
- **Live DB Balance Stock Sync, Cart Error Removal & Legal/FAQ Refresh (`backend/src/routes/menu.ts`, `customer/src/app/page.tsx`, `customer/src/app/menu/page.tsx`, `customer/src/app/cart/page.tsx`, `customer/src/app/privacy/page.tsx`, `customer/src/app/terms/page.tsx`, `customer/src/app/payment-faq/page.tsx`)**:
  - Updated public `GET /api/v1/menu` (`backend/src/routes/menu.ts`) to perform best-effort `cleanup_expired_cart_locks` and query active non-expired `cart_item_locks`, returning caller-aware `other_locked_quantity`, `locked_quantity`, and `available_stock` so concurrent shoppers reserving items in real time are accurately reflected without breaking raw `stock_quantity`.
  - Updated customer Home (`customer/src/app/page.tsx`), Menu (`customer/src/app/menu/page.tsx`), and Cart (`customer/src/app/cart/page.tsx`) to pass `Authorization` + `x-session-id` when fetching `/api/v1/menu`, subtract `other_locked_quantity` for live remaining balance stock pills and increment limits, and refresh live from DB via background 5s polling, `focus`/`visibilitychange` events, and immediate post-mutation refetches.
  - Removed the stock-limit error notification banner (`cartError`) from `customer/src/app/cart/page.tsx` so hitting max stock cleanly disables the increment button and displays only the inline `Max available stock reached` status.
  - Redesigned and updated `customer/src/app/privacy/page.tsx`, `customer/src/app/terms/page.tsx`, and `customer/src/app/payment-faq/page.tsx` using the unified coral-orange gradient header and standard light/dark card system with accurate December 2026 platform details (2-stage pickup `Order Placed` -> `Collected`, 5-minute cart lock, Razorpay + Faculty Pay Later, QR expiration rules, strict No-Refund policy, and `/support` link) while removing outdated copy.
- **Printer Mode Receipt Payment Method Removal (`admin/src/lib/thermalReceipt.ts`, `admin/src/app/printer/page.tsx`)**:
  - Removed the `Payment Method:` line from thermal PNG raster generation (`renderThermalReceiptPng`), 42-column plain-text ESC/POS formatting (`buildThermalPlainTextLines`), and the Printer Mode HTML fallback preview.
- **Background Tab Thermal Printing Speed Fix (`admin/src/lib/thermalReceipt.ts`, `admin/src/app/printer/page.tsx`)**:
  - Replaced `setTimeout`-based `delayMs(12)` band pacing when `document.hidden` is true with `MessageChannel`-driven `delayUnthrottledMs` (`thermalReceipt.ts`), eliminating Chromium's 1,000ms background-tab timer clamping across 24-row ESC/POS bands (which previously stretched minimized receipt prints to 35–45+ seconds).
  - Removed the pre-print `setTimeout(..., 120)` wrapper around `triggerThermalPrint` in `admin/src/app/printer/page.tsx` so direct WebUSB/Web Serial printing dispatches immediately when minimized.
- **Serial/COM Port Support for BOXP BPS700P QR Scanner (`admin/src/lib/serialScanner.ts`, `admin/src/lib/printerSettings.ts`, `admin/src/lib/thermalReceipt.ts`, `admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`)**:
  - Upgraded `PrinterSettingsConfig` (`printerSettings.ts`) with `scannerUsbVendorId`, `scannerUsbProductId`, `scannerAutoConnect` (default `true`), `selectedScannerId`, `selectedScannerName`, and `scannerBaudRate` (`9600` | `38400` | `115200`, default `9600`) while keeping all existing printer & scanner settings intact.
  - Upgraded `connectSerialScanner` (`admin/src/lib/serialScanner.ts`) to serialize open/close lifecycles on a module-level queue with Windows USB-COM settle timing and automatic open retries (eliminating `"Failed to execute 'open' on 'SerialPort'"` disconnects when switching pages), stream 8N1 data via `TextDecoderStream()` (preserving multi-line JSON/URL payloads cleanly while trimming line terminators), reconnect silently via saved USB VID/PID without colliding with thermal printer COM ports, handle `disconnect` / `connect` USB cable events, and cleanly release via `reader.cancel()` + `port.close()`.
  - Added **Connect QR Scanner**, live **Connected** / **Disconnected** status badges, explicit **Disconnect**, and unsupported `navigator.serial` warnings in `admin/src/app/printer/page.tsx` and `admin/src/app/printer/settings/page.tsx`, removed global `keydown` listeners from `/printer/settings`, and added a dedicated **Scanner Settings (COM)** card matching **Print Settings**.
- **Printer Mode Invalid QR Input Auto-Clear (`admin/src/app/printer/page.tsx`)**:
  - Updated `handleScanSubmit` so `scanToken` clears in `finally`, ensuring invalid or failed QR scans automatically clear the Order ID input box and refocus for the next scan.
- **Customer Auth Hero Asset (`customer/`)**:
  - Replaced the external Unsplash food banner in `customer/src/components/WelcomeLanding.tsx`, `customer/src/app/login/page.tsx`, and `customer/src/app/signup/page.tsx` with the local canteen hero asset `customer/public/welcome-hero.jpg`.
- **Admin Favicon, App Icon, Manifest & Non-Indexing Rules (`admin/src/app/layout.tsx`, `admin/src/app/manifest.ts`, `admin/src/app/robots.ts`)**:
  - Configured Admin browser/Apple/shortcut icons (`/logo/logo_clr.svg`, `/icons/cafe ico 1.png`), `manifest.ts` (`/manifest.webmanifest` with `#F47721` theme & `#FFFFFF` background), `appleWebApp`, and explicit crawler blocking (`robots: noindex, nofollow` metadata + `Disallow: /` in `robots.ts` with zero sitemap or SEO indexing metadata).
- **Customer Dark Theme Contrast Audit & Tracked Balance Stock Display (`customer/`)**:
  - Audited and fixed unreadable dark-mode text, backgrounds, borders, and SVG logos across `orders/track/page.tsx` (`Order #...` heading, back link, timestamp, and error view), `orders/receipt/page.tsx` (`CAFETERIA CEV` title, `Token No.`, and dark-mode `logo_bl.svg` inversion preserving monochrome print output), `orders/page.tsx` (status badges), `forgot-password/page.tsx`, `reset-password/page.tsx`, `verify-email/page.tsx`, `not-found.tsx`, `profile/page.tsx`, `checkout/page.tsx`, `menu/page.tsx`, and `page.tsx`.
  - Redesigned `customer/src/app/not-found.tsx` and `customer/src/components/CanteenClosedView.tsx` around a shared theme-adaptive `RainyMascotIllustration` (`customer/src/components/RainyMascotIllustration.tsx`) featuring a sad cat umbrella mascot, warm coral/orange color system, headerless 404 split layout (3 live available dish/destination recommendation cards, `or` divider, primary CTA), and arranged closed screen preserving Cafeteria CEV branding, operating hours, and **Check If Open** action.
  - Added readable `{N} left` balance stock pills (`amber` highlight when `<= 5`, crisp high-contrast neutral pill otherwise) across `customer/src/app/page.tsx` (search results, Hot Products, and category grid) and `customer/src/app/menu/page.tsx` whenever `track_inventory` is enabled (non-unlimited stock).
- **Customer App Download Page & Admin APK Configure Console (`backend/`, `admin/`, `customer/`)**:
  - Added dynamic `app_download_config` persistence in `store_settings` (`backend/src/utils/appDownloadConfig.ts`), developer-only `GET/PATCH /api/v1/admin/system/download-config` endpoints (`backend/src/routes/admin.ts`), and public `GET /api/v1/store-status/download-config` (`backend/src/routes/storeStatus.ts`) with Vitest coverage in `backend/tests/download_config.test.ts`.
  - Added **APK Configure** tab in `admin/src/app/developer/page.tsx` allowing configuration of latest & older APK releases (version, swappable 4-stop sliding toggle for `Stable`/`Pre-Release`/`Beta`/`Unstable`, direct URL, size, notes, **New Release** modal that automatically archives the active release into editable Older APK Versions, **Remove** current release action that automatically promotes the previous release to Latest Release, click-to-edit version title rows, and loading-icon reveal after 3 older builds) alongside Google Play & Apple App Store URLs with live preview.
  - Created `customer/src/app/download/page.tsx` matching the customer design system with smart device detection (Android direct APK + unknown-apps guidance + older builds list showing the latest 3 builds with a loading-icon reveal for remaining too-old builds and `Stable`/`Pre-Release`/`Beta`/`Unstable` badges, iOS Safari 2-step PWA install modal + non-Safari in-app browser banner, Desktop multi-card + `QRCodeSvg` view), Store badges showing Coming Soon/Unavailable states with inline toast when blank, SEO routes (`download/layout.tsx`, `robots.ts`, `sitemap.ts`), `StoreStatusGuard` exemption, and clean navigation links across `Navbar`, `SidebarDrawer`, `Footer`, and `WelcomeLanding` (hidden inside Tauri APK).
- **Native In-App Razorpay Android SDK Checkout with Safeguarded Fallback (`customer/src-tauri/`, `customer/src/lib/tauriPayment.ts`, `customer/src/app/checkout/page.tsx`, `customer/src/app/profile/page.tsx`)**:
  - Added `com.razorpay:checkout:1.6.41` in `customer/src-tauri/gen/android/app/build.gradle.kts`, added explicit R8/ProGuard keep rules (`com.razorpay.**`, `onPayment*`, `@JavascriptInterface`, `MainActivity$RazorpayBridge`) in `proguard-rules.pro`, and implemented `RazorpayBridge` + `PaymentResultWithDataListener` with UI-thread execution and `Checkout.preload` in `MainActivity.kt`.
  - Added `openNativeRazorpayInApp` in `customer/src/lib/tauriPayment.ts` and updated `isTauriApp()` paths in `checkout/page.tsx` and `profile/page.tsx` (`handleSettleDues`) to complete Razorpay payments 100% inside the APK using the existing server verification routes; cancels and bank failures display inline for instant retry, while `/pay/` Chrome handoff triggers strictly when the native SDK bridge is unavailable.
- **Tauri Native Android Google Auth Bridge, R8 ProGuard Rules & Profile DNS Resilience (`customer/src-tauri/`, `customer/src/lib/tauriAuth.ts`, `customer/src/context/AuthContext.tsx`, `backend/src/routes/auth.ts`)**:
  - Added ProGuard/R8 keep rules in `customer/src-tauri/gen/android/app/proguard-rules.pro` for `MainActivity$GoogleAuthBridge` (`@JavascriptInterface`), `androidx.credentials.**`, and `com.google.android.libraries.identity.googleid.**` so release APK optimization does not strip the native Google bridge.
  - Upgraded `GoogleAuthBridge` in `MainActivity.kt` with explicit `GetCredentialCancellationException` handling (`CANCELLED`) and in-app fallback from `GetGoogleIdOption` to `GetSignInWithGoogleOption` when `NoCredentialException` / credential errors occur, avoiding unnecessary external Chrome redirects.
  - Hardened `customer/src/lib/tauriAuth.ts` (avoiding browser jump on user cancel, synchronous invoke guards, and Worker proxy fallback via `POST /api/v1/auth/google-id-token` when direct `*.supabase.co` DNS fails) and updated `customer/src/context/AuthContext.tsx` `signIn` / `signUp` to pass `data.session?.access_token` to `fetchProfile` so `/api/v1/auth/me` runs instead of direct `supabase.co/rest/v1/profiles` queries.
- **Tauri Android Browser Razorpay Checkout, Faculty Pay Later Handoff & Server Callback (`backend/`, `customer/`)**:
  - Extracted shared idempotent Razorpay verification & DB completion helpers (`completeRazorpayOrderPayment` and `applyPayLaterSettlementOrders`) in `backend/src/lib/razorpayOrderPayment.ts` and added `CUSTOMER_APP_URL = "https://cafeteria.cev.ac.in"` in `backend/wrangler.toml`.
  - Added unauthenticated, signature-verified `POST /api/v1/orders/razorpay-callback` (for both regular checkouts and Faculty Pay Later dues settlements), `GET /api/v1/orders/pay-later/settlement-status`, persisted `created` rows in `payments` on `/pay-later/initiate-settlement`, and added `pay_later_settlement` fallback support inside `backend/src/routes/webhooks.ts`.
  - Added hosted `customer/src/app/pay/page.tsx` (`redirect: true` Razorpay Checkout launcher and auth-free result screen linking back via `cafeteria://payment`) with instant `StoreStatusGuard` passthrough on `/pay`.
  - Branched `isTauriApp()` in `customer/src/app/checkout/page.tsx` and `customer/src/app/profile/page.tsx` (`handleSettleDues`) to open `https://cafeteria.cev.ac.in/pay/` in the system browser via `@tauri-apps/plugin-opener` and auto-confirm via `cafeteria://payment` deep links, `visibilitychange`/`focus`, and polling—keeping web browser UI and flows unchanged.
  - Registered `{ scheme: ["cafeteria"], host: "payment" }` in `customer/src-tauri/tauri.conf.json` and `AndroidManifest.xml`, extended `customer/src/lib/tauriAuth.ts`, and added Vitest coverage in `backend/tests/tauri_payment_callback.test.ts`.
- **Customer Google Site Verification & Strict SEO Configuration (`customer/src/lib/siteConfig.ts`, `customer/src/app/layout.tsx`, `customer/src/app/robots.ts`, `customer/src/app/sitemap.ts`, `customer/src/app/manifest.ts`, `customer/src/app/{privacy,terms,payment-faq,support}/layout.tsx`, `customer/tsconfig.json`)**:
  - Added Google Search Console meta verification (`metadata.verification.google`) in `customer/src/app/layout.tsx`, along with structured JSON-LD (`WebSite` + `CafeOrCoffeeShop`), OpenGraph, Twitter, canonicals, `robots` indexing directives, favicons, and `manifest.webmanifest`.
  - Added static `robots.ts` blocking all routes by default (`Disallow: /`) while explicitly allowing only public routes (`/$`, `/privacy`, `/terms`, `/payment-faq`, `/support`), `/_next/static/`, and public rendering/sitemap assets, alongside `sitemap.ts` exposing exclusively those 5 public trailing-slash URLs.
  - Added dedicated per-page SEO `layout.tsx` metadata wrappers on `/privacy/`, `/terms/`, `/payment-faq/`, and `/support/`, and excluded `.next/dev` in `customer/tsconfig.json` so dev-only `validator.ts` artifacts do not break strict `noUnusedLocals` typechecking.
- **Unified Monospace Receipt Formatting & Staff Mobile Header Layout (`admin/src/lib/thermalReceipt.ts`, `admin/src/app/printer/page.tsx`, `admin/src/app/staff/page.tsx`)**:
  - Unified `renderThermalReceiptPng` (`Exact Preview Image`) onto the Tailwind monospace stack (`RECEIPT_MONO_FONT`) with larger, crisper typography (`26px@1x` `700`-weight tracked `CAFETERIA CEV` without heavy extra stroke, `23px@1x` `400`-weight body/items/KV lines, `24px@1x` `600`-weight `TOTAL PAID`, `lum < 175` monochrome threshold), updated `buildThermalPlainTextLines` (`Text-Only Driver`) to use unspaced `CAFETERIA CEV` matching header/footer/42-col alignment, and removed `Order Status:` from bills.
  - Updated `admin/src/app/staff/page.tsx` mobile header (`< sm`) so **Sign Out** sits on the top `DashBoard` row and the **Open/Close** canteen sliding toggle sits immediately before **Refresh** on the controls row (preserving desktop layout).
- **24-Row Banded ESC/POS Raster, Configurable Serial Baud Rate, WebUSB Lock Diagnostics & Flush Top-Left 80mm Print CSS (`admin/src/lib/thermalReceipt.ts`, `admin/src/lib/printerSettings.ts`, `admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`, `admin/src/app/orders/receipt/page.tsx`, `customer/src/app/orders/receipt/page.tsx`)**:
  - Updated `thermalReceipt.ts` raster encoder to slice 576px 1-bit bitmaps into horizontal 24-row `GS v 0` bands (`[0x1b, 0x40]` once per copy, `12ms` inter-band pacing, and `[0x1b, 0x64, 0x05, 0x1d, 0x56, 0x42, 0x00]` 5-line feed + partial cut at the end) to avoid buffer overflow on budget 4KB–8KB 80mm printers.
  - Added configurable `serialBaudRate` (`9600`, `38400`, `115200`; default `115200`) to `PrinterSettingsConfig` and `/printer/settings`, wired into `sendChunksOverSerial`.
  - Returned structured `DirectPrintResult` diagnostics from `printCanvasViaEscPosIfPaired` / `printTextViaEscPosIfPaired` to surface explicit Windows `USBPRINT.SYS` driver lock warnings in `/printer` and `/printer/settings`.
  - Updated `@page` and `@media print` rules across printer and receipt views to `@page { size: 80mm auto; margin: 0mm; }` with flush top-left `html, body { width: 80mm !important; margin: 0 !important; padding: 0 !important; }` and `12mm` bottom cutter-feed padding (`pb-[12mm]`).
- **Customer Stock-Out Visibility & Profile Avatar Persistence Fixes (`customer/src/app/page.tsx`, `customer/src/app/menu/page.tsx`, `customer/src/context/AuthContext.tsx`, `customer/src/app/profile/page.tsx`, `customer/src/components/Navbar.tsx`)**:
  - Updated customer Home (`/`) and Menu (`/menu`) filtering so stocked-out dishes (`!is_available` or `track_inventory && stock_quantity <= 0`) are hidden from default browse/hot lists and category counts, while appearing in live search results labeled **Stock Out** with disabled Add controls.
  - Fixed `updateAvatarKey` and `fetchProfile` in `AuthContext.tsx` to persist `avatar_key` through the service-role backend endpoint `PATCH /api/v1/auth/me/profile` (and `GET /api/v1/auth/me`), preventing client-side Supabase RLS failures and updating profile and header avatars immediately without stale reloads.
- **Financial Velocity Graph & Monthly/All Excel Export Fixes (`backend/src/routes/reports.ts`, `admin/src/app/page.tsx`)**:
  - Fixed `getDateRangeBounds` in `backend/src/routes/reports.ts` so `range=monthly` queries the trailing `30` IST days (`today - 29 days` through now) and `range=all` queries full history (`2020-01-01`), fixing empty `.xlsx` exports and empty KPI totals at the beginning of a calendar month (as well as `/financial` `range=all` exports), and added Supabase query error handling on `/export`.
  - Fixed `GET /api/v1/admin/reports/stats` to compute `daily`, `weekly`, and `monthly` date boundaries in `Asia/Kolkata` (IST) instead of Worker UTC, expand `daily` buckets across all 24 IST hours (`12am`–`10pm` instead of dropping `<8 AM` orders), and extend the `monthly` DB fetch window to cover the trailing 28 days so `Wk 1`–`Wk 4` render accurately on Day 1 of each month.
  - Updated `admin/src/app/page.tsx` to isolate velocity chart refreshes (`chartLoading` & `chartError`), apply active underline indicators dynamically across `Daily` / `Weekly` / `Monthly`, eliminate `preserveAspectRatio="none"` oval dot distortion using overlaid circular buttons with hover/click `₹` + order-count tooltips, align X-axis labels cleanly beneath data points, and prevent Y-axis label clipping.
- **80mm Explicit Width Lock & Menu-Level Alert Threshold (`admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`, `admin/src/app/orders/receipt/page.tsx`, `customer/src/app/orders/receipt/page.tsx`, `backend/src/routes/menu.ts`, `admin/src/app/menu/page.tsx`, `admin/src/app/inventory/page.tsx`)**:
  - Replaced `size: 80mm auto;` across all thermal print stylesheets with valid explicit two-dimension `size: 80mm <computed-height>mm; margin: 0mm;` and `min/max-width: 80mm` `@media print` constraints centered on the `80mm` roll (`mx-auto`), and converted Print Dispatch Method in `/printer/settings` to a compact `Auto` / `Direct` / `Spool` sliding pill toggle.
  - Moved low-stock **Alert Threshold** (`low_stock_threshold`) configuration from `/inventory` to Menu Management (`/menu` item create/edit forms + `backend/src/routes/menu.ts` schemas) so thresholds can be preset on any dish while triggering low-stock alerts exclusively when the item's Inventory **Stock Mode** is set to `Stock` (not `Unlimited`).
- **80mm Thermal Printing, Dual Dispatch Mode, High-DPI Rendering & Logo Fix (`admin/src/lib/printerSettings.ts`, `admin/src/lib/thermalReceipt.ts`, `admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`, `admin/src/app/orders/receipt/page.tsx`, `customer/src/app/orders/receipt/page.tsx`)**:
  - Updated thermal roll paper width to `80mm` across printer settings, previews, and all receipt pages, replacing `@page` rules with explicit `80mm` sizing, constraining `@media print` `html, body` to top-left `80mm` width, fitting receipt containers inside `74mm`, and adding `11mm` bottom padding (`print:pb-[11mm]`) to feed receipts cleanly past the cutter blade.
  - Added inline Printer Selector on `/printer` and **Direct Print Dispatch Method** selection (`Auto`, `Direct Hardware Only (ESC/POS Silent)`, `OS System Spooler`) in `/printer/settings`, ensuring immediate silent scan-to-print without interrupting dialogs.
  - Pre-fetched & rasterized `/logo/logo_bl.svg` into cached monochrome PNG data URLs (`getPreloadedLogoDataUrl`) and upgraded canvas synthesis to 2x supersampled (`1152px`) pure black-and-white (`#000000`/`#FFFFFF`) rendering downsampled cleanly for crisp 203-DPI ESC/POS `GS v 0` output.
- **Customer Branded Loading Screen & Post-Animation Refresh Redirect (`customer/src/components/CustomerLoadingScreen.tsx`, `customer/src/app/loading.tsx`, `customer/src/components/StoreStatusGuard.tsx`, `customer/src/app/checkout/success/page.tsx`)**:
  - Added `CustomerLoadingScreen` with `/logo/logo_clr.svg` branding and Next.js root `loading.tsx`, integrating it into `StoreStatusGuard` and `/checkout/success`.
  - Updated `/checkout/success` with a React StrictMode-safe `sessionStorage` flag recorded on `ReceiptPrinterAnimation` completion (`onComplete`) so refreshing after the animation redirects cleanly to `/orders/track/?id=<orderId>`.
- **Teachers Expense Tab, Teacher Ledger ID Page & Excel Export (`backend/src/routes/reports.ts`, `admin/src/app/staff-requests/page.tsx`, `admin/src/app/staff-requests/teacher/page.tsx`, `admin/src/app/financial/page.tsx`, `admin/src/app/page.tsx`)**:
  - Added `GET /api/v1/admin/reports/teachers/:id/ledger` returning complete per-faculty order, Pay Later, and settlement history; created `/staff-requests/teacher/?id=<teacherId>` ledger page; added the `Teacher Expense` tab to `/staff-requests` and `Teachers Pay Later` tab to `/financial`, linking Pay Later rows across Dashboard, Teachers, and Payments directly to each teacher's ledger page.
  - Updated `/api/v1/admin/reports/export` workbook to 6 columns (`Order No`, `Payment Date`, `Customer Name`, `Order Items`, `Total Bill Amount`, `Payment Status` as `paid`/`paylater`) plus a trailing `Total Amount` sum row.
- **Inventory Auto-Availability, Menu Show/Hide Toggle, Staff Store Toggle & Scanner Polish (`backend/src/routes/adminInventory.ts`, `admin/src/app/inventory/page.tsx`, `admin/src/app/menu/page.tsx`, `admin/src/app/scan/page.tsx`, `admin/src/app/staff/page.tsx`)**:
  - Updated inventory stock saves (`0 -> >0` auto-switches `is_available = true`, `>0 -> 0` auto-switches to Sold Out) in both frontend modal and backend `handleInventoryUpdate`.
  - Removed `"Mark available for immediate ordering"` checkboxes in `/menu` forms and converted dish archiving into a **Show / Hide** sliding pill toggle with `"Hidden"` badges.
  - Added the Open/Closed canteen sliding toggle to the `/staff` header, hid scanned items list when an order is already `COLLECTED`, and removed check icons/checkboxes from `/scan`.

### Added
- **Staff-Only Home Page & Scoped Navigation (`admin/src/app/staff/page.tsx`, `admin/src/components/AdminSidebar.tsx`, `admin/src/app/page.tsx`, `admin/src/app/login/page.tsx`)**:
  - Created dedicated Staff Home Page at `/staff` (`admin/src/app/staff/page.tsx`) restricted exclusively to authenticated `staff` accounts, matching the pure-white & warm-orange Dashboard UI and assets (`/logo/logo_clr.svg`, `/lg_title_blk.svg`, `/icons/cafe ico 1.png`).
  - Integrated embedded camera-first **QR Order Scanner** card with a `Start Scanner` trigger (no manual code input or stop button), invalid QR modal popup, `Order Completed` / `Expired` status notices, **Today's Order List** (filtered to today's IST date, capped at 5 orders with `View More` link to `/orders`), and **Inventory Stocks** panel (capped at 4 items with `View More` link to `/inventory`).
  - Added prominent **Sign Out** button in the top header of `/staff`.
  - Updated `AdminSidebar.tsx` so `staff` users see strictly **Home** (`/staff`), **Scan** (`/scan`), and **Inventory** (`/inventory`) in the navigation bar, with the sidebar/mobile-nav Sign Out button removed exclusively for `staff` users.
  - Updated role redirects in `admin/src/app/page.tsx` and `admin/src/app/login/page.tsx` to route `staff` logins directly to `/staff`.
- **GPay-Style QR Scanner & Inventory Card/Slider UX (`admin/src/app/scan/page.tsx`, `admin/src/app/inventory/page.tsx`, `backend/src/routes/adminInventory.ts`, `backend/src/routes/adminOrders.ts`)**:
  - Upgraded `/scan` across all roles to auto-start the rear camera on mount in a GPay-style viewfinder, removing Stop and Camera Switch buttons.
  - Added modal **Invalid QR Code** popup with immediate scan-again recovery, plus prominent **Order Completed** and **Expired** banners when scanning fulfilled or past-cutoff QR passes.
  - Added `image_key` and `image_url` resolution to `GET /api/v1/admin/inventory` in `backend/src/routes/adminInventory.ts`, and `is_expired` awareness on `POST /api/v1/admin/orders/verify-qr` in `backend/src/routes/adminOrders.ts`.
  - Refactored `admin/src/app/inventory/page.tsx` so every card renders the dish photo (`image_url`) as a full-bleed background image with high-contrast scrim overlay, clickable card trigger (removing inner buttons), and modal slidable pill toggles for **Stock Mode** (`Unlimited` vs `Stock`) and **Item Availability** (`Available` vs `Not Available (Sold Out)`).
- **Unified QR Code & Order ID (`backend`, `supabase`, `customer`, `admin`)**:
  - Unified `qr_verification_token` with `order_number` (`CAF-YYMMDD-XXXX`) across `orders.ts` (`POST /api/v1/orders` Pay Later, `POST /api/v1/orders/verify-payment`) and `webhooks.ts`.
  - Created database migrations `backend/migrations/0017_unify_qr_token_with_order_number.sql` and `supabase/migrations/20261129000000_unify_qr_token_with_order_number.sql` (and appended to `supabase/complete_setup.sql`) to backfill existing `orders.qr_verification_token = order_number` and update `public.verify_qr_token()` and `public.generate_qr_token()`.
  - Updated `adminOrders.ts` (`findOrderByQrOrOrderNumber`) and frontend QR displays/scanners (`track`, `receipt`, `ReceiptPrinterAnimation`, `admin/orders`, `admin/scan`, `admin/staff`) so QR codes encode and accept `order_number` seamlessly.
- **Black-and-White 3-Inch Thermal Print Preview Parity (`admin/src/lib/thermalReceipt.ts`, `admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`, `admin/src/app/orders/receipt/page.tsx`)**:
  - Added [thermalReceipt.ts](admin/src/lib/thermalReceipt.ts) rendering receipts onto a pure monochrome (`#000000` on `#FFFFFF`) 203-DPI (`576px`) `<canvas>` PNG bitmap (with centered monochrome logo, dashed rules, aligned item/price columns, and crisp `₹` totals), plus a 42-column ASCII padded formatter (`Rs.`) and direct WebUSB/WebSerial ESC/POS `GS v 0` raster helper.
  - Updated `printer/page.tsx` and `printer/settings/page.tsx` so Bill Preview and printed output render the exact same pure black-and-white 3-inch sheet via an isolated top-level `@media print` container (`print:hidden` wrapper separation, multi-copy support, zero colors), with `Print Format Engine` selector (`Exact Preview Image` vs `Text-Only Driver`).
  - Replaced invalid single-length CSS `@page { size: 76.2mm auto; }` across `admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`, `admin/src/app/orders/receipt/page.tsx`, and `customer/src/app/orders/receipt/page.tsx` with explicit dynamic two-dimension 3-inch sizing (`@page { size: 76.2mm <computed-height>mm; }`) so browser Print Preview & OS print spoolers request 3-inch thermal dimensions instead of falling back to A4.

- **Admin Deployment TypeScript Fix (`admin/src/app/printer/settings/page.tsx`)**:
  - Removed 4 unused imports (`Link`, `Header`, `Settings`, `ArrowLeft`) in `admin/src/app/printer/settings/page.tsx` that triggered `TS6133` during Cloudflare Pages `npx next build`.

- **Standard README, Security Policy & Code of Conduct (`README.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`)**:
  - Refactored `README.md` into a standard project overview removing development phase timelines, local run commands, and port details, and added a **Contributors** section highlighting GitHub contributors (`@LordSA` / Shibili Aman TK and `@hemanthctrlv`).
  - Added [SECURITY.md](SECURITY.md) detailing zero-trust authentication/RBAC, Razorpay signature/webhook protection, single-use Order ID QR security, log sanitization, and private vulnerability disclosure rules.
  - Added [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and synced file references in `project_memory.md`.

- **Contribution Guide & Licensing (`CONTRIBUTING.md`, `LICENSE`, `README.md`, `project_memory.md`)**:
  - Added [CONTRIBUTING.md](CONTRIBUTING.md) with repository architecture/PR rules, developer attribution (**Shibili Aman TK**, `www.shibili.xyz`, `github.com/LordSA`), and Proprietary All Rights Reserved copyright notice.
  - Added root [LICENSE](LICENSE) (Proprietary — All Rights Reserved, Copyright © 2026 Shibili Aman TK; prohibiting copying, modifying, editing, publishing, or distribution without written permission) and linked both files in `README.md` and `project_memory.md`.

- **Full Repository Documentation Audit & Sync (`README.md`, `design.md`, `project_memory.md`, `changelogs.md`, `docs/*.md`)**:
  - Updated Next.js version references (`16.4.6`), `jsqr` admin dependency, test suite count (**92 passing tests across 8 suites**), route URLs (`/staff`, `/printer/settings`, `/closed`, `/orders/track`, `/orders/receipt`), and migrations directory references (`0001`–`0019`) in `README.md`.
  - Synced `MobileBottomNav` (`rounded-full`, `bg-[#ff5e3a]/15`, Tailwind 3.4 fix, `[@media(hover:hover)]` hover scope), desktop `Navbar` (`Cart` link + `rounded-full` states), `CanteenClosedView` schedule & `"Check If Open"` CTA, preset avatar picker, and `printer/page.tsx` layout across `design.md`, `project_memory.md`, `docs/design_customer.md`, and `docs/design_admin.md`.
  - Updated `docs/api.md`, `docs/architecture.md`, `docs/qr-verification.md`, `docs/order-lifecycle.md`, `docs/orders.md`, `docs/inventory.md`, and `docs/cart-and-checkout.md` to reflect unified `order_number` QR tokens, developer-configurable `qr_expiry_config`, unpaid `pay_later` collection/printing, `daily_reset` audit log reason, and 3-inch (`76.2mm`) thermal receipt printing.

- **Customer Sliding Bottom Navbar, 3-Inch Thermal Receipts, Printer Settings & Developer QR Expiry Config (`customer`, `admin`, `backend`, `supabase`)**:
  - Added smooth horizontal GPU sliding pill indicator across the 4 destinations in `customer/src/components/MobileBottomNav.tsx` with `rounded-full` container, hover, and active pill states, and trailing-slash-safe route normalization so `/cart/` highlights accurately in both `MobileBottomNav.tsx` and desktop `Navbar.tsx`.
  - Adjusted all receipt print layouts (`customer/src/app/orders/receipt/page.tsx`, `admin/src/app/orders/receipt/page.tsx`, `admin/src/app/printer/page.tsx`) to exact **3-inch (`76.2mm`)** thermal roll dimensions (`@page { size: 76.2mm auto; margin: 2mm; }`).
  - Fixed `PrinterKioskPage` (`admin/src/app/printer/page.tsx`) receipt data mapping to match the top-level `/api/v1/admin/orders/:id/receipt` payload (preventing `activeReceipt.financials.total` runtime crash) with clear `PAID` / `PAY LATER (UNPAID)` display on 3-inch bills.
  - Enabled unpaid teacher `pay_later` orders to be verified, collected, and printed at hardware printer/scanner terminals across `backend/src/routes/adminOrders.ts` (`/verify-qr`, `/collect-qr`, `/:id/collect`) and SQL migration `0019_pay_later_collection.sql` (`20261129000002_pay_later_collection.sql` / `supabase/complete_setup.sql` updating `public.collect_order()`).
  - Added unit tests in `backend/tests/reconfigured_roles.test.ts` verifying unpaid `pay_later` collection succeeds while unpaid `razorpay` orders remain blocked.
  - Added dedicated **Printer & Scanner Settings** route (`/printer/settings`, `admin/src/app/printer/settings/page.tsx`) and `admin/src/lib/printerSettings.ts` with device printer auto-detection (WebUSB, Web Serial, OS System Driver), hardware scanner auto-detection (WebHID, WebUSB, Camera devices, and live keyboard-wedge keystroke speed burst detection), 3-inch roll calibration slip printing, and updated `AdminSidebar.tsx` so `printer` users navigate cleanly between `Printer` (`/printer`) and `Settings` (`/printer/settings`).
  - Removed all sound feedback code and toggles from `admin/src/app/printer/page.tsx`.
  - Added Developer-configurable QR expiration policy (`GET/PATCH /api/v1/admin/system/qr-expiry`, `qr_expiry_config` tab in `admin/src/app/developer/page.tsx`, migration `0018_qr_expiry_config.sql` / `20261129000001_qr_expiry_config.sql`, and dynamic expiry enforcement across backend `orderExpiry.ts`, `storeStatus.ts`, `adminOrders.ts`, and `customer/src/lib/orderExpiry.ts`).
- **Daily Category Stock Reset System (`backend`, `admin`, `supabase`)**:
  - Added `daily_reset boolean NOT NULL DEFAULT false` to `public.categories`.
  - Added `'daily_reset'` valid reason to `inventory_logs_reason_check` constraint.
  - Created `public.store_settings` table storing store configuration (`canteen_status`).
  - Created stored procedure `public.reset_daily_category_stock()` that resets `stock_quantity = 0` (and `is_available = false` for tracked inventory) for all items in categories with `daily_reset = true`.
  - Configured Cloudflare Workers scheduled cron trigger `30 18 * * *` (12:00 AM IST / 18:30 UTC) in `backend/wrangler.toml` and attached worker `scheduled` cron handler in `backend/src/index.ts`.
  - Added lazy midnight IST catch-up mechanism in `GET /api/v1/store-status` to guarantee daily reset execution even during local development without active cron daemons.
  - Added `POST /api/v1/admin/inventory/daily-reset` endpoint in `backend/src/routes/adminInventory.ts` allowing authorized managers to trigger reset on-demand.
  - In Admin Menu Management (`admin/src/app/menu/page.tsx`), added "Daily Reset (12 AM)" toggle in category creation form and edit modal, and added "Reset 12 AM" badges to mobile cards and desktop table.

- **Admin Canteen Open/Closed Sliding Button & Customer Closed Portal (`admin`, `customer`, `backend`)**:
  - Replaced dashboard header search box with an animated sliding toggle button in `admin/src/app/page.tsx` displaying live "CANTEEN OPEN" (green with radiant dot) vs "CANTEEN CLOSED" (red with moon icon) and optimistic status updates.
  - Added public `GET /api/v1/store-status` and admin-restricted `PATCH /api/v1/admin/store-status` in `backend/src/routes/storeStatus.ts`.
  - Enforced server-side canteen open check in `backend/src/routes/orders.ts` (`POST /api/v1/orders`), returning `400 CANTEEN_CLOSED` when closed.
  - Created `StoreStatusContext` in `customer/src/context/StoreStatusContext.tsx` with 20-second background polling and `visibilitychange` focus re-check.
  - Created `CanteenClosedView` component in `customer/src/components/CanteenClosedView.tsx` with campus operating hours, IEDC CEV attribution, and interactive re-check button.
  - Created `StoreStatusGuard` in `customer/src/components/StoreStatusGuard.tsx` intercepting customer routes and blocking ordering workflows when closed.
  - Created standalone static page `customer/src/app/closed/page.tsx`.
  - Updated `customer/src/components/MobileBottomNav.tsx` to automatically hide bottom navigation when the canteen is closed.

### Fixed
- **Daily Stock Reset Toggle Switch Alignment (`admin/src/app/menu/page.tsx`)**:
  - Replaced unsupported `translate-x-4.5` Tailwind class with standard `h-6 w-11` switch container, `border-2 border-transparent`, and `h-5 w-5` white knob using standard `translate-x-5` / `translate-x-0` transitions.
  - Resolved visual alignment clipping and positioned the active toggle circle flush to the right when enabled.
- **Razorpay Checkout & CORS Preflight (`backend/src/middleware/cors.ts`, `customer/src/app/checkout/page.tsx`)**:
  - Added `'X-Session-Id'` and `'x-session-id'` to CORS `allowHeaders` in `backend/src/middleware/cors.ts`. When `checkout/page.tsx` sent the session header during order placement, browsers previously blocked the preflight `OPTIONS` request, manifesting as a `"Failed to fetch"` error.
  - Expanded CORS origin regex to support local network IP ranges (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`) to prevent `"Failed to fetch"` when testing from physical phones over local Wi-Fi.
  - Enforced normalized `API_BASE_URL` with automatic fallback `(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787').replace(/\/+$/, '')` across all customer application pages (`checkout`, `profile`, `menu`, `orders`, `receipt`, `track`, `support`, `page`), preventing network failures caused by missing environment variables or trailing slashes.
  - Guarded Razorpay checkout script injection in `customer/src/lib/razorpay.ts` against duplicate DOM insertions.
  - Trimmed `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/src/lib/razorpay.ts` to prevent whitespace from breaking signature generation or gateway order creation.
- **SMTP Mailer Infrastructure (`backend/src/lib/mailer.ts`, `backend/src/types/env.ts`)**:
  - Resolved `Test email dispatch failed: The options.rejectUnauthorized option is not implemented` runtime error by removing `rejectUnauthorized: false` from `tls.connect` options in `backend/src/lib/mailer.ts`, ensuring 100% compatibility with Cloudflare Workers `node:tls` socket implementation.
  - Resolved `Test email dispatch failed: SMTP server error: 555 5.5.2 specifications` error with Google/Gmail SMTP by introducing RFC 5321-compliant `extractEmail()` parser. Formats protocol-level envelope commands (`MAIL FROM:<email>`, `RCPT TO:<email>`) with clean bare email addresses, while preserving friendly display names (`Display Name <email>`) in high-level MIME headers.
  - Sanitized and trimmed all SMTP environment variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `DEVELOPER_EMAIL`) in `backend/src/lib/mailer.ts`, and defaulted `DEVELOPER_EMAIL` to `developer@cev.ac.in`.
  - Added `SMTP_FROM?: string;` to `backend/src/types/env.ts` for clean TypeScript typing.
  - Documented SMTP configuration template and variables in `backend/.dev.vars` and `backend/.dev.vars.example`.

### Fixed
- **Order Stock Verification & Reserved Stock Purchasing (`backend/src/routes/orders.ts`)**:
  - In `POST /api/v1/orders`, resolved caller's active reservation locks (`myLocks`) by `user_id` and `x-session-id`, computing available stock as `Math.max(item.stock_quantity, item.stock_quantity + lockedByCaller)`. This completely prevents items reserved by the caller from failing checkout with `Item has insufficient stock (available: 0)`.
  - When deducting physical stock, prevented double-deductions and negative stock by checking `item.stock_quantity >= reqItem.quantity`.
- **Zero-Stock & Max-Stock Button Blocking in Customer UI**:
  - In `customer/src/app/cart/page.tsx`, `customer/src/app/menu/page.tsx`, and `customer/src/app/page.tsx`, corrected `cannotIncrement` and `isAtMaxStock` logic so items with unlimited stock (`track_inventory: false`) are never treated as 0 stock, and items with tracked inventory (`track_inventory: true`) strictly disable the `+` increment button whenever available stock is 0 or all available portions are already in the user's cart (`inCartQty >= maxStock`).
  - Fixed property mapping in `customer/src/app/page.tsx` (`handleAddToCart` now preserves `track_inventory` and `stock_quantity` from API models instead of passing `undefined`, ensuring cart items immediately inherit stock limits).
  - Added 10-second polling interval in `customer/src/app/cart/page.tsx` to keep inventory and disabled button states synchronized with live cafeteria stock.
  - Linked `sessionId` in `customer/src/app/checkout/page.tsx` via `x-session-id` header to associate anonymous reservations with the authenticated checkout session.
- **Resilient Profile Column Queries (`backend/src/routes/reports.ts`, `backend/src/routes/orders.ts`)**:
  - Fixed column queries referencing `phone` instead of non-existent `phone_number` in `reports.ts`, and utilized cached context profile in `orders.ts` for faculty Pay Later checks and display names, avoiding redundant queries.
- **Stock Locks & Profile Schema Recovery Database Migration**:
  - Created migration `supabase/migrations/20261124000006_fix_stock_and_profile_recovery.sql` and `backend/migrations/0015_fix_stock_and_profile_recovery.sql`.

### Removed
- **Order Cancellation Functionality Completely Purged**:
  - Dropped database functions `public.cancel_order` (`uuid, text`) and `public.cancel_order` (`uuid, text, uuid`).
  - Dropped cancellation columns `cancellation_reason`, `cancelled_at`, and `cancelled_by` from `public.orders`.
  - Updated CHECK constraint `orders_order_status_check` to remove `'cancelled'` (retaining active states `'pending'`, `'confirmed'`, `'preparing'`, `'ready_for_pickup'`, `'completed'`, `'ORDER_PLACED'`, `'COLLECTED'`).
  - Updated CHECK constraint `inventory_logs_reason_check` to remove `'order_cancelled'`.
  - Migrated any historical cancelled orders to `'completed'` before applying constraints.
  - Removed `'cancelled'` and cancellation fields from backend types (`backend/src/types/env.ts`), admin order status transitions (`backend/src/routes/adminOrders.ts`), and non-cancelled query filters in `backend/src/routes/orders.ts` and `backend/src/routes/reports.ts`.
  - Cleaned cancellation UI, status badges, and alert banners from admin orders (`admin/src/app/orders/page.tsx`), customer order history (`customer/src/app/orders/page.tsx`), and order tracking (`customer/src/app/orders/track/page.tsx`).
  - Created database migrations `supabase/migrations/20261124000004_remove_order_cancellation.sql` and `backend/migrations/0013_remove_order_cancellation.sql`.

### Fixed
- **Stock Reservation & Insufficient Stock Bug (`lock_cart_item`)**:
  - Resolved `Item has insufficient stock (available: 0)` error when buying items with available stock.
  - In `public.lock_cart_item`, caller's own locks are now strictly excluded by both `user_id` AND `session_id`, preventing the caller's prior anonymous lock from being double-counted as an "other lock".
  - Automatically claims or removes anonymous session locks when an authenticated user locks items.
  - Created migration `supabase/migrations/20261124000003_fix_stock_locks_and_profile_sync.sql` and `backend/migrations/0012_fix_stock_locks_and_profile_sync.sql`.
- **Zero-Stock Button Blocking in Customer UI**:
  - In `customer/src/app/cart/page.tsx`, `customer/src/app/menu/page.tsx`, and `customer/src/app/page.tsx`, disabled the `+` increment button whenever an item's stock reaches 0 or all available stock is in the cart (`maxStock <= 0 || item.quantity >= maxStock`).
  - Added real-time stock sync via Supabase browser client fallback in `cart/page.tsx` when API base URL is unreachable on mobile devices.
  - Added "Out of stock" indicator when item stock is 0.
- **Resilient Profile Self-Healing & Verification**:
  - Updated `verifySupabaseToken` in `backend/src/lib/supabase.ts` with self-healing profile upsert and graceful fallback, preventing `Failed to retrieve profile record` from rejecting authenticated user operations.
  - Updated `handle_new_user()` trigger function in database migrations to insert only existing columns (`id, email, display_name, avatar_key, account_type, app_role, created_at, updated_at`).
- **Order Cancellation Inventory Restoration**:
  - In `backend/src/routes/adminOrders.ts`, restored `menu_items.stock_quantity` and created `inventory_logs` entries with `reason: 'order_cancelled'` whenever an order is cancelled by canteen managers.

### Removed
- **Wallet & Testing Wallet System Entirely Purged**:
  - Removed all wallet tables and functions (`public.wallets`, `public.wallet_transactions`, `pay_order_with_wallet`, `adjust_wallet_balance`, `get_or_create_wallet`) via `supabase/migrations/20261124000002_remove_wallet.sql` and `backend/migrations/0011_remove_wallet.sql`.
  - Deleted backend wallet routes `backend/src/routes/wallet.ts` and `backend/src/routes/adminWallet.ts`, and unmounted them from `backend/src/routes/api.ts`.
  - Purged `testing_wallet` from payment methods in `backend/src/types/env.ts`, `backend/src/routes/orders.ts`, and `backend/src/routes/reports.ts`.
  - Deleted customer and admin wallet pages: `customer/src/app/wallet/page.tsx` and `admin/src/app/wallets/page.tsx`.
  - Cleaned wallet statistics from admin dashboard (`admin/src/app/page.tsx`) and financial page (`admin/src/app/financial/page.tsx`).

### Added
- **Categories 2-Column Mobile Box Cards (`admin/src/app/menu/page.tsx`)**:
  - Added responsive 2-column mobile cards (`grid grid-cols-2 gap-3 md:hidden`) displaying category sort order badge, name, description, active status toggle switch, edit modal, and delete button.
- **Teacher Management Mobile UI (`admin/src/app/staff-requests/page.tsx`)**:
  - Transformed faculty management into responsive 2-column cards on mobile view with avatar badges, Post-Pay status, email with icons, and full-width revoke action buttons.

### Fixed
- **Post-Migration Profile Retrieval Failure**:
  - Resolved `Failed to retrieve profile record` error occurring after applying migration `20261124000001_database_cleanup.sql`.
  - Updated `backend/src/lib/supabase.ts` (`verifySupabaseToken`) to query only existing columns (`id, display_name, avatar_key, account_type, app_role, created_at, updated_at`) instead of dropped legacy columns (`requested_account_type`, `approved_account_type`, `staff_approval_status`, `reviewed_by`, `reviewed_at`).
  - Updated `backend/src/routes/admin.ts`, `backend/src/routes/orders.ts`, `backend/src/routes/reports.ts`, `backend/src/routes/staffRequests.ts`, and `customer/src/context/AuthContext.tsx` to strictly use `account_type` (`staff_t` vs `student`) without referencing removed request columns.

### Added
- **Admin Inventory & Menu 2-Column Mobile Box Cards**:
  - Transformed pantry inventory (`admin/src/app/inventory/page.tsx`) and menu dish list (`admin/src/app/menu/page.tsx`) into responsive 2-column box cards on mobile devices (`grid grid-cols-2 gap-3 md:hidden`).
  - Added food image/icon, name, category pill, price, stock counter with color-coded portions, tracking status, quick availability toggle (`Available` vs `86`), and edit/restock modal drawer triggers.
- **Faculty Pay Later Live Logs on Dashboard**:
  - Implemented `GET /api/v1/admin/reports/pay-later-logs` in `backend/src/routes/reports.ts` returning pay later orders with customer profile join (`display_name`, `email`, `phone_number`), amount, and settlement status (`paid` vs `unpaid`).
  - Integrated "Teachers Pay Later Logs" section beneath the Real-time Financial Velocity graph on `admin/src/app/page.tsx` with unsettled dues vs settled totals, order details, and `Settled` vs `Due (Unsettled)` status badges.
- **Razorpay Bank Settlements Ledger (`admin/src/app/financial/page.tsx`)**:
  - Added `fetchRazorpaySettlements()` in `backend/src/lib/razorpay.ts` querying `https://api.razorpay.com/v1/settlements`.
  - Added `GET /api/v1/admin/reports/razorpay-settlements` in `backend/src/routes/reports.ts`.
  - Added 3rd tab "Bank Settlements (Razorpay -> Bank)" in `admin/src/app/financial/page.tsx` displaying bank transfer amount, Razorpay fees, tax, bank UTR reference numbers, status, and settlement date.
- **Customer Settings Password Modal Auto-Close & Confirmation Notice**:
  - In `customer/src/app/settings/page.tsx`, closed the password change dialog immediately upon successful update and surfaced a persistent 4-second confirmation banner at the top of the page.
- **Database Cleanup & Security Hardening (`supabase/migrations/20261124000001_database_cleanup.sql`)**:
  - Dropped unused table `public.storage_assets`.
  - Dropped obsolete request and identification columns from `public.profiles`: `teacher_id`, `requested_account_type`, `approved_account_type`, `staff_approval_status`, `reviewed_by`, `reviewed_at`.
  - Added non-negative inventory constraint (`stock_quantity >= 0`).
  - Hardened stored procedures `cleanup_expired_cart_locks`, `lock_cart_item`, and `release_cart_locks` with explicit `SET search_path = public`.

### Added
- **Direct Razorpay Live Payment Logs & Verification Integration**:
  - Replaced database-backed "Today's Live Payments" on the Admin Dashboard (`admin/src/app/page.tsx`) with direct API integration querying Razorpay (`https://api.razorpay.com/v1/payments`).
  - Added `fetchRazorpayPayments()` in `backend/src/lib/razorpay.ts` and `GET /api/v1/admin/reports/razorpay-payments` in `backend/src/routes/reports.ts`.
  - Filtered strictly to Razorpay transactions initiated today (since 12:00 AM IST, UTC+05:30) with real-time gross amount, gateway status, payment method (UPI VPA, Card, Netbanking), and direct payer information.
  - Added dedicated "Razorpay Live Logs (Gateway API)" tab in `/financial` with date range filter (`Today` vs `All History`), live total captured amount in ₹, fees, net revenue, and transaction details to directly cross-verify money received in Razorpay.
- **Non-Mutating Stock Reservation Architecture (`supabase/migrations/20261124000000_remove_teacher_id_and_fix_stock_locks.sql`)**:
  - Decoupled `cart_item_locks` from physical `menu_items.stock_quantity`: `lock_cart_item` computes available stock against active locks held by other sessions and records the reservation without pre-decrementing `menu_items.stock_quantity`.
  - Resolved double-deduction stock bug where items with limited portions (e.g. 2 portions) were decremented to 0 during cart addition and subsequently rejected at checkout with "insufficient stock (available: 0)".
  - Updated `orders.ts` and `place_order` to perform single on-placement stock decrement and automatically purge user cart locks upon order confirmation.
  - In Customer Cart (`/cart`), Home (`/`), and Menu (`/menu`), items at or exceeding available stock disable the `+` increment button, render it in a disabled grey state, and display a "Max stock reached" badge.

### Removed
- **Teacher ID (`teacher_id`) Total Removal Across Database & Applications**:
  - Dropped `teacher_id` column, unique constraint `uq_profiles_teacher_id`, and index `idx_profiles_teacher_id` from `public.profiles`.
  - Removed `teacher_id` from backend schemas, API responses, admin QR scanner, customer profile, staff-requests management, and auth triggers.
  - Removed Teacher ID badge from customer profile header and simplified teacher display in admin scanner.

### Added
- **Inventory Stock Ceiling Enforcement on Order Increments**:
  - Disabled `+` increment button and `+ Add` button across Menu (`/menu`), Home (`/`), and Cart (`/cart`) when an item's available inventory reaches zero or when cart quantity matches available stock portions.
  - Added warning banner feedback in the Cart modal if a user attempts to increment quantity beyond available portions.
- **Direct Faculty Teacher Management (`admin/src/app/staff-requests/page.tsx`)**:
  - Overhauled Staff Requests into a dedicated "Teachers Management" administrative module.
  - Administrators can directly register new faculty teachers with email, initial password, full name, and Teacher ID via `POST /api/v1/admin/staff-requests/teachers/create`.
  - Administrators can promote any existing registered user account to Faculty Teacher (`staff_t`) with a designated Teacher ID via `POST /api/v1/admin/staff-requests/teachers/assign`.
  - Added faculty teacher revocation via `POST /api/v1/admin/staff-requests/teachers/revoke`.
- **Integrated Category Management in Menu Management (`admin/src/app/menu/page.tsx`)**:
  - Merged category creation, editing, active status toggling, and deletion into the Menu Management page via a dual-tab switcher (`Menu Dishes` vs `Categories`).
  - Added category edit modal, display sort order controls, and direct category deletion.
- **Admin Dashboard Real Financial Velocity & Today's Live Payments (`admin/src/app/page.tsx`)**:
  - Replaced static SVG mock graphs with a mathematically computed, dynamic SVG velocity curve mapped directly to real database orders by timeframe (`daily`, `weekly`, `monthly`).
  - Added dynamic Y-axis and X-axis scaling based on live revenue totals.
  - Converted top staff request card to "Teachers Registered" metric linking to `/staff-requests`.
  - Replaced staff request queue on the right sidebar with "Today's Live Payments" listing today's customer names, order numbers, times, amounts, and payment method badges.
- **Financial Ledger & Payment Audit Logs Page (`admin/src/app/financial/page.tsx`)**:
  - Created dedicated `/financial` audit ledger displaying all historical transactions, customer details, payment gateway references (`razorpay_payment_id`), and payment statuses.
  - Added real-time text search filtering across Order #, customer name, email, and transaction ID.
  - Integrated 3-column simplified Excel export (`Order No`, `Payment Date`, `Total Payment Money`).
- **Customer Orders Filter (Today vs Past Orders)**:
  - In `customer/src/app/orders/page.tsx`, orders are partitioned by date: today's orders are shown by default, with an expandable "Show Past Orders" section.

### Changed
- **Admin Navigation Role-Gating & Mobile Sign Out**:
  - For `admin` role: Sidebar displays strictly Dashboard (`/`), QR Scanner (`/scan`), Menu Management (`/menu`), and Teachers (`/staff-requests`).
  - For `staff` role: Sidebar displays strictly QR Scanner (`/scan`) and Inventory (`/inventory`).
  - Added persistent mobile Sign Out button to the admin bottom navigation bar.
- **Cart Expiry Notification Duration**:
  - Updated cart reservation expiration notice timer to disappear automatically after exactly 4 seconds.
- **Floating Cart Bottom Nav Clearance**:
  - Adjusted `.floating-cart-bottom` clearance in `customer/src/app/globals.css` to `calc(7rem + max(0.75rem, env(safe-area-inset-bottom, 0px)))`, ensuring generous clearance above `MobileBottomNav` across all screen densities.

### Removed
- **Teacher Request Workflow & Signup Role Selector Removed**:
  - Removed self-service teacher role requests and role selection tabs from `customer/src/app/signup/page.tsx`. New registrations default to `student`.
- **Guest Role Eliminated**:
  - Removed `guest` account type across all customer and admin typing, badges, settings, and profile views.


### Added
- **Optical QR Code Scanner Engine & Modern Scanner UI Overhaul (`admin/src/app/scan/page.tsx`)**:
  - Implemented dual-engine continuous video frame analysis using native hardware-accelerated `BarcodeDetector` with pure JavaScript canvas fallback via `jsqr`.
  - Added modern animated viewfinder with target corner brackets, glowing glassmorphic overlay, and sweeping orange laser line animation (`animate-scanner-laser`).
  - Added camera controls: Front/Rear camera switcher (`SwitchCamera`), flashlight/torch toggle (`Flashlight`), and image/screenshot upload decoder (`ImageIcon`).
  - Integrated synthesized Web Audio API chime (two-tone 880Hz to 1760Hz beep) and haptic vibration (`navigator.vibrate`) upon successful scan detection.
  - Enhanced order verification card: Interactive item packing checklist with individual item checkboxes and "Check All" toggle, bold order number, role badge, instant "Dispatch Meal (Mark as Collected)" button, and "Scan Next Order" quick reset.
  - Improved QR code generation contrast and quiet zone margin (`margin: 2`, `errorCorrectionLevel: 'M'`) across customer tracking and receipts.

### Added
- **Faculty & Staff Pay Later Online Dues Settlement via Razorpay**:
  - Implemented custom dues settlement modal in `customer/src/app/profile/page.tsx` allowing faculty members to enter custom partial or full payment amounts.
  - Added quick-preset chips (Pay Full, ₹500, ₹200, ₹100, ₹50) and live calculation of remaining debt after payment.
  - Integrated with Razorpay checkout gateway dynamically supplied via backend without requiring any Razorpay public key in customer frontend environment.
  - Added backend endpoints in `backend/src/routes/orders.ts`:
    - `POST /api/v1/orders/pay-later/initiate-settlement`: Creates Razorpay order for custom amount in paise, validates amount against total outstanding debt, and returns `razorpay_order_id`, `razorpay_key_id`, and `key_id` directly from backend configuration.
    - `POST /api/v1/orders/pay-later/verify-settlement`: Verifies Razorpay checkout signature, applies FIFO payment reduction across pending pay later orders (marking completely covered orders as `paid` and updating remaining totals on fractional orders), and records verified payment in `payments` table.
- **Backend-Driven Razorpay Gateway Initialization**:
  - Removed all frontend environment dependencies on `NEXT_PUBLIC_RAZORPAY_KEY_ID`.
  - Both takeaway order checkout (`/checkout`) and dues settlement (`/profile`) dynamically resolve `razorpay_key_id` delivered directly by backend order initialization responses.

### Fixed
- **Cart Toggle Mobile Alignment & Safe-Area Aware Bottom Spacing**:
  - Resolved visual overlap between the floating cart bar ("View Cart") and the curved `MobileBottomNav` dock.
  - Created `.floating-cart-bottom` utility in `customer/src/app/globals.css` with dynamic `calc(6rem + max(0.75rem, env(safe-area-inset-bottom, 0px)))` positioning on mobile and `1.5rem` (`md:bottom-6`) on desktop, ensuring an exact 16px floating clearance above `MobileBottomNav`.
  - Updated `customer/src/app/page.tsx` and `customer/src/app/menu/page.tsx` to use `.floating-cart-bottom` and expanded bottom scroll padding from `pb-36` to `pb-44` so all bottom dishes remain fully visible when the cart bar is active.
- **Cart Expiry Notification Behavior & Route Scoping**:
  - Removed cart reservation expiry notification banners from `customer/src/app/menu/page.tsx` so the notice is scoped exclusively to the Cart page (`/cart`).
  - Added 1-minute auto-dismiss timer (`EXPIRED_NOTICE_DURATION_MS = 60000`) in `customer/src/context/CartContext.tsx` with local storage timestamp persistence (`cafteria_cart_expired_at`). The notification automatically hides 60 seconds after reservation expiry or immediately upon adding new dishes.
- **Order QR Code Expiry at 10:00 PM Indian Standard Time (IST)**:
  - Created universal `isOrderQrExpired()` utility in `backend/src/utils/orderExpiry.ts` and `customer/src/lib/orderExpiry.ts` that calculates the exact 10:00 PM IST (22:00 IST / UTC+05:30) service cutoff for any order.
  - Backend enforcement: `POST /api/v1/admin/orders/collect-qr` and `POST /api/v1/admin/orders/:id/collect` reject attempts to collect uncollected meals past 10:00 PM IST with `400 QR_EXPIRED`. `POST /verify-qr` returns `is_qr_expired: true` and sets collection eligibility to false.
  - Customer tracking and receipts: `customer/src/app/orders/track/page.tsx` and `customer/src/app/orders/receipt/page.tsx` detect expired uncollected orders and display a clear "Collection Pass Expired" card instead of the active QR code.
  - Added backend unit tests in `backend/tests/reconfigured_roles.test.ts` verifying that scanning an order past 10:00 PM IST is rejected with `QR_EXPIRED`.

### Fixed
- **Customer Mobile Header Filter & Real Dedicated Search Experience**:
  - Wired mobile header category filter button (`SlidersHorizontal`) in `customer/src/app/page.tsx` to launch an interactive category selection bottom modal with live dish counts and category icons.
  - Implemented dynamic active filter indicators on the filter button and category rail pills when filtering dishes by category.
  - Replaced inline mixed search rendering with a dedicated real-time Search Results list view when `searchQuery` is active:
    - Bypasses static Categories horizontal rail and Hot Products during active queries.
    - Displays exact search query summary, matching item count, clear search button (`X`), and category filter pill.
    - Renders search matches in a full horizontal list layout with dish image, category tag, title, description, price, and direct Add / quantity steppers.
    - Provides a dedicated zero-result empty state with quick actions to browse all dishes or search across all categories.
    - Added quick clear (`X`) buttons directly inside both mobile and desktop search input bars.

### Removed
- **Pay at Counter Payment Option Removed Entirely**:
  - Removed `counter_cash` ("Pay at Counter (Cash/Physical UPI)") option, radio selector, and confirmation buttons from `customer/src/app/checkout/page.tsx`. Only Razorpay online payment and Faculty Pay Later (`staff_t`) remain available.
  - Updated `customer/src/app/payment-faq/page.tsx` to eliminate all mentions of paying at the counter.
  - Updated `customer/src/components/ReceiptPrinterAnimation.tsx` takeaway ticket to display `'PAID ONLINE (UPI)'` if paid, `'FACULTY CREDIT (PAY LATER)'` if faculty credit, or `'PAYMENT PENDING'` instead of the legacy `'PAY AT COUNTER'`.
  - Updated `customer/src/app/profile/page.tsx` settlement description to specify direct online UPI settlement.
  - Scanned and eliminated all comments across modified customer source files per `AGENTS.md`.

### Fixed
- **Admin Menu & Category Page Data Document & Items Display Issue**:
  - Resolved issue where active dishes and categories failed to render on the Admin Menu page (`/menu`) due to data shape mismatch (`menuBody.data?.items` vs array `menuBody.data`). Implemented defensive array/object normalization (`Array.isArray(body.data) ? body.data : body.data?.items`).
  - Added cache-busting timestamp queries (`?t=${Date.now()}`) and `{ cache: 'no-store' }` headers across `admin/src/app/menu/page.tsx`, `admin/src/app/categories/page.tsx`, and `admin/src/app/page.tsx` to ensure real-time synchronization with database updates.
  - Added strict `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` response headers on backend `adminMenuRouter.get('/')` and `adminCategoriesRouter.get('/')`.
  - Configured `adminCategoriesRouter` to permit `staff` store workers alongside `developer` and `admin`, preventing 403 Forbidden errors when staff workers manage dishes.
  - Corrected inventory item availability toggle in `admin/src/app/inventory/page.tsx` from 404 endpoint `/api/v1/admin/menu/items/:id` to `/api/v1/admin/inventory/:id`.
  - Cleaned up unused imports across admin components with zero UI design changes and zero comments.

### Added
- **Admin Category Editing & Removal Capabilities**:
  - Added dedicated Edit Modal on the Admin Categories page (`/categories`) to update category name, description, sort order, and active visibility status via `PATCH /api/v1/admin/categories/:id`.
  - Added category deletion capability with `DELETE /api/v1/admin/categories/:id`. Includes server-side dependency check verifying if menu items reference the category, safely preventing foreign key constraint violations with user-friendly error guidance when dishes remain assigned.
  - Added action buttons (Edit, Active/Inactive toggle, Delete) for each row in the categories list.
- **Admin Menu Item Editing & Permanent Removal Capabilities**:
  - Added comprehensive item editing modal to the Admin Menu page (`/menu`), enabling canteen staff and administrators to edit dish name, category, price in ₹, description, catalog image (with presigned R2 replacement or removal), kitchen availability, and archive status.
  - Added permanent dish removal feature with confirmation prompt, invoking `DELETE /api/v1/admin/menu/:id?permanent=true` to delete items directly from the database without breaking order history (`order_items.menu_item_id` foreign keys are preserved with `ON DELETE SET NULL`).
  - Added quick Archive and Restore actions in the menu table so items can be easily hidden or brought back to the active customer catalog.
  - Updated `backend/src/routes/menu.ts` `adminMenuRouter.delete('/:id')` to handle `?permanent=true` queries and expanded authorization to `['developer', 'admin', 'staff']`.
- **Full Role Systems & Assigned Modes Reconfiguration Across Stack**:
  - Reconfigured the role and authorization systems across customer frontend, admin frontend, backend API, and database to eliminate naming collision between campus teachers and canteen workers.
  - **Customer 3-Tier Classification (`account_type`)**:
    - `student`: Standard student diners with online pre-ordering via Razorpay.
    - `staff_t`: College teachers and faculty members, registered with unique Teacher ID, subject to admin approval for Faculty Pay Later credit privileges. Designated explicitly as `staff_t` in database schema to resolve conflicts with store workers.
    - `guest`: Visitors, guest lecturers, parents, or external campus diners. Registers without Teacher ID, bypasses staff approval queues, and places orders with standard Razorpay payment.
  - **Admin 5-Tier Operational Role System (`app_role`)**:
    - `developer`: Full access plus developer debug tools, system diagnostics, and user role authority (`/developer`).
    - `admin`: Full operations authority over orders queue, menu items, categories, inventory, teacher verification review board, and financial reports without developer tools.
    - `staff` (Store Worker): Canteen floor and kitchen workers who can view the live orders queue, scan QR tokens to accept checkout, update portion stocks, and add new dish stocks.
    - `retail`: Stock/inventory manager ONLY. Restricted strictly to viewing pantry stock quantities and updating portion levels (cannot view orders queue, scan QR codes, or add new items).
    - `printer`: Hardware kiosk/terminal role equipped with barcode/QR scanner and thermal receipt bill printer (`/printer`). Scans customer pickup tokens to accept checkouts and generates thermal bills via `/collect-qr` and `/:id/receipt`.
  - **Hardware Kiosk & Thermal Printer Interface (`admin/src/app/printer/page.tsx`)**:
    - Created future-ready hardware terminal interface with auto-focused scanner stroke capture, automated token submission via `POST /api/v1/admin/orders/collect-qr`, live ESC/POS thermal receipt preview, auto-print triggering, and hardware settings.
  - **Database Migration (`supabase/migrations/20261121000000_reconfigure_roles_and_account_types.sql` & `backend/migrations/0010_reconfigure_roles_and_account_types.sql`)**:
    - Added check constraints: `account_type IN ('student', 'staff_t', 'guest')` and `app_role IN ('customer', 'developer', 'admin', 'retail', 'staff', 'printer')`.
    - Migrated legacy `staff` account types to `staff_t`.
    - Updated `handle_new_user()`, `review_staff_request()`, and `set_user_role()` database triggers and functions.
  - **Backend API Endpoints & Route Guards**:
    - Updated `verifySupabaseToken()` to map all 6 `app_role` and 3 `account_type` values without lossy fallback.
    - Updated route guards in `adminRouter`, `adminOrdersRouter`, `adminInventoryRouter`, `adminMenuRouter`, `staffRequestsRouter`, and `ordersRouter`.
    - Added comprehensive unit test suite in `backend/tests/reconfigured_roles.test.ts`. 100% test pass rate (88/88 tests passing).
  - **Zero Comments Enforcement**:
    - Scanned and verified zero comments across all modified source code files (`.ts`, `.tsx`, `.js`, `.css`) in customer, admin, and backend.
- **Admin Dashboard Visual Balance & Warmth Enhancement (`admin/src/app/page.tsx`)**:
  - Enhanced Admin homepage color balance by infusing warm culinary orange (`#F47721`), peach (`#FFF7F0`), and amber accents across stat cards, financial stream, and quick dispatch grid without changing layout or element positions.
  - Prominently styled the hero "Scan QR Pass" button in Counter Fast Dispatch with a high-contrast orange gradient (`from-[#F68536] via-[#F47721] to-[#E06310]`), elevation shadow, and focus ring to make it the most prominent action on the screen.
  - Upgraded Live Orders Queue stat card with a warm peach gradient background (`from-[#FFF7F0] via-white to-white`), orange icon tile, and bold status pill.
  - Enhanced Financial Overview card with dedicated styled pills for Gross, UPI, and Pay Later totals, and richer gradient fills and stroke lines in the SVG velocity chart.
  - Styled Live Kitchen Stream active `ORDER_PLACED` tickets with soft peach highlights and vibrant orange action buttons.
  - Zero comments maintained across source code. Verified with `tsc --noEmit`.
- **Admin UI Theme Parity Redesign (`admin/`)**:
  - Restyled entire Admin dashboard to achieve 100% theme parity with the Customer UI based on `design.md`.
  - Upgraded base canvas to pure white (`#FFFFFF`) with `#252525` high-contrast typography, `#666666` secondary text, and `#EEEEEE` 1px borders.
  - Applied primary warm culinary orange (`#F47721`), hover state (`#E06310`), and soft peach highlights (`#FFF7F0`).
  - Added organic curved wave SVG vector grounding the bottom into the `#F47721` footer with mandatory institutional attribution: `Designed and Developed by IEDC CEV · CAFETERIA · College of Engineering Vadakara`.
  - Restyled all Admin components and pages: `AdminSidebar`, `Header`, `Footer`, `ApiHealthBadge`, `page.tsx` (Operations Dashboard), `orders/page.tsx` (Kitchen Queue), `orders/receipt/page.tsx`, `scan/page.tsx` (QR Scanner), `inventory/page.tsx` (Portion Manager), `menu/page.tsx` (Catalog Items), `categories/page.tsx` (Taxonomy), `staff-requests/page.tsx`, `wallets/page.tsx`, `developer/page.tsx`, `login/page.tsx`, `unauthorized/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, and `not-found.tsx`.
  - Zero comments in production source files. Verified with clean `tsc --noEmit` and successful 16/16 route Next.js static build.
- **Theme Engine & Glassmorphic Dark Mode (`customer/src/context/ThemeContext.tsx`, `customer/tailwind.config.ts`, `customer/src/app/globals.css`, `customer/src/app/settings/page.tsx`)**:
  - Added full glassmorphic dark mode support with Tailwind `darkMode: 'class'`.
  - Added 3-way theme toggle (`Device`, `Dark`, `Light`) in Settings with `Device` as default, actively tracking `window.matchMedia('(prefers-color-scheme: dark)')` live OS theme changes.
- **Mandatory Auth Gate & Welcome Landing Screen (`customer/src/components/WelcomeLanding.tsx`, `customer/src/app/page.tsx`, `customer/src/app/menu/page.tsx`, `customer/src/app/cart/page.tsx`, `customer/src/app/orders/page.tsx`)**:
  - Unauthenticated visitors on any device are presented with a dedicated Welcome Landing page featuring "Start with email", Google OAuth, and "Sign In".
  - Protected routes (`/menu`, `/cart`, `/orders`, `/profile`, `/settings`, `/checkout`) automatically redirect unauthenticated users to `/login`.
- **Minimalist Login & Sign-Up Redesign (`customer/src/app/login/page.tsx`, `customer/src/app/signup/page.tsx`)**:
  - Clean minimalist layout matching mobile reference design with email, password with show/hide eye toggle, orange pill action buttons, Google OAuth, and role selection with Teacher ID support.
- **Floating Curved Bottom Navigation Dock (`customer/src/components/MobileBottomNav.tsx`)**:
  - Floating glassmorphic dock (`rounded-[28px]`, `backdrop-blur-xl`, border, shadow, safe-area-bottom, active orange highlight) hidden on auth routes and for unauthenticated guests.
- **Brand Title, Dynamic Theme Icons & Social OpenGraph Banner (`customer/src/components/Navbar.tsx`, `customer/src/components/Footer.tsx`, `customer/src/components/SidebarDrawer.tsx`, `customer/src/app/layout.tsx`, `customer/src/app/page.tsx`)**:
  - Integrated `logo title.svg` across desktop Navbar and Footer.
  - Dynamic theme icons: Light theme icon uses orange bowl (`cafe ico 1.png`); Dark theme icon uses white bowl (`cafe ico 2.png`).
  - Removed in-page banner element from `page.tsx` and configured `banner.png` exclusively as the dedicated social share card preview (`openGraph.images` and `twitter.images` with `metadataBase`) for WhatsApp, Telegram, and social platforms.
- **Strict No-Refund & No-Cancellation Policy Disclosures (`customer/src/app/checkout/page.tsx`, `customer/src/app/payment-faq/page.tsx`, `customer/src/app/terms/page.tsx`, `customer/src/app/orders/receipt/page.tsx`, `customer/src/app/orders/track/page.tsx`)**:
  - Disclosed upfront across checkout, order tracking, printable receipts, terms of service, and payment FAQs that freshly prepared takeaway food is strictly non-refundable and cannot be cancelled or modified once placed.

### Changed
- **Next.js Security Upgrade to 16.4.6 (`customer/`, `admin/`)**:
  - Upgraded Next.js from `16.4.3` to patched `16.4.6` in both `customer` and `admin` packages resolving published security advisory.
  - Configured `experimental.agentUpgrade: 'security'` in `customer/next.config.mjs` and `admin/next.config.mjs`.
  - Verified clean static HTML exports across all 21 customer routes and 16 admin routes.
- **Post-Authentication Redirection to Home Page (`customer/src/context/AuthContext.tsx`, `customer/src/app/verify-email/page.tsx`)**:
  - Configured Google OAuth `redirectTo` callback in `AuthContext.tsx` to redirect users directly to the home page (`/`) instead of the profile page upon signing in or registering.
  - Updated email verification OTP completion flow in `verify-email/page.tsx` to automatically redirect users to the home page (`/`) instead of `/profile`.
- **Complete Removal of Testing Wallet Subsystem**:
  - Removed testing wallet from customer checkout payment options (`customer/src/app/checkout/page.tsx`).
  - Removed wallet balance displays and wallet navigation links across Navbar, Footer, and Sidebar Drawer.
  - Replaced `/wallet` route with instant redirect to `/` (`customer/src/app/wallet/page.tsx`).
  - Removed wallet payment option from Pay Later settlement modal on `/profile` (`customer/src/app/profile/page.tsx`).
  - Removed "Wallets & Credit" navigation link from Admin sidebar (`admin/src/components/AdminSidebar.tsx`).
- **Staff Requests Safe Column Selection & PostgreSQL Error Resolution (`backend/src/routes/staffRequests.ts`, `admin/src/app/staff-requests/page.tsx`)**:
  - Replaced `.select()` (select all) in staff approval/rejection updates with explicit column selection to prevent `column profiles.email does not exist` PostgreSQL schema errors.
  - Added helpful diagnostic feedback banner on admin staff requests page guiding administrators if remote Supabase schema migration `20261111000000_add_email_to_profiles.sql` is pending.

### Fixed
- **Real-Time Menu & Catalog Cache Busting (`backend/src/routes/menu.ts`, `backend/src/routes/categories.ts`, `customer/src/app/page.tsx`, `customer/src/app/menu/page.tsx`, `customer/src/app/checkout/page.tsx`)**:
  - Added strict `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` response headers on public `/api/v1/menu` and `/api/v1/categories` routes to prevent Cloudflare edge and browser caching of menu/category listings when modified by admin.
  - Implemented dynamic timestamp cache-busting (`?t=${Date.now()}`) and `{ cache: 'no-store' }` in customer catalog requests across home (`/`), menu (`/menu`), and checkout cart validation (`/checkout`).
- **Payment Verification Resilience & Order Lookup Fallback (`backend/src/routes/orders.ts`, `customer/src/app/checkout/page.tsx`, `customer/src/app/checkout/success/page.tsx`, `backend/tests/phase4.test.ts`)**:
  - Fixed 400 Bad Request verification failure by making `order_id` optional in `VerifyPaymentSchema` and adding fallback lookup by `razorpay_order_id` in `POST /api/v1/orders/verify-payment`.
  - Added explicit `order_id` alongside `id` in `POST /api/v1/orders` responses for both new orders and idempotent replays.
  - Resolved `order_id` undefined issue in `customer/src/app/checkout/page.tsx` by resolving `const orderId = data.data.id || data.data.order_id` and passing it to the server verification payload and success redirect.
  - Updated `customer/src/app/checkout/success/page.tsx` to read both `order_id` and `id` search parameters (`searchParams.get('order_id') || searchParams.get('id')`).
  - Added comprehensive unit tests in `backend/tests/phase4.test.ts` covering both standard order ID verification and Razorpay order ID fallback verification.
- **Checkout "Failed to Fetch" & Trailing Slash Resolution (`customer/src/app/checkout/page.tsx`, `customer/.env.local`, `backend/src/middleware/cors.ts`, `backend/src/routes/orders.ts`)**:
  - Fixed "Failed to fetch" browser error on order checkout by moving `idempotency_key` into the JSON payload body and removing the custom `'Idempotency-Key'` HTTP header, preventing CORS preflight request failures.
  - Added `'Idempotency-Key'` and `'idempotency-key'` to `Access-Control-Allow-Headers` in `backend/src/middleware/cors.ts` and enabled dynamic localhost/127.0.0.1 CORS origin allowance for development.
  - Sanitized `API_BASE_URL` across all frontend pages (`checkout`, `cart`, `menu`, `orders`, `profile`, `page.tsx`, etc.) with `.replace(/\/+$/, '')` and removed trailing slash from `customer/.env.local` to prevent malformed double-slash endpoints (`//api/v1/orders`).
- **Staff Requests Fallback & Supabase Email Sync (`admin/src/app/staff-requests/page.tsx`, `backend/migrations/0009_add_profile_email.sql`)**:
  - Resolved `column profiles.email does not exist` PostgreSQL error by adding a resilient direct Supabase fallback in `admin/src/app/staff-requests/page.tsx` for both loading requests and processing approvals/rejections, ensuring the board operates seamlessly even if remote API calls encounter schema mismatches.
  - Added migration `0009_add_profile_email.sql` to add `email text` to `public.profiles`, backfill from `auth.users`, and keep it updated via `handle_new_user()`.
- **Comprehensive Dark Mode Glassmorphism Audit (`customer/`)**:
  - Eliminated all lingering white elements across all customer pages (`page.tsx`, `menu/page.tsx`, `cart/page.tsx`, `orders/page.tsx`, `orders/track/page.tsx`, `orders/receipt/page.tsx`, `profile/page.tsx`, `settings/page.tsx`, `login/page.tsx`, `signup/page.tsx`, `checkout/success/page.tsx`).
  - Implemented high-contrast dark glassmorphism surfaces (`bg-[#161822]/90 backdrop-blur-md border border-white/10`) inspired by food delivery applications (Zomato/Swiggy/Zepto).
  - Ensured `useTheme()` client context is safely accessed with resilient fallback for static export generation.
- **Database Query Fix for Staff Requests & Admin Users (`backend/src/routes/staffRequests.ts`, `backend/src/routes/admin.ts`, `backend/src/routes/adminOrders.ts`, `backend/src/routes/reports.ts`)**:
  - Resolved `column profiles.email does not exist` PostgreSQL error in staff requests endpoint (`GET /api/v1/admin/staff-requests`) by removing direct `email` column selection on `public.profiles`.
  - Enriched user records dynamically with their email addresses fetched from `auth.users` via `adminClient.auth.admin.listUsers()` / `getUserById()`.
  - Added migration `supabase/migrations/20261111000000_add_email_to_profiles.sql` and updated `supabase/complete_setup.sql` to include `email text` on `public.profiles` populated automatically from `auth.users` in `handle_new_user()`.

### Changed
- **Admin Mobile Bottom Navigation Bar (`admin/src/components/AdminSidebar.tsx`, `admin/src/app/globals.css`)**:
  - Moved mobile view navigation buttons from the top bar to a docked bottom navigation bar (`md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#121316]/95 backdrop-blur-md border-t border-[#1e1f25] px-2 py-1.5 shadow-2xl safe-area-bottom print:hidden`).
  - Added role-gated buttons with clean icons, concise 1-word labels (`Dashboard`, `Orders`, `Scanner`, `Inventory`, `Menu`, `Categories`, `Staff`, `Wallets`, `Developer`), active `#f5a4c6` pink pill highlight, and smooth horizontal scrolling support (`.no-scrollbar`).
  - Retained the 80px left-side vertical navigation rail on desktop (`hidden md:flex md:w-20`).
  - Updated all admin page content containers (`admin/src/app/page.tsx`, `orders`, `scan`, `inventory`, `menu`, `categories`, `staff-requests`, `wallets`, `developer`, `orders/receipt`) with bottom padding (`pb-24 md:pb-7` / `pt-8 pb-24 md:py-8`) so fixed bottom navigation never obscures content or action buttons.
  - Added `.safe-area-bottom` utility in `admin/src/app/globals.css` for mobile viewport clearance.

- **Branding Update from ALEXATEL to Cafeteria.cev (`admin/`)**:
  - Replaced all legacy `ALEXATEL` branding, tags, and titles across the admin suite with `Cafeteria.cev` (including `AdminSidebar.tsx`, `Header.tsx`, `Footer.tsx`, and all pages: `page.tsx`, `categories`, `developer`, `inventory`, `menu`, `orders`, `scan`, `staff-requests`, `wallets`, `login`, `forgot-password`, `reset-password`).
- **Removed API Operational Badge from Admin Header (`admin/src/components/Header.tsx`)**:
  - Removed `<ApiHealthBadge />` component from the top admin navigation header for a cleaner, unified administrative interface.

### Added
- **Customer Floating Cart Bar on Home (`customer/src/app/page.tsx`)**:
  - Added floating bottom cart checkout pill on the home page when items are selected or in the cart, matching the menu page experience.
  - Displays total quantity, earliest lock countdown, live subtotal in INR, and 1-click "View Cart" navigation link.
- **Menu Live Search Bar (`customer/src/app/menu/page.tsx`)**:
  - Added real-time client-side search bar filtering dishes by dish name, category, and description.
  - Integrated cleanly inside both mobile curved header and desktop curved hero card with clear (X) button.
- **Preset Avatar Picker (`customer/src/app/profile/page.tsx`)**:
  - Replaced camera file upload prompt with interactive modal displaying campus preset SVG avatars (`avatar-1.svg` to `avatar-5.svg`).
  - Saves choice immediately to user profile via `updateAvatarKey` and renders active selection badge.
- **Change Password Modal Popup Card (`customer/src/app/settings/page.tsx`)**:
  - Replaced inline password input form with dedicated "Change Password" button that opens an accessible modal popup card with validation, error/success messaging, and auto-dismissal.

### Changed
- **Curved Header UI System (`customer/src/app/menu/page.tsx`, `customer/src/app/cart/page.tsx`, `customer/src/app/orders/page.tsx`)**:
  - Unified customer application headers with the home page's signature curved gradient (`rounded-b-[2.5rem] bg-gradient-to-r from-[#ff5e3a] via-[#ff7043] to-[#ffa040]` on mobile, `rounded-3xl` gradient hero card on desktop).
- **Automatic Cart Lock Expiration & Item Removal (`customer/src/context/CartContext.tsx`)**:
  - Added per-item expiration tracking (`expires_at`) to `CartItem`.
  - Built second-by-second expiration checker that automatically unlocks and evicts expired items from the cart state and localStorage.
  - Automatically triggers backend `syncBackendReleaseAll` and shows expiration notice when all locked items expire.
- **Removal of Order Cancellation (`customer/src/app/payment-faq/page.tsx`, `customer/src/app/orders/track/page.tsx`)**:
  - Completely removed order cancellation references and replaced FAQ entry stating orders cannot be cancelled once placed due to immediate kitchen preparation.
- **Profile Page Personal Info Cleanup (`customer/src/app/profile/page.tsx`)**:
  - Removed redundant "Security & Settings" button from the bottom of the personal profile info section.

### Added
- **Admin Order Receipt Endpoint (`GET /api/v1/admin/orders/:id/receipt`)**:
  - Implemented receipt retrieval endpoint in `backend/src/routes/adminOrders.ts` accessible to `developer`, `admin`, `retail`, and `staff` roles.
  - Fetches itemized order records, line totals, customer details (`profiles`), and canteen metadata.
  - Fixes 404 error when cashier/admin views order receipts at `/orders/receipt/?id=...`.
  - Added unit test in `backend/tests/phase4_2.test.ts` verifying receipt retrieval for admin.
- **Admin Left-Side Navigation Rail (`admin/src/components/AdminSidebar.tsx`)**:
  - Created persistent 80px left-side vertical navbar rail matching the home dashboard layout across all admin pages.
  - Features ALEXATEL logo, role-gated vertical icon navigation (Dashboard, Orders, Scanner, Inventory, Menu, Categories, Staff, Wallets, Developer), `#f5a4c6` pink active pill highlight, and bottom sign out button.
  - Integrated into all admin pages: `orders`, `scan`, `inventory`, `menu`, `categories`, `staff-requests`, `wallets`, `developer`, and `orders/receipt`.

### Changed
- **Admin Dashboard UI Overhaul with Live Real Data (`admin/src/app/page.tsx`)**:
  - Completely purged dummy telecom template data (Tariff plans, Monika S. operator consultation, support chat, mock message feeds, and dummy partners).
  - Replaced with real Cafteria operational data:
    - **Active Orders Queue**: Live kitchen order cards with status badges and instant 1-click counter dispatch links.
    - **Pantry Low-Stock Alerts**: Real low stock items from inventory with current portion counts vs thresholds.
    - **Staff Verification Board**: Real pending staff applications with Teacher ID badges.
    - **Real Financial Overview**: Gross revenue, Razorpay online payments, and staff pay later volume with dynamic daily/weekly/monthly velocity chart and `.xlsx` Excel export.
- **Admin Receipt Authorization (`admin/src/app/orders/receipt/page.tsx`)**:
  - Expanded view access from admin-only to all authorized canteen staff roles (`developer`, `admin`, `retail`, `staff`).

### Added
- **Thermal Receipt Printer Checkout Animation (`customer/src/components/ReceiptPrinterAnimation.tsx`)**:
  - Implemented mechanical takeaway printer component on the checkout success screen (`customer/src/app/checkout/success/page.tsx`).
  - Stepped feed mechanical paper animation via pure CSS keyframes (`@keyframes receipt-printer-feed`) matching exact timing (0.9s verification -> 2.4s stepped feed -> completion).
  - Dark hardware chassis (`ReceiptPrinterMachine`), internal screen (`ReceiptPrinterScreen`), dynamic status label with loader/checkmark transitions, and serrated zig-zag tooth tear edge (`clipPath: polygon(...)`).
  - Integrated zero-dependency `QRCodeSvg` component rendering pickup pass, itemized dish list, breakdown, and quick actions ("Track Order", "Print Receipt", "Return to Menu").

### Changed
- **Two-Stage Order Lifecycle Simplification (`ORDER_PLACED` & `COLLECTED`)**:
  - Simplified order fulfillment lifecycle from 3 stages down to 2 stages: `ORDER_PLACED` and `COLLECTED`. Completely removed intermediate `READY_TO_PICK` (`ready_for_pickup`) stage across backend, admin, and customer apps.
  - **Backend (`backend/src/routes/adminOrders.ts`, `orders.ts`, `reports.ts`, `types/env.ts`)**:
    - `OrderStage` type simplified to `'ORDER_PLACED' | 'COLLECTED'`.
    - `POST /api/v1/admin/orders/verify-qr` returns `is_eligible_for_collection: true` directly for `ORDER_PLACED` orders when paid.
    - `POST /api/v1/admin/orders/collect-qr` and `POST /:id/collect` allow direct collection from `ORDER_PLACED`.
    - Updated PostgreSQL / Supabase functions `verify_qr_token` and `collect_order` to permit direct collection from `ORDER_PLACED`.
  - **Admin Scanner (`admin/src/app/scan/page.tsx`)**:
    - Removed `READY_TO_PICK` stage checks and "not ready" warning banner.
    - Upon scanning customer QR code, order data is shown with a prominent action button directly beneath it: "Complete Order (Mark as Collected)".
    - Confirming collection updates the order to `COLLECTED` and displays collection timestamp.
  - **Admin Orders (`admin/src/app/orders/page.tsx`)**:
    - Simplified filter tabs to `All`, `Order Placed`, and `Collected`. Removed "Mark Ready" button and replaced action on `ORDER_PLACED` orders with a direct link to scan/complete the order.
  - **Customer Order Tracking & List (`customer/src/app/orders/track/page.tsx`, `orders/page.tsx`, `orders/receipt/page.tsx`)**:
    - Tracking progress indicator simplified to 2 steps: `1. Order Placed` -> `2. Collected`.
    - Active pickup QR pass displayed in `Order Placed` stage; collection badge displayed in `Collected` stage.

---

## [0.5.0] - 2026-11-08

### Added
- **Orders Navigation in Customer Cart (`customer/src/app/cart/page.tsx`)**:
  - Added "My Orders" buttons to the customer shopping cart page:
    1. In the cart top action bar next to "Clear All Items".
    2. In the empty cart state alongside the "Browse Menu" button.
    3. In the Order Summary sidebar beneath the checkout call-to-action.
- **Inventory PUT and PATCH Support (`PUT /api/v1/admin/inventory/:menuItemId`)**:
  - Registered both `PUT` and `PATCH` methods on `adminInventoryRouter` in `backend/src/routes/adminInventory.ts`.
  - Fixes 404 error when admin inventory adjustments or availability toggles are submitted from `admin/src/app/inventory/page.tsx` via HTTP `PUT`.
  - Added unit test in `backend/tests/phase4.test.ts` verifying inventory updates via `PUT`.
- **Admin QR Order Collection Endpoint (`POST /api/v1/admin/orders/collect-qr`)**:
  - Implemented direct QR verification token collection endpoint in `backend/src/routes/adminOrders.ts` accepting `{ qr_token: string }`.
  - Supports `developer`, `admin`, `retail`, and `staff` roles.
  - Enforces atomic transition to `COLLECTED`, timestamps collection (`collected_at`), consumes QR token (`qr_consumed_at`), and sets `collected_by`.
  - Added unit test suite in `backend/tests/phase4_2.test.ts` covering success, duplicate collection rejection, and missing token rejection.
  - Updated `admin/src/app/scan/page.tsx` with resilient dual-endpoint fallback (`/collect-qr` and `/:id/collect`).
- **Production Payment Integration (Razorpay)**:
  - Integrated Razorpay Standard Checkout in integer paise (INR).
  - Secure backend order creation (`POST /api/v1/orders`), signature verification endpoint (`POST /api/v1/orders/verify-payment`), and webhook handler (`POST /api/v1/webhooks/razorpay`) with constant-time HMAC SHA-256 validation.
  - Added webhook deduplication tracking table `payment_webhook_events` and payment tracking records in `payments` table.
  - Configurable payment provider and modes (`PAYMENT_PROVIDER=razorpay`, `PAYMENT_MODE=test|live`) with safe test-mode testing wallet and faculty pay-later fallback.
- **4-Tier Admin Role System & Authorization**:
  - Enforced 4 distinct operational roles: `developer`, `admin`, `retail`, and `staff` (with `customer` as default diner role).
  - Backend role validation middleware `requireRole(['developer', 'admin', 'retail', 'staff'])` across routes.
  - Dedicated Developer Console (`admin/src/app/developer/page.tsx`) with user role re-assignment (`PATCH /api/v1/admin/users/:id/role`) and infrastructure diagnostics (`GET /api/v1/admin/diagnostics`).
  - Added role badges in Admin header and role-gated navigation tabs.
- **Financial Overview & Multi-Sheet Excel Export**:
  - Backend financial statistics endpoint `GET /api/v1/admin/reports/stats` and fund flow breakdown `GET /api/v1/admin/reports/funds` in `Asia/Kolkata` timezone.
  - Multi-sheet `.xlsx` report export `GET /api/v1/admin/reports/export` generating: Executive Summary, Orders Ledger, Payments Ledger, Inventory Valuation, and User Directory.
  - Admin dashboard export button with dynamic range filtering (`daily`, `weekly`, `monthly`, `all`).
- **Customer Auth & Settings Upgrades**:
  - Google OAuth integration on Customer Login and Signup pages.
  - Teacher ID capture on signup for faculty/staff classification (`profiles.teacher_id`) with 3–20 character format validation and admin review queue.
  - Dedicated Customer Settings page (`customer/src/app/settings/page.tsx`) providing Account Security (password change, Google linking, sign out) and Account Information (email, role, teacher ID verification status).
  - Instagram-style circular profile avatar with camera edit overlay badge and direct file upload preview modal.

### Changed
- **Wrangler & Cloudflare Workers Dependencies Upgrade**:
  - Upgraded `wrangler` CLI to latest version `^4.158.0` in `backend/package.json`.
  - Upgraded `@cloudflare/workers-types` to latest version `^5.20261107.1`.
  - Documented full dependency tree and specifications across all three applications in `README.md`.
- **Strict Order Lifecycle Preservation & Cancellation Removal**:
  - Preserved strict 3-stage order lifecycle: `ORDER_PLACED -> READY_TO_PICK -> COLLECTED`.
  - Completely removed customer order cancellation buttons, cancellation modal dialogs, and backend endpoint (`POST /api/v1/orders/:id/cancel`). Historical cancelled orders remain preserved for audit integrity.
- **Mobile Experience Refinements**:
  - Customer global footer hidden on mobile viewports (`hidden md:block`).
  - Mobile bottom navigation (`MobileBottomNav.tsx`) refined to 4 primary tabs: `Home`, `Menu`, `Cart`, and `Profile` (removed redundant `Orders` tab).
  - Removed obsolete hamburger menu button from mobile landing page header.
- **Admin Staff Requests Review (`admin/src/app/staff-requests/page.tsx`)**:
  - Displays applicant's Teacher ID badge alongside email and registration date.

---

## [0.4.10] - 2026-11-06

### Added
- **Database Role Lock Removal**:
  - Migrations `backend/migrations/0008_remove_profile_role_lock.sql` and `supabase/migrations/20261028000000_remove_profile_role_lock.sql` dropping the restrictive `protect_profile_roles` trigger and replacing it with a non-blocking `updated_at` handler, enabling direct table editing and admin staff approvals.
- **Cart Item Lock & 5-Minute Reservation System**:
  - Database migrations `backend/migrations/0009_cart_item_locks.sql` and `supabase/migrations/20261106000000_cart_item_locks.sql` introducing `cart_item_locks` table, `lock_cart_item`, `release_cart_locks`, and `cleanup_expired_cart_locks` stored procedures.
  - Decrements live inventory on item cart addition with atomic 5-minute reservation timer. Restores stock immediately upon cart removal or 5-minute timeout.
  - Dedicated backend endpoints in `backend/src/routes/cart.ts` mounted at `/api/v1/cart`: `POST /lock`, `POST /unlock`, `POST /release-all`, `GET /status`.
  - Frontend `CartContext.tsx` synchronization with live countdown timer and expiration handling.
- **5 Local Preset Avatars**:
  - Created 5 local SVG avatars in `customer/public/avatars/`: `avatar-1.svg` (Student), `avatar-2.svg` (Scholar), `avatar-3.svg` (Chef), `avatar-4.svg` (Foodie), `avatar-5.svg` (Coffee Fan).

### Changed
- **Customer Profile Reconfiguration (`customer/src/app/profile/page.tsx`)**:
  - Removed file upload mechanism, camera buttons, and presigned S3/R2 endpoints in favor of instant 5-preset local avatar picker.
  - Removed "Quick Actions" block and "Account Status" card.
  - Display user role badge directly beneath customer name in top header banner; removed email and "Cafteria CEV" text from top section.
  - Added dedicated phone number field to profile information.
  - Added Google account binding option in Settings (`signInWithOAuth({ provider: 'google' })`).
  - Moved "Sign Out" button to bottom with prominent red styling.
- **Customer Menu Page Overhaul (`customer/src/app/menu/page.tsx`)**:
  - Removed search bar and horizontal category button bar.
  - Added Category Filter modal button with active category pill.
  - Converted dish presentation from grid cards to vertical single-column list system.
  - Integrated 5-minute reservation status banner and stock deduction indicators.
- **Navigation & Mobile Responsiveness**:
  - Top header navbar (`Navbar.tsx`) hidden on mobile views (`hidden md:block`).
  - Mobile bottom navigation bar (`MobileBottomNav.tsx`) restored and active across mobile views (`md:hidden`) with Home, Menu, Cart (with badge), Orders, and Profile.
  - Deleted obsolete `/categories` page and removed all links pointing to it.
- **Cart & Post-Payment Views (`customer/src/app/cart/page.tsx`, `checkout/success/page.tsx`, `orders/track/page.tsx`)**:
  - Removed stages progress bar stepper and fulfillment details cards.
  - On checkout success and order tracking, placed the scannable collection QR pass prominently at the TOP, with itemized ordered dishes directly BELOW.

---

## [0.4.9] - 2026-10-28

### Changed
- **Comprehensive Neo-Dark Theme Across All Admin Pages**:
  - Fully transformed all operational management pages to the neo-dark obsidian system inspired by reference image `media_1793180176266_8be4861f.png`:
    - `admin/src/app/orders/page.tsx`: Transformed to `#101114` canvas, `#17181f` cards with `#22242e` borders, pink active filter pills (`#f5a4c6`), `#9d8bf0` stage tags, Pay Later indicator support, and rounded drawer item checklists.
    - `admin/src/app/orders/receipt/page.tsx`: Updated outer shell to neo-dark background with pink print pill while retaining high-contrast POS thermal white card for `@media print`.
    - `admin/src/app/inventory/page.tsx`: Transformed stock management with rounded table cards, neon portion alerts (`#ea9955`), quick 86 availability toggles, and neo-dark modal drawer for stock increments.
    - `admin/src/app/scan/page.tsx`: Modernized optical QR camera viewport, token fallback container, and eligible collection card states.
    - `admin/src/app/wallets/page.tsx`: Restyled testing credit ledger, customer search pill, and credit/debit audit modal to neo-dark aesthetic.
    - `admin/src/app/menu/page.tsx`: Updated food catalog roster, category dropdowns, file upload cards, and availability badges.
    - `admin/src/app/categories/page.tsx`: Redesigned category creation panel and sort order management board.
    - `admin/src/app/staff-requests/page.tsx`: Modernized staff verification review board with status pills.
    - `admin/src/app/login/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `unauthorized/page.tsx`: Styled all authentication and RBAC barrier screens to neo-dark surface cards.
    - `admin/src/components/ApiHealthBadge.tsx`: Redesigned as clean pill badge matching header aesthetic.
- **Zero Comments Enforcement**: Verified 100% clean production source code with zero comments across all modified files.

---

## [0.4.8] - 2026-10-28

### Added
- **Faculty & Staff Pay Later Feature**:
  - Database migration `20261028000001_pay_later_feature.sql` adding `'pay_later'` to `orders.payment_method` check constraint, with `pay_later_settled_at` and `pay_later_settled_via` tracking.
  - Backend authorization in `POST /api/v1/orders` strictly restricting `pay_later` orders to verified faculty and staff (`account_type` or `approved_account_type` in `faculty`, `staff`).
  - Backend endpoints `GET /api/v1/orders/pay-later/pending` (retrieving customer's outstanding Pay Later tab) and `POST /api/v1/orders/pay-later/settle` (atomic settlement via Testing Wallet or UPI).
  - Checkout Integration (`customer/src/app/checkout/page.tsx`): Displays dedicated "Pay Later (Faculty & Staff Credit)" payment option with live outstanding dues badge and instant pickup QR generation.
  - Profile Integration (`customer/src/app/profile/page.tsx`): Dedicated "Pay Later Account" card showing outstanding dues and interactive settlement drawer supporting 1-click Testing Wallet deduction or UPI payment.

### Changed
- **Full Admin Dashboard Revamp (`admin/src/app/page.tsx`)**:
  - Complete overhaul to match modern obsidian dark dashboard aesthetic (`media_1793180176266_8be4861f.png`).
  - Left slim icon rail with pastel rose pill highlight (`#f49ebb`) for active dashboard and direct links to Orders/KDS, Inventory, QR Scanner, Menu, Wallets, and Staff Requests.
  - Operations Center featuring "My Dashboard" title, pill search input, and 3 quick-action metric cards: Kitchen Queue & KDS, Inventory Controls, and Pay Later & Wallets.
  - Interactive dual-line cubic SVG wave area chart with `Daily`, `Weekly`, `Monthly` tabs and glowing data inflection points.
  - "Live Orders & Pay Later Dues" card list with customer identities, order items, and live status pills.
  - Right panel with Counter Collection Desk scanner launcher, Live Kitchen Stream activity feed, and Campus Canteen Broadcast box with on-duty staff tags.
- Verified 100% zero comments in source code per `AGENTS.md`.

---

## [0.4.7] - 2026-10-28

### Added
- **Dynamic Category Dropdown in Hero Search**:
  - Replaced hardcoded category list in search bar with real, dynamic categories fetched directly from `/api/v1/categories`.
  - Selecting any category filters the search scope instantly.
- **Dynamic Click & Order-Driven Hot Products**:
  - Implemented dynamic hot products sorting algorithm based on live engagement: `score = clicks * 2 + purchases * 5`.
  - Clicking any item or "+ Add" tracks item interaction into `localStorage`, prioritizing trending dishes.
  - Users with active sessions contribute their order history from `/api/v1/orders/me` to personalize and reflect most-bought items.

### Changed
- **Unified Clean Desktop Navbar (`customer/src/components/Navbar.tsx`)**:
  - Consolidated `Header` and `PcNav` into a single, clean `Navbar` component.
  - Removed "Today's Menu", wallet text link, and the backend API health badge per user specification.
  - Left navigation: Brand logo (`Cafteria.cev`), `Home`, `Menu`, and `Categories` with active path indicators.
  - Right actions: Clean square wallet icon button (`h-10 w-10`), Cart button with quantity badge, and Profile button with user DP/avatar or Login button.
  - Updated `Header.tsx` to re-export `Navbar as Header` for full backward compatibility across all 18 customer routes.
- **Inline Hero Search & CTA Layout (`customer/src/app/page.tsx`)**:
  - Realigned desktop hero section to place the Search input and the primary CTA buttons ("Explore Today's Menu", "View Categories") on the exact same row (`flex flex-col lg:flex-row lg:items-center justify-between gap-4`).
- **Neutral Categories Rail with Deep-Linking**:
  - Removed pre-selected category styling on home page. All category pills render neutrally in white and animate on hover (`hover:border-orange-400 hover:bg-orange-50/50 hover:text-[#ff5e3a]`).
  - Clicking a category navigates directly to its anchor on the categories page (`/categories#${cat.id}`).
- **Renamed Kitchen Section to Menu**:
  - Renamed "Available in Kitchen" section header to "Menu", displaying all active dishes in the canteen catalog.

---

## [0.4.6] - 2026-10-28

### Changed
- **Unified PC Navigation & Component Renaming**:
  - Renamed `AmazonHeader.tsx` to `PcNav.tsx` (`export function PcNav`), removing all legacy Amazon references.
  - Updated `customer/src/app/page.tsx` on desktop PC (`hidden md:block`) to use the common, already-made `Header` navbar, establishing 100% navbar consistency across all customer pages.
  - Integrated a dedicated search pill inside the PC hero section on the home page so desktop users can seamlessly search canteen dishes.
- **Comprehensive Warm Design System Rollout Across All Customer Pages**:
  - Propagated the warm coral/orange gradient design system (`from-[#ff5e3a] via-[#ff7043] to-[#ffa040]` and `from-[#ff4b4b] to-[#ff7844]`) to all customer pages:
    - `forgot-password/page.tsx`: Updated icon containers, input focus rings, and primary action buttons to warm coral gradient; added mobile bottom nav padding (`pb-28 md:pb-12`).
    - `reset-password/page.tsx`: Updated styling from legacy amber to warm coral gradient with `pb-28 md:pb-12`.
    - `verify-email/page.tsx`: Updated verification action button and resend cooldown states to warm coral theme; added `pb-28 md:pb-12`.
    - `login/page.tsx` & `signup/page.tsx`: Realigned container cards with `pb-28 md:pb-12` and warm accents.
    - `profile/page.tsx`: Realigned profile cards and actions with `pb-28 md:pb-16`.
    - `privacy/page.tsx`, `terms/page.tsx`, & `payment-faq/page.tsx`: Replaced residual amber styling with warm coral badges and added `pb-28 md:pb-16`.
- **Categories Rail Overflow & Clipping Fix (`customer/src/app/page.tsx`)**:
  - Eliminated clipping when hovering or clicking categories by increasing scroll track padding to `py-4 px-3 -mx-3` and removing disruptive `ring-offset-2` while keeping `shadow-md shadow-orange-500/25 ring-2 ring-[#ff5e3a]` and `active:scale-95`.
- **Mobile Navigation Polish**:
  - Updated `MobileBottomNav.tsx` inactive cart badge counter to `#ff5e3a`.
  - Elevated floating bottom cart checkout bar in `menu/page.tsx` to `bottom-14` so it sits cleanly above the persistent 4-tab mobile bottom navigation without overlapping.
- **De-cluttering & Rebranding**:
  - Replaced all residual "Counter #1" and "Dispatch Station 1" text across legal, FAQ, and tracking pages with "Cafteria CEV" and "canteen collection desk".
  - Verified 100% zero comments in source code per `AGENTS.md`.

---

### Fixed
- **Real-Time Menu & Catalog Cache Busting (`backend/src/routes/menu.ts`, `backend/src/routes/categories.ts`, `customer/src/app/page.tsx`, `customer/src/app/menu/page.tsx`, `customer/src/app/checkout/page.tsx`)**:
  - Added strict `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` response headers on public `/api/v1/menu` and `/api/v1/categories` routes to prevent Cloudflare edge and browser caching of menu/category listings when modified by admin.
  - Implemented dynamic timestamp cache-busting (`?t=${Date.now()}`) and `{ cache: 'no-store' }` in customer catalog requests across home (`/`), menu (`/menu`), and checkout cart validation (`/checkout`).
- **Payment Verification Resilience & Order Lookup Fallback (`backend/src/routes/orders.ts`, `customer/src/app/checkout/page.tsx`, `customer/src/app/checkout/success/page.tsx`, `backend/tests/phase4.test.ts`)**:
  - Fixed 400 Bad Request verification failure by making `order_id` optional in `VerifyPaymentSchema` and adding fallback lookup by `razorpay_order_id` in `POST /api/v1/orders/verify-payment`.
  - Added explicit `order_id` alongside `id` in `POST /api/v1/orders` responses for both new orders and idempotent replays.
  - Resolved `order_id` undefined issue in `customer/src/app/checkout/page.tsx` by resolving `const orderId = data.data.id || data.data.order_id` and passing it to the server verification payload and success redirect.
  - Updated `customer/src/app/checkout/success/page.tsx` to read both `order_id` and `id` search parameters (`searchParams.get('order_id') || searchParams.get('id')`).
  - Added comprehensive unit tests in `backend/tests/phase4.test.ts` covering both standard order ID verification and Razorpay order ID fallback verification.
- **Checkout "Failed to Fetch" & Trailing Slash Resolution (`customer/src/app/checkout/page.tsx`, `customer/.env.local`, `backend/src/middleware/cors.ts`, `backend/src/routes/orders.ts`)**:
  - Fixed "Failed to fetch" browser error on order checkout by moving `idempotency_key` into the JSON payload body and removing the custom `'Idempotency-Key'` HTTP header, preventing CORS preflight request failures.
  - Added `'Idempotency-Key'` and `'idempotency-key'` to `Access-Control-Allow-Headers` in `backend/src/middleware/cors.ts` and enabled dynamic localhost/127.0.0.1 CORS origin allowance for development.
  - Sanitized `API_BASE_URL` across all frontend pages (`checkout`, `cart`, `menu`, `orders`, `profile`, `page.tsx`, etc.) with `.replace(/\/+$/, '')` and removed trailing slash from `customer/.env.local` to prevent malformed double-slash endpoints (`//api/v1/orders`).
- **Staff Requests Fallback & Supabase Email Sync (`admin/src/app/staff-requests/page.tsx`, `backend/migrations/0009_add_profile_email.sql`)**:
  - Resolved `column profiles.email does not exist` PostgreSQL error by adding a resilient direct Supabase fallback in `admin/src/app/staff-requests/page.tsx` for both loading requests and processing approvals/rejections, ensuring the board operates seamlessly even if remote API calls encounter schema mismatches.
  - Added migration `0009_add_profile_email.sql` to add `email text` to `public.profiles`, backfill from `auth.users`, and keep it updated via `handle_new_user()`.
- **Comprehensive Dark Mode Glassmorphism Audit (`customer/`)**:
  - Eliminated all lingering white elements across all customer pages (`page.tsx`, `menu/page.tsx`, `cart/page.tsx`, `orders/page.tsx`, `orders/track/page.tsx`, `orders/receipt/page.tsx`, `profile/page.tsx`, `settings/page.tsx`, `login/page.tsx`, `signup/page.tsx`, `checkout/success/page.tsx`).
  - Implemented high-contrast dark glassmorphism surfaces (`bg-[#161822]/90 backdrop-blur-md border border-white/10`) inspired by food delivery applications (Zomato/Swiggy/Zepto).
  - Ensured `useTheme()` client context is safely accessed with resilient fallback for static export generation.
- **Profile Position/Role Locking Trigger Removal**:
  - Removed restrictive `protect_profile_roles()` trigger on `public.profiles` (`trg_protect_profile_roles`), which blocked direct database edits in Supabase Table Editor / SQL Editor and prevented admin approval of student-to-staff/faculty conversion.
  - Added additive migration `0008_remove_profile_role_lock.sql` (`supabase/migrations/20261028000000_remove_profile_role_lock.sql`) dropping `trg_protect_profile_roles` and replacing it with lightweight `handle_profile_updated_at` trigger.
  - Updated `supabase/complete_setup.sql` to remove the locking trigger.
  - Unlocked direct editing of `account_type`, `approved_account_type`, `requested_account_type`, `staff_approval_status`, and `app_role`.

---

## [0.4.5] - 2026-10-28

### Added
- **Categories Section UX & Dynamic Filtering (`customer/src/app/page.tsx`)**:
  - Fixed category button clipping and overflow on hover/active states by adding dedicated vertical padding (`py-3 px-2 -mx-2`) to the horizontal scroll track and replacing layout-disruptive `scale-105` with clean `ring-2 ring-[#ff5e3a] ring-offset-2`.
  - Implemented distinct `Grid` category icon for "All" so custom categories no longer duplicate the cutlery icon.
  - Enhanced dynamic icon heuristics with `Flame` fallback for test/special items and rich food icons for all categories.
  - Clicking any category now immediately displays dishes filtered by that category right beneath the rail with empty state support.

### Changed
- **Next.js 16.4 Upgrade Across Frontends (`customer/` & `admin/`)**:
  - Upgraded Next.js from `14.2.35` to `16.4.3` (Turbopack) in both `customer` and `admin`.
  - Upgraded React and React-DOM to `19.3.1` and `@types/react` / `@types/react-dom` to `19.3.0`.
  - Updated all ecosystem dependencies (`@supabase/supabase-js`, `lucide-react`, `tailwind-merge`, `clsx`) to latest.
  - Refactored component imports across `customer` and `admin` to remove unused `React` default imports per React 19 automatic JSX transform.
  - Removed desktop hamburger button from `AmazonHeader.tsx` as requested, keeping zero comments and zero unused variables.
- **Backend Dependency Updates (`backend/`)**:
  - Updated dependencies across AWS SDK, Cloudflare Workers, Hono, and tooling.

---

## [0.4.4] - 2026-10-28

### Added
- **Dedicated Campus Policy & FAQ Pages**:
  - `customer/src/app/privacy/page.tsx`: Full Privacy Policy covering student data protection, non-monetary testing wallet policy, and PostgreSQL RLS security.
  - `customer/src/app/terms/page.tsx`: Terms & Conditions defining college canteen ordering, Counter #1 collection workflow, and cancellation rules.
  - `customer/src/app/payment-faq/page.tsx`: Interactive FAQ accordion answering queries on Testing Wallet demo credits, Counter #1 pickups, cancellations, and QR pass security.
- **Upgraded 5-Column Campus Canteen Footer (`customer/src/components/Footer.tsx`)**:
  - Replaced minimal placeholder footer with modern 5-column layout displaying CEV Canteen branding, shop hours (8:00 AM – 7:00 PM), Counter #1 pickup details, and direct links to Privacy Policy, Terms, and Payment FAQs.
- **Hot Products & Bestsellers Section (`customer/src/app/page.tsx`)**:
  - Replaced location-based "Top rated near you" with "Hot Products (Most Ordered & Clicked)", showcasing top campus favorites with order volumes (`15K+ orders`), star ratings, prep times, and "+ Add" buttons.
  - Updated exclusive deals to campus combo offers (Flat 50% on Combos, 60% on Special Thali, 30% on Snack Packs).

### Changed
- **Unified Warm Theme for PC & Mobile (`customer/src/components/AmazonHeader.tsx` & `customer/src/app/page.tsx`)**:
  - Completely aligned the desktop PC layout with the vibrant coral/orange mobile aesthetic (`from-[#ff5e3a] via-[#ff7043] to-[#ffa040]`).
  - Removed all delivery and location selectors ("Sayalkudi" / "Deliver to...") to reflect a dedicated on-campus canteen shop with Counter #1 pickup.
  - Updated `SidebarDrawer.tsx` to include direct links to `/payment-faq`, `/terms`, and `/privacy`.
  - Configured `Footer.tsx` with `hidden md:block` to hide the footer completely on mobile screens while preserving it on desktop.

---

## [0.4.3] - 2026-10-28

### Added
- **Mobile-First App Shell & Home UI Revamp (`customer/src/app/page.tsx`)**:
  - Implemented top gradient header (`from-[#ff5e3a] via-[#ff7043] to-[#ffa040]`) with `rounded-b-[2.5rem]`, personalized greeting ("Hi Kaliraj" / dynamic profile name), and location indicator ("Sayalkudi").
  - Top-right 3-line hamburger menu button opening an accessible slide-over navigation drawer.
  - Integrated floating search bar with search and filter controls.
  - Circular category horizontal carousel (Hotels/Meals, Coffee, Gifts, Juice, Cake, Pizza, Fruits) with interactive category filtering.
  - "Top rated near you" horizontal card carousel featuring ratings (`★ 4.4`), cuisine tags, prep times (`⏱ 12 Min`), pricing, and one-tap "+ Add" / quantity steppers.
  - "Exclusive Deals" section featuring 3 circular gradient offer badges (Flat 50% OFF, Flat 60% OFF, Flat 30% OFF).
  - "Available & Hot in Kitchen Now" live product catalog connected to backend menu feed.
- **Mobile Bottom Navigation Bar (`customer/src/components/MobileBottomNav.tsx`)**:
  - Persistent bottom dock on mobile screens (`md:hidden`) featuring the 4 requested destinations: `Home`, `Menu`, `Cart`, and `Profile`.
  - Active route highlighting using red/coral rounded pill container matching reference mobile design.
  - Real-time cart item count badge on Cart tab.
  - Mounted globally in `customer/src/app/layout.tsx`.
- **Slide-Over Navigation Sidebar Drawer (`customer/src/components/SidebarDrawer.tsx`)**:
  - Slide-in navigation drawer with backdrop blur, user profile card, campus location, quick links, operating hours, and auth actions.
- **Desktop PC Experience — Amazon.in Reference (`customer/src/components/AmazonHeader.tsx` & `customer/src/app/page.tsx`)**:
  - Amazon.in style primary top navigation (`#131921`) with campus delivery selector, broad search input with category dropdown, accounts & lists menu, past orders link, and shopping cart counter.
  - Secondary sub-navigation bar (`#232f3e`) with `☰ All` department drawer trigger, rush hour schedule, and meal category shortcuts.
  - Campus promotional hero banner and responsive multi-column catalog grid.
  - Amazon-style multi-column desktop footer with "Back to top" action.

### Fixed
- **Real-Time Menu & Catalog Cache Busting (`backend/src/routes/menu.ts`, `backend/src/routes/categories.ts`, `customer/src/app/page.tsx`, `customer/src/app/menu/page.tsx`, `customer/src/app/checkout/page.tsx`)**:
  - Added strict `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` response headers on public `/api/v1/menu` and `/api/v1/categories` routes to prevent Cloudflare edge and browser caching of menu/category listings when modified by admin.
  - Implemented dynamic timestamp cache-busting (`?t=${Date.now()}`) and `{ cache: 'no-store' }` in customer catalog requests across home (`/`), menu (`/menu`), and checkout cart validation (`/checkout`).
- **Payment Verification Resilience & Order Lookup Fallback (`backend/src/routes/orders.ts`, `customer/src/app/checkout/page.tsx`, `customer/src/app/checkout/success/page.tsx`, `backend/tests/phase4.test.ts`)**:
  - Fixed 400 Bad Request verification failure by making `order_id` optional in `VerifyPaymentSchema` and adding fallback lookup by `razorpay_order_id` in `POST /api/v1/orders/verify-payment`.
  - Added explicit `order_id` alongside `id` in `POST /api/v1/orders` responses for both new orders and idempotent replays.
  - Resolved `order_id` undefined issue in `customer/src/app/checkout/page.tsx` by resolving `const orderId = data.data.id || data.data.order_id` and passing it to the server verification payload and success redirect.
  - Updated `customer/src/app/checkout/success/page.tsx` to read both `order_id` and `id` search parameters (`searchParams.get('order_id') || searchParams.get('id')`).
  - Added comprehensive unit tests in `backend/tests/phase4.test.ts` covering both standard order ID verification and Razorpay order ID fallback verification.
- **Checkout "Failed to Fetch" & Trailing Slash Resolution (`customer/src/app/checkout/page.tsx`, `customer/.env.local`, `backend/src/middleware/cors.ts`, `backend/src/routes/orders.ts`)**:
  - Fixed "Failed to fetch" browser error on order checkout by moving `idempotency_key` into the JSON payload body and removing the custom `'Idempotency-Key'` HTTP header, preventing CORS preflight request failures.
  - Added `'Idempotency-Key'` and `'idempotency-key'` to `Access-Control-Allow-Headers` in `backend/src/middleware/cors.ts` and enabled dynamic localhost/127.0.0.1 CORS origin allowance for development.
  - Sanitized `API_BASE_URL` across all frontend pages (`checkout`, `cart`, `menu`, `orders`, `profile`, `page.tsx`, etc.) with `.replace(/\/+$/, '')` and removed trailing slash from `customer/.env.local` to prevent malformed double-slash endpoints (`//api/v1/orders`).
- **Staff Requests Fallback & Supabase Email Sync (`admin/src/app/staff-requests/page.tsx`, `backend/migrations/0009_add_profile_email.sql`)**:
  - Resolved `column profiles.email does not exist` PostgreSQL error by adding a resilient direct Supabase fallback in `admin/src/app/staff-requests/page.tsx` for both loading requests and processing approvals/rejections, ensuring the board operates seamlessly even if remote API calls encounter schema mismatches.
  - Added migration `0009_add_profile_email.sql` to add `email text` to `public.profiles`, backfill from `auth.users`, and keep it updated via `handle_new_user()`.
- **Comprehensive Dark Mode Glassmorphism Audit (`customer/`)**:
  - Eliminated all lingering white elements across all customer pages (`page.tsx`, `menu/page.tsx`, `cart/page.tsx`, `orders/page.tsx`, `orders/track/page.tsx`, `orders/receipt/page.tsx`, `profile/page.tsx`, `settings/page.tsx`, `login/page.tsx`, `signup/page.tsx`, `checkout/success/page.tsx`).
  - Implemented high-contrast dark glassmorphism surfaces (`bg-[#161822]/90 backdrop-blur-md border border-white/10`) inspired by food delivery applications (Zomato/Swiggy/Zepto).
  - Ensured `useTheme()` client context is safely accessed with resilient fallback for static export generation.
- **PostgREST Schema Cache & Profile Relational Queries**:
  - Resolved `Could not find a relationship between 'orders' and 'customer_id' in the schema cache` error in `backend/src/routes/adminOrders.ts` and `backend/src/routes/adminWallet.ts`.
  - Migrated embedded relation syntax (`profiles:customer_id(...)`) to resilient, decoupled batch profile lookups (`in('id', customerIds)` against `public.profiles`).
  - Added additive migration `0006_foreign_keys_profiles.sql` (`supabase/migrations/20261022000000_foreign_keys_profiles.sql`) establishing explicit foreign key constraints (`fk_orders_customer_profile`, `fk_wallets_customer_profile`, `fk_wallet_tx_customer_profile`) from `public.orders`, `public.wallets`, and `public.wallet_transactions` to `public.profiles(id)` with PostgREST schema cache reload signal (`NOTIFY pgrst, 'reload schema'`).
  - Appended migration to `supabase/complete_setup.sql`.

---

## [0.4.2] - 2026-10-22

### Added
- **Phase 4.2: Strict Order Stages, QR Lifecycle & Collection Flow**:
  - **Database Migrations (`backend/migrations/0007_phase4_2_order_stages_and_qr_lifecycle.sql` & `supabase/migrations/20261022000001_phase4_2_order_stages_and_qr_lifecycle.sql`):**
    - Added `order_stage text NOT NULL DEFAULT 'ORDER_PLACED' CHECK (order_stage IN ('ORDER_PLACED', 'READY_TO_PICK', 'COLLECTED'))` to `public.orders`.
    - Added `qr_consumed_at timestamptz` to `public.orders` to permanently expire QR verification tokens upon collection.
    - Added stored procedure `mark_order_ready(p_order_id UUID)` to atomically transition paid orders from `ORDER_PLACED` to `READY_TO_PICK`.
    - Updated stored procedure `verify_qr_token(p_qr_token TEXT)` with stage-aware evaluation returning `is_eligible_for_collection` (true only if `READY_TO_PICK`) and distinct `ineligibility_reason` messages (`"Order is not ready for pickup yet"` or `"Order already collected"`).
    - Updated stored procedure `collect_order(p_order_id UUID, p_operator_id UUID)` to enforce `order_stage = 'READY_TO_PICK'`, transition to `COLLECTED`, set `qr_consumed_at = now()`, and prevent duplicate collections.
    - Updated `pay_order_with_wallet` to initialize orders with `order_stage = 'ORDER_PLACED'`.
    - Appended migrations and procedures to `supabase/complete_setup.sql`.
  - **Backend REST API Endpoints (`backend/src/routes/`):**
    - `POST /api/v1/admin/orders/:id/ready`: Transitions order from `ORDER_PLACED` to `READY_TO_PICK` with payment checks.
    - `POST /api/v1/admin/orders/verify-qr`: Non-mutating QR pre-flight verification endpoint returning stage eligibility and ineligibility reasons without auto-collecting.
    - `POST /api/v1/admin/orders/:id/collect`: Atomic collection endpoint enforcing `READY_TO_PICK`, recording operator ID, and expiring QR token.
    - `GET /api/v1/admin/orders?stage={all|ORDER_PLACED|READY_TO_PICK|COLLECTED}`: Filter admin queue by the 3 strict stages.
    - `GET /api/v1/orders/me` & `GET /api/v1/orders/:id`: Return authoritative `order_stage`.
    - Added 13 automated Vitest tests (`backend/tests/phase4_2.test.ts`), bringing total passing test suite to 76/76 tests.
  - **Customer Web Application (`customer/`):**
    - `/orders`: Updated order status badges to show strict 3 stages (`ORDER_PLACED`, `READY_TO_PICK`, `COLLECTED`).
    - `/orders/track`: Simplified timeline to the 3 canonical stages, added prominent "Ready to Pick Up!" alert banner, and conditionally disabled QR SVG with an "Order Already Collected" card when collected.
    - `/checkout/success`: Updated confirmation view to indicate `ORDER_PLACED` stage.
    - `/orders/receipt`: Added `order_stage` to bill metadata and rendered "Order Collected" stamp when fulfilled.
  - **Admin Web Application (`admin/`):**
    - `/orders`: Restructured queue into strict 3 tabs (`Order Placed`, `Ready to Pick`, `Collected`), added `Mark Ready to Pick` button for stage 1, and `Scan QR / Collect Order` quick link for stage 2.
    - `/scan`: Integrated stage pre-flight evaluation; shows `"Order is not ready for pickup yet"` warning with 1-click `"Mark Ready to Pick"` action; shows `"Order already collected"` banner with disabled actions; enables `"Confirm Order Collection"` only when `READY_TO_PICK`.
    - Operations Command Center (`admin/src/app/page.tsx`): Updated active order count to check strict order stage.
  - **Documentation:**
    - `docs/order-lifecycle.md`: Comprehensive lifecycle state diagram, API reference, stored procedures, error table, and 5-step curl verification walkthrough.

---

## [0.4.1] - 2026-10-22

### Added
- **Phase 4.1: Testing Wallet, QR Order Verification and Bill Printing**:
  - **Database Migrations (`backend/migrations/0005_wallet_and_qr_verification.sql` & `supabase/migrations/20261021000001_wallet_and_qr_verification.sql`):**
    - Created `public.wallets` with integer `balance >= 0` in paise and customer foreign key.
    - Created `public.wallet_transactions` storing immutable ledger audit history (`credit`, `debit`, balance after, reason, order reference, actor ID).
    - Altered `public.orders` to include `payment_method` (`testing_wallet`, `counter_cash`, `razorpay`), `paid_at`, `qr_verification_token` (unique), `collected_at`, and `collected_by`.
    - Added RLS policies isolating customer wallet records and restricting modifications to verified administrators.
    - Implemented atomic PL/pgSQL stored procedures:
      - `adjust_wallet_balance`: Prevents negative balances, locks wallet row with `FOR UPDATE`, and records auditable ledger transaction.
      - `pay_order_with_wallet`: Atomically validates stock, decrements inventory, checks wallet balance, debits wallet, creates paid order, and generates secure opaque QR verification token.
      - `verify_qr_token`: Admin verification procedure checking QR token validity and collection eligibility.
      - `collect_order`: Prevents duplicate collection, validates paid status, and records operator ID and timestamp.
    - Updated `supabase/complete_setup.sql` with Phase 4.1 tables, columns, indexes, and stored procedures.
  - **Backend REST API Endpoints (`backend/src/routes/`):**
    - `GET /api/v1/wallet/me`: Returns customer testing wallet balance in paise and formatted string.
    - `GET /api/v1/wallet/transactions`: Returns customer transaction ledger history.
    - `GET /api/v1/admin/wallets`: Admin customer wallet search and balance overview.
    - `GET /api/v1/admin/wallets/:customerId`: Admin customer detail with recent transactions.
    - `POST /api/v1/admin/wallets/:customerId/adjust`: Admin demo credit adjustment with mandatory audit reason.
    - Extended `POST /api/v1/orders`: Supports `payment_method: 'testing_wallet'` with atomic wallet deduction and fallback logic.
    - `POST /api/v1/admin/orders/verify-qr`: Admin QR pass verification endpoint returning item checklist and collection eligibility.
    - `POST /api/v1/admin/orders/:id/collect`: Admin order collection endpoint updating terminal `completed` state.
    - `GET /api/v1/orders/:id/receipt`: Customer receipt snapshot retrieval endpoint.
    - `GET /api/v1/admin/orders/:id/receipt`: Cashier register receipt retrieval endpoint.
    - Added 13 automated Vitest tests (`backend/tests/phase4_1.test.ts`), bringing total passing test suite to 63/63 tests.
  - **Customer Web Application (`customer/`):**
    - `QRCodeSvg.tsx`: Zero-dependency SVG vector QR code rendering component.
    - `Header.tsx`: Added Testing Wallet balance indicator chip linking directly to `/wallet`.
    - `/wallet`: Customer Testing Wallet page displaying current demo balance, non-monetary disclaimer ("Testing Wallet — Demo Credits Only. No Real Money"), and transaction history ledger.
    - `/checkout`: Added payment method selector ("Testing Wallet — Demo Credits" vs "Pay at Counter"), real-time balance validation, and direct wallet checkout.
    - `/checkout/success`: Order confirmation page featuring pickup token, SVG QR pass for counter verification, and receipt printing action.
    - `/orders/track`: Updated with live pickup QR pass on paid orders and receipt navigation.
    - `/orders/receipt`: Print-friendly (`@media print`) receipt layout with Cafteria branding, itemized charges, and verification QR code.
  - **Admin Web Application (`admin/`):**
    - `QRCodeSvg.tsx`: Zero-dependency SVG QR code rendering component.
    - `Header.tsx`: Added "Wallets" and "QR Scanner" navigation links.
    - `/wallets`: Customer wallet management panel with search, balance adjustment modal (credit/debit with mandatory reason), and customer ledger audit dialog.
    - `/scan`: Counter QR scanner with camera view, manual token fallback, order verification display, and 1-click "Confirm Order Collection" action.
    - `/orders`: Updated queue with payment method badges, collected status timestamps, and receipt buttons.
    - `/orders/receipt`: Printable cashier register bill layout (`@media print`).
    - Operations Command Center (`admin/src/app/page.tsx`): Added "QR Scanner & Collection" and "Testing Wallets" subsystem action cards.
  - **Documentation:**
    - `docs/testing-wallet.md`: Testing wallet architecture, security boundaries, non-negative balance prevention, and API contracts.
    - `docs/qr-verification.md`: Cryptographic QR order verification, collection eligibility state machine, and print stylesheets.

---

## [0.4.0] - 2026-10-21

### Added
- **Phase 4: Cart, Order Management & Inventory Control**:
  - **Database Migrations (`backend/migrations/0004_orders_and_inventory.sql` & `supabase/migrations/20261021000000_orders_and_inventory.sql`):**
    - Extended `public.menu_items` with `track_inventory` (boolean), `stock_quantity` (integer >= 0), and `low_stock_threshold` (integer >= 0).
    - Created `public.orders` with human-readable order number, customer foreign key, order status (`pending`, `confirmed`, `preparing`, `ready_for_pickup`, `completed`, `cancelled`), payment status (`unpaid`, `pending`, `paid`, `failed`, `refunded`), integer subtotal/total in paise, idempotency key constraint, and fulfillment timestamps.
    - Created `public.order_items` storing item name snapshot, unit price snapshot in paise, quantity, and line total in paise.
    - Created `public.inventory_logs` recording movement quantity deltas, reason codes (`order_placed`, `order_cancelled`, `manual_adjustment`, `restock`), order reference, and acting user ID.
    - Implemented PostgreSQL Row Level Security (RLS) policies isolating customer order visibility and granting management permissions exclusively to verified admins.
    - Implemented stored procedures `place_order` (with `FOR UPDATE` row locks, atomic stock deduction, idempotency verification, and total calculation) and `cancel_order` (with terminal status protection, atomic stock restoration, and audit logging).
  - **Backend REST API Endpoints (`backend/src/routes/`):**
    - `POST /api/v1/orders`: Server-authoritative order placement with Zod validation, token verification, and idempotency protection.
    - `GET /api/v1/orders/me`: Customer order history listing.
    - `GET /api/v1/orders/:id`: Customer single order details with ownership enforcement.
    - `POST /api/v1/orders/:id/cancel`: Customer cancellation endpoint validating permitted states and restoring inventory.
    - `GET /api/v1/admin/orders`: Operations order listing with status filtering (`pending`, `confirmed`, etc.), order number search, and pagination.
    - `PATCH /api/v1/admin/orders/:id/status`: Admin status transition endpoint enforcing the lifecycle state machine and updating audit timestamps.
    - `GET /api/v1/admin/inventory`: Inventory catalog with `low_stock_only` filtering.
    - `PATCH /api/v1/admin/inventory/:menuItemId`: Stock adjustment, threshold setting, inventory tracking toggle, and 86 availability toggle.
    - Added 12 new automated Vitest tests (`backend/tests/phase4.test.ts`), bringing total passing tests to 50/50.
  - **Customer Web Application (`customer/`):**
    - `CartContext.tsx`: Client-side persistent cart in `localStorage` (`cafteria_customer_cart`) with item add, quantity stepper, clear, and totals computation.
    - `/cart`: Full shopping cart page with line item breakdown, price formatting in ₹, and clear cart option.
    - `/checkout`: Order review page with live server availability validation, idempotency key generation, and unpaid development flow notice.
    - `/orders`: Customer order record board displaying status badges, creation timestamps, and links to live trackers.
    - `/orders/track`: Dedicated live order tracking page with visual fulfillment steps (`pending` -> `confirmed` -> `preparing` -> `ready_for_pickup` -> `completed`), order items breakdown, and self-cancellation button.
    - Floating bottom cart bar on `/menu` with active dish counter and total amount in ₹.
  - **Admin Web Application (`admin/`):**
    - `/orders`: Operational kitchen dispatch queue with status tab filters, order number search, expandable item checklists, and transition controls.
    - `/inventory`: Pantry inventory table with low-stock warnings, stock adjustment modal, and 1-click 86 availability toggles.
    - Operations Command Center (`admin/src/app/page.tsx`): Updated live metric counters for active kitchen orders and inventory alerts.
  - **Documentation:**
    - `docs/orders.md`: Detailed order lifecycle, state machine, idempotency key strategy, and payment boundary handoff.
    - `docs/inventory.md`: Inventory tracking model, concurrency locking (`FOR UPDATE`), depletion and restoration rules, and movement audit schema.
    - `docs/cart-and-checkout.md`: Client-side cart persistence, server validation boundary, and Phase 5 payment handoff.

### Added
- **Admin Operations Command Center Enhancement (`admin/src/app/page.tsx` & `admin/src/components/Header.tsx`):**
  - Upgraded unauthenticated landing experience to present a full dark-theme Cafteria Operations command center with prominent "Sign In to Operations" CTA, subsystem previews (Menu, Categories, Staff Approvals, KDS, Inventory, Audits), and customer app crossover link.
  - Implemented live operational metrics for authenticated administrators fetching real-time dish count, in-stock count, active category count, and pending staff requests queue from `/api/v1/admin/*` edge endpoints.
  - Added quick-access command cards with dynamic badge counters and roadmap indicators for upcoming modules.
  - Added inline 403 unauthorized handler allowing instant account switching without infinite spinner locks.
  - Added unauthenticated "Sign In" button in `Header.tsx` to streamline administrator access from any page.
  - Verified static HTML export compatibility (`11/11` static pages generated) and zero comments compliance.

---

## [0.3.0] - 2026-10-20

### Added
- **Phase 3: Menu Management, Email Verification, Staff Approval & Temporary Supabase Storage**:
  - **Storage Provider Architecture (`backend/src/lib/storage/`):**
    - Introduced provider-independent storage interface (`IStorageProvider`).
    - Implemented `SupabaseStorageProvider` as active temporary provider (`STORAGE_PROVIDER=supabase`).
    - Preserved `R2StorageProvider` for future Cloudflare R2 activation (`STORAGE_PROVIDER=r2`).
    - Support for two storage buckets: `food-images` (public read, admin-only upload) and `profile-images` (private by default, short-lived signed URLs).
    - Added database migrations `backend/migrations/0003_storage_buckets.sql` and `supabase/migrations/20261020000002_storage_buckets.sql` configuring buckets and Storage RLS policies.
    - Added endpoints: `POST /api/v1/uploads/presign`, `POST /api/v1/uploads/verify`, `GET /api/v1/uploads/avatar`.
    - Added comprehensive Vitest test suite (`backend/tests/storage.test.ts`) covering 14 test cases.
  - **Menu & Category Management (`backend/src/routes/`):**
    - Created `public.categories` and `public.menu_items` tables with integer paise pricing (`backend/migrations/0002_staff_approvals_and_menu.sql`).
    - Public endpoints: `GET /api/v1/categories`, `GET /api/v1/menu`.
    - Admin endpoints: `GET`, `POST`, `PATCH` for categories; `GET`, `POST`, `PATCH`, `DELETE` for menu items.
    - Vitest automated tests covering menu creation, price validation, category ordering, and item archiving.
  - **Staff Approval Security Workflow:**
    - Explicit separation of `requested_account_type`, `approved_account_type`, and `staff_approval_status`.
    - Safe default trigger `handle_new_user()` setting `approved_account_type = 'student'` and `pending` for staff requests.
    - Security Definer function `review_staff_request()` callable only by verified administrators.
    - Administrative endpoints `GET /api/v1/admin/staff-requests`, `POST /:id/approve`, `POST /:id/reject`.
  - **Customer Web Application (`customer/`):**
    - Overhauled customer landing page (`/`) with live Phase 3 status, prominent "Browse Today's Menu" and "Create Campus Account" CTA buttons, live menu feed highlight card, and canteen service operating windows.
    - Optimized `ApiHealthBadge` to be fully responsive on mobile smartphones without text wrapping.
    - Registration flow with confirm password, terms acceptance, and redirect to OTP verification.
    - `/verify-email`: 6-digit OTP verification page with resend cooldown timer using `supabase.auth.verifyOtp`.
    - `/forgot-password` and `/reset-password` recovery pages.
    - `/menu`: Public canteen catalog browsing with search, category filtering, and ₹ price formatting.
    - `/profile`: Added email verification status badge, staff review badge, and profile picture upload/display.
  - **Admin Web Application (`admin/`):**
    - `/staff-requests`: Operational review board for pending staff account approvals.
    - `/categories`: Category creation and active toggle controls.
    - `/menu`: Menu management with 86 availability toggles, soft archiving, and food image upload via presigned URLs.
    - `/forgot-password` and `/reset-password` administrator recovery pages.
    - Updated navigation header and dashboard links.
  - **Documentation:**
    - `docs/storage.md`: Complete storage provider specification, bucket configuration, Storage RLS policies, and R2 migration steps.
    - `docs/staff-approval.md`: Zero-trust staff approval workflow specification.
    - `docs/menu-management.md`: Menu and catalog architecture specification.

---

## [0.2.0] - 2026-10-20

### Added
- **Phase 2: Authentication, Authorization & Database Security**:
  - **Database Migrations (`backend/migrations/0001_create_profiles.sql` & `supabase/migrations/`):**
    - `public.profiles` table linked to `auth.users` with cascading deletion.
    - Check constraints for `account_type` (`student`, `staff`) and `app_role` (`customer`, `admin`).
    - `handle_new_user()` trigger on `auth.users` enforcing safe customer default role.
    - `protect_profile_roles()` trigger preventing unauthorized updates to `app_role` or `account_type`.
    - Row Level Security (RLS) policies for user self-view, self-update, and administrator read/write access.
    - `is_admin()` security definer function avoiding recursive RLS.
  - **Backend API (`backend/`):**
    - `@supabase/supabase-js` integration for server-side token verification and profile retrieval.
    - Reusable `requireAuth` middleware validating Bearer access tokens.
    - Reusable `requireAdmin` middleware enforcing administrator role.
    - `GET /api/v1/auth/me` returning authenticated user profile.
    - `GET /api/v1/admin/me` returning verified administrator identity (returns 403 for customers).
    - Vitest automated test suite (`backend/tests/auth.test.ts`) covering 12 test cases.
  - **Customer Web Application (`customer/`):**
    - `@supabase/supabase-js` browser client singleton.
    - `AuthProvider` and `useAuth` hook managing Supabase Auth sessions.
    - `/signup`: User registration with display name, email, password, and student/staff selector.
    - `/login`: User sign-in with validation and redirect protection.
    - `/profile`: Protected user account management displaying credentials, role lock indicator, and logout.
    - Updated `Header` with dynamic user profile link and sign in / sign up actions.
  - **Admin Operations Application (`admin/`):**
    - `@supabase/supabase-js` browser client singleton.
    - `AdminAuthProvider` and `useAdminAuth` hook verifying administrator role against backend API.
    - `/login`: Restricted administrative login with zero public registration.
    - `/unauthorized`: 403 Access Denied screen for customers attempting admin access.
    - `/`: Protected Operations Command Center displaying verified administrator identity and phase placeholders.
    - Updated `Header` with admin identity and logout action.
  - **Documentation & Environment Templates:**
    - `docs/authentication.md`: Complete security specification, RLS policies, admin provisioning guide, and migration steps.
    - Updated `customer/.env.example`, `admin/.env.example`, `backend/.dev.vars.example`.
    - Updated `docs/architecture.md`, `project_memory.md`, and root `README.md`.

---

## [0.1.0] - 2026-10-19

### Added
- **Phase 1: Project Foundation** initial scaffolding:
  - `customer/`: Independent Next.js 14 App Router application configured for Cloudflare Pages static export on Port `3000`.
  - `admin/`: Independent Next.js 14 App Router management dashboard configured for Cloudflare Pages static export on Port `3001`.
  - `backend/`: Independent Cloudflare Worker REST API using Hono on Port `8787`.
  - Configured sanitized request logging in `backend/src/middleware/logger.ts` redacting sensitive headers and tokens.
  - Configured dynamic CORS origin authorization in `backend/src/middleware/cors.ts`.
  - Configured centralized error handling in `backend/src/middleware/error.ts`.
  - Implemented `/health` and `/api/v1` base endpoints in backend.
  - Implemented live `ApiHealthBadge` components in both frontends polling `/health`.
  - Authored primary system architecture specification in `docs/architecture.md`.
