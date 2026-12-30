# Admin & KDS Design System — Cafteria

> **Audience:** Developers, Canteen Administrators, Floor Staff, Retail Stock Managers & Hardware Printer Kiosks  
> **Target Devices:** Kitchen displays, cashier/kiosk terminals (3-inch `76.2mm` thermal printers), tablets, and desktop browsers  
> **Personality:** Pure-White High-Contrast, Warm Orange Accents, Touch-First, Role-Scoped  
> **Framework:** Next.js 16.4.6 (Static Export), Tailwind CSS 3.4, Lucide React

---

## 1. Visual Identity & Color Tokens

The Admin portal shares complete visual parity with the Customer application: warm stone canvas (`#fafaf9`) with crisp white `rounded-3xl` cards, high-contrast stone typography (`#1c1917`), subtle `#e7e5e4` borders, soft peach `#fff1ea` highlights, single solid food orange `#FF5200` (`#E04800` hover) interactive controls, and self-hosted `DM Sans` / `Bricolage Grotesque` / `JetBrains Mono` fonts.

### 1.1 Light-Canvas Brand & Semantic Tokens
| Token | Hex Value | Usage |
|---|---|---|
| Primary Brand | `#FF5200` | Active navigation pills, primary CTAs, badges, scanner corners |
| Primary Hover | `#E04800` | Button press/hover states |
| Soft Peach Fill | `#fff1ea` | Active nav rail container, alert/info accents |
| Root / Card Canvas | `#fafaf9` / `#FFFFFF` | Warm stone workspace canvas and elevated cards |
| Primary / Muted Text | `#1c1917` / `#57534e` / `#78716c` | Headings, table rows, timestamps |
| Borders & Dividers | `#e7e5e4` | Clean card outlines and list separators |
| Success / Paid / Open | `#269B62` | Collected badges, Open status toggle, Paid confirmation |
| Error / Expired / Closed | `#D94A43` | Expired passes, Sold Out / Closed badges |

### 1.2 Operational State Colors (Kitchen & Collection)
- **Order Placed (`ORDER_PLACED`):** Warm amber pill (`bg-amber-50 text-amber-800 border-amber-200`).
- **Ready to Pick (`READY_TO_PICK`):** Emerald pill when staged (`bg-emerald-50 text-[#269B62]`).
- **Collected (`COLLECTED`):** Emerald fulfilled state with collection timestamp (`qr_consumed_at` set).
- **Pay Later (Unpaid Faculty Credit):** Highlighted amber/orange `PAY LATER` indicator eligible for QR collection and thermal printing.

---

## 2. Typography & Tabular Figures

Precision and speed are paramount in kitchen tickets and financial balance sheets:

| Role | Font & Styling | Purpose |
|---|---|---|
| **Token Number** | `font-mono text-2xl sm:text-3xl font-black tracking-tight` | Massive ticket identifier (`#A-104`) visible from 10ft |
| **Elapsed Timer** | `font-mono tabular-nums text-sm font-semibold` | Minutes elapsed since placement (`08:42`) |
| **Item Quantity** | `font-bold text-lg text-emerald-400` | Highlights multiplier (`3x Veg Biryani`) |
| **Price & Settlement** | `font-mono tabular-nums text-sm` | Prevents table jitter during live updates |
| **Status Badge** | `text-xs font-bold uppercase tracking-wider` | State indicators |

---

## 3. Screen Layouts & Modalities

### 3.1 Role-Scoped Navigation & Dashboards (`AdminSidebar.tsx`)
- **Admin & Developer (`/`, `/developer`):** Full dashboard with Open/Closed tactile sliding toggle, financial velocity SVG chart, Pay Later logs, Excel export, SMTP test mailer, and **QR Expiry** policy tab (`/developer`).
- **Staff (`/staff`, `/scan`, `/inventory`):** Dedicated `/staff` Home Page featuring embedded QR camera scanner, today's order list (5 rows + `View More`), inventory stock preview (4 cards + `View More`), top-bar Sign Out button, and sidebar scoped strictly to `Home`, `Scan`, and `Inventory` (no sidebar Sign Out).
- **Retail (`/inventory`):** Direct access to pantry inventory cards.
- **Printer (`/printer`, `/printer/settings`):** Scoped navigation between **Printer** (`Printer Dashboard` / `Manual Printer` Order ID input + 3-inch thermal preview) and **Printer Settings** (hardware printer/scanner auto-detection and 3-inch roll calibration).

### 3.2 Inventory Portal (`/inventory`)
- Full-bleed food photo background (`image_url`) clickable cards across responsive grids (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`) with high-contrast scrim overlay.
- Modal editor with smooth slidable pill buttons for **Stock Mode** (`Unlimited` vs `Stock`) and **Item Availability** (`Available` vs `Not Available (Sold Out)`).

### 3.3 QR Scanner (`/scan`) & 3-Inch Thermal Printing (`/printer`, `/orders/receipt`)
- **Optical Camera Viewfinder (`/scan`):** GPay-style continuous rear camera viewfinder starting automatically without Stop or Camera Switch buttons, paired with Invalid QR modal recovery and `Order Completed` / `Expired` status banners.
- **Thermal Bill Format:** Fixed **3 inches (`76.2mm`)** paper width (`@page { size: 76.2mm auto; margin: 2mm; }`).

---

## 4. Sensory & Terminal Behavior

- **Mobile Scanner (`/scan`, `/staff`):** Web Audio chime + haptic vibration (`navigator.vibrate`) upon optical QR frame detection.
- **Hardware Printer Kiosk (`/printer`):** Silent terminal mode (all audio feedback controls removed) supporting automated printing and unpaid `pay_later` faculty bills.
- **Attribution Footer (`Footer.tsx`):** Organic orange wave SVG footer displaying `Designed and Developed by IEDC CEV · CAFETERIA · College of Engineering Vadakara`.
