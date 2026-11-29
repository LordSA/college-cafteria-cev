<div align="center">

<img src="customer/public/banner.png" alt="Cafteria — Cafeteria CEV Banner" width="720" />

# Cafteria — College Canteen Ordering & Management Platform

[![License: Proprietary](https://img.shields.io/badge/License-Proprietary%20(All%20Rights%20Reserved)-red.svg)](LICENSE)
[![Customer App](https://img.shields.io/badge/Customer-Next.js%2016-ff5e3a.svg)](customer)
[![Admin Portal](https://img.shields.io/badge/Admin-Next.js%2016-F47721.svg)](admin)
[![Edge API](https://img.shields.io/badge/Backend-Hono%20%2B%20Cloudflare%20Workers-orange.svg)](backend)
[![Database](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ECF8E.svg)](supabase)

**Cafteria CEV** is a full-stack digital college canteen ordering, kitchen dispatch, inventory control, and thermal receipt platform built for **College of Engineering Vadakara (CEV)** under **IEDC CEV**. It eliminates counter queues for students and faculty while giving canteen staff and administrators real-time control over menus, stock, settlements, QR pickup verification, and 3-inch thermal printing.

[Technical Architecture](docs/architecture.md) · [API Reference](docs/api.md) · [Security Policy](SECURITY.md) · [Contributing](CONTRIBUTING.md)

</div>

---

## Overview

Cafteria cleanly separates client interfaces, backend edge business logic, and database security across three decoupled applications:

- **Customer Ordering Portal (`customer/`)** — Mobile-first web app with light/dark glassmorphic theming, live search & category filtering, 5-minute atomic stock-locked cart, Razorpay checkout & Faculty Pay Later credit, live order tracking, 3-inch printable receipts, and automatic Canteen Closed portal handling.
- **Operations & Kitchen Dashboard (`admin/`)** — Pure-white and warm-orange management suite supporting 5 operational roles (`developer`, `admin`, `staff`, `retail`, `printer`), tactile Open/Closed store toggle, revenue velocity charts & Razorpay settlement logs, Excel reporting, full-bleed photo inventory cards with Unlimited/Stock and Available/Sold Out sliders, GPay-style optical QR camera scanners, 3-inch (`76.2mm`) hardware thermal printer dashboard & device auto-detection settings, and developer QR expiration policy controls.
- **Cloudflare Workers Edge API (`backend/`)** — Strict Zod-validated REST API powering authentication, server-authoritative pricing, cart stock locks, Razorpay checkout & HMAC-SHA256 webhook deduplication, role-based access control, automated 12:00 AM IST category stock resets, raw socket SMTP support emails, and S3/R2/Supabase Storage presigned uploads.

---

## Key Features

### Customer Experience
- **Live Menu & Search:** Instant dish search, category filters, vegetarian/stock indicators, and `no-store` catalog revalidation.
- **5-Minute Cart Reservation Locks:** Prevents overselling high-demand items during rush hours with automatic expiration timers (`cart_item_locks`).
- **Dual Payment Channels:** Supports **Razorpay Standard Checkout** (UPI, cards, netbanking in integer INR paise) and **Faculty Pay Later** credit with flexible self-service dues settlement.
- **Unified Order ID QR Passes & Receipts:** Generates single-use QR pickup passes unified with the order identifier (`CAF-YYMMDD-XXXX`), live 2-stage progress (`ORDER_PLACED` → `COLLECTED`), dynamic QR expiration checks, and 3-inch printable receipts.
- **Store Closed Guard & Support Desk:** Automatically switches to `CanteenClosedView` with operating hours when closed, and provides a campus support ticket portal with email notifications.

### Admin, Staff & Hardware Operations
- **5-Tier Role-Based Access Control:** Scoped navigation and API authorization across `developer`, `admin`, `staff`, `retail`, and `printer` roles.
- **Dedicated Staff Home Portal (`/staff`):** Embedded camera QR scanner, live Today's Order queue, and pantry stock summary designed for counter staff.
- **GPay-Style QR Scanner (`/scan`):** Auto-starting rear camera viewfinder (`BarcodeDetector` + `jsQR`), invalid QR popups, `Order Completed` / `Expired` alerts, and interactive item packing checklists.
- **3-Inch (`76.2mm`) Printer Terminal (`/printer` & `/printer/settings`):** Hardware printer (WebUSB, Web Serial, System Print) and barcode/camera scanner auto-detection, 3-inch calibration test slip printing, and silent collection & receipt printing for both paid and unpaid faculty `pay_later` orders.
- **Smart Inventory & Midnight Category Reset:** Full-bleed image cards with modal sliders for stock tracking mode and availability, plus automated 12:00 AM IST cron & lazy catch-up resets for daily cooked categories.
- **Developer Console (`/developer`):** Live system diagnostics, SMTP test email dispatcher, user role authority controls, and configurable QR expiration policy (`daily_cutoff` IST time, `duration_hours`, or disabled).
- **Financial Ledger & Excel Export:** Streams live Razorpay transactions, bank settlements, and Faculty Pay Later logs with 1-click `.xlsx` workbook export.

---

## Tech Stack

| Layer | Technologies | Target |
|---|---|---|
| **Customer App** | Next.js 16.4.6 (App Router, Static Export), React 19, TypeScript 5.7, Tailwind CSS 3.4, Lucide React, `qrcode` | Cloudflare Pages |
| **Admin Portal** | Next.js 16.4.6 (App Router, Static Export), React 19, TypeScript 5.7, Tailwind CSS 3.4, Lucide React, `jsqr`, `qrcode` | Cloudflare Pages |
| **Backend API** | Hono 4.6, TypeScript 5.7, Zod 3.24, `@hono/zod-validator`, Vitest 2.1, `xlsx` | Cloudflare Workers |
| **Database & Auth** | Supabase PostgreSQL (RLS, Stored Procedures & Triggers), Supabase Auth (Email/OTP + Google OAuth) | Supabase |
| **Storage & Media** | Provider-agnostic presigned adapter (Active: Supabase Storage; R2-ready via `@aws-sdk/client-s3`) | Supabase Storage / R2 |
| **Payments & Mail** | Razorpay Orders & Webhooks (Web Crypto HMAC SHA-256), Raw Socket SMTP (`node:tls`, STARTTLS/TLS) | Razorpay / SMTP |

---

## Repository Structure

```text
college-canteen-cev/
├── customer/                 # Customer ordering Next.js application (static export)
├── admin/                    # Operations, kitchen, inventory, scanner & printer portal
├── backend/                  # Hono REST API, Cloudflare Workers cron & SQL migrations
├── supabase/                 # Supabase CLI migrations & consolidated schema setup
├── docs/                     # System architecture, API & subsystem specifications
├── AGENTS.md                 # Engineering rules & zero-comment source standards
├── SECURITY.md               # Security architecture & vulnerability disclosure policy
├── CONTRIBUTING.md           # Contribution workflow & proprietary license rules
├── CODE_OF_CONDUCT.md        # Community & collaborator conduct guidelines
├── LICENSE                   # Proprietary License — All Rights Reserved
├── design.md                 # Unified visual design system & theme tokens
├── project_memory.md         # File, schema & route reference registry
├── changelogs.md             # Chronological platform changelog
└── README.md                 # Project overview
```

---

## Roles & Access Matrix

| Role / Account Type | Surface | Capabilities |
|---|---|---|
| **Customer (`student` / `guest`)** | Customer App | Browse menu, lock cart items, pay via Razorpay, track orders, print receipts, raise support tickets |
| **Faculty (`staff_t`)** | Customer App | All customer capabilities plus **Faculty Pay Later** orders and flexible dues settlement |
| **Developer (`developer`)** | Admin Portal | Full platform authority, system diagnostics, SMTP mail tester, role assignment, QR expiry policy |
| **Admin (`admin`)** | Admin Portal | Open/Closed store switcher, orders, menu & categories, inventory, teacher accounts, support, financials & Excel export |
| **Staff (`staff`)** | Admin Portal | Dedicated Staff dashboard (`/staff`), QR camera verification & collection (`/scan`), pantry inventory (`/inventory`) |
| **Retail (`retail`)** | Admin Portal | Scoped pantry stock and availability management (`/inventory`) |
| **Printer (`printer`)** | Admin Portal | Scoped hardware printer terminal (`/printer`) and device detection settings (`/printer/settings`) |

---

## Documentation

| Document | Description |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Decoupled system topology and data flow |
| [docs/api.md](docs/api.md) | Complete REST API endpoint directory |
| [docs/authentication.md](docs/authentication.md) | Supabase JWT verification, RLS policies & RBAC |
| [docs/order-lifecycle.md](docs/order-lifecycle.md) | Canonical order stages, QR expiry & atomic collection |
| [docs/orders.md](docs/orders.md) | Order schema, concurrency locks & idempotency |
| [docs/qr-verification.md](docs/qr-verification.md) | Unified Order ID QR passes, scanners & 3-inch thermal printing |
| [docs/inventory.md](docs/inventory.md) | Stock tracking, 5-minute cart locks & 12:00 AM IST reset |
| [docs/menu-management.md](docs/menu-management.md) | Categories, integer paise pricing & availability toggles |
| [docs/staff-approval.md](docs/staff-approval.md) | Faculty (`staff_t`) provisioning and dues management |
| [docs/storage.md](docs/storage.md) | Presigned media adapter (Supabase Storage / Cloudflare R2) |
| [design.md](design.md) | Cross-application UI/UX standards and theme tokens |
| [SECURITY.md](SECURITY.md) | Security architecture and vulnerability reporting policy |

---

## Contributors

Thanks to the people who built and contributed to **Cafteria CEV**:

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/LordSA">
        <img src="https://github.com/LordSA.png?size=96" width="84" alt="Shibili Aman TK" /><br />
        <sub><b>Shibili Aman TK</b></sub><br />
        <sub><code>@LordSA</code> · Lead Developer</sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/hemanthctrlv">
        <img src="https://github.com/hemanthctrlv.png?size=96" width="84 " alt="hemanthctrlv" /><br />
        <sub><b>Hemanth Sudhan</b></sub><br />
        <sub><code>@hemanthctrlv</code> · UI Designer</sub>
      </a>
    </td>
  </tr>
</table>

<p align="left">
  <a href="https://github.com/LordSA/college-canteen-cev/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=LordSA/college-canteen-cev" alt="GitHub Contributors Graph" />
  </a>
</p>

---

## Author & License

* **Developer:** Shibili Aman TK ([www.shibili.xyz](https://www.shibili.xyz) · [github.com/LordSA](https://github.com/LordSA))
* **Institution:** Designed and Developed for CEV Campus under **IEDC CEV**
* **Copyright & License:** Copyright © 2026 **Shibili Aman TK** — **Proprietary License (All Rights Reserved)**. See [LICENSE](LICENSE) and [CONTRIBUTING.md](CONTRIBUTING.md). Copying, modifying, editing, reproducing, or distributing this software without prior express written permission is strictly prohibited.
