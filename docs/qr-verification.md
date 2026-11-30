# Cafteria QR Order Verification & Bill Printing Architecture

> **Status:** Phase 5.1 Live  
> **Scope:** Cryptographic Pickup Passes, Optical Scanner, Hardware Kiosk & Thermal Receipts.

---

## 1. Subsystem Overview

Cafteria establishes unified pickup verification and 3-inch thermal billing for canteen meal dispatch:
1. **Unified Verification Token (`order_number`)**: Upon successful payment or Faculty Pay Later checkout, `qr_verification_token` is unified directly with the order identifier (`CAF-YYMMDD-XXXX`).
2. **Customer Pass Screen**: Customer displays a high-resolution SVG QR code and alphanumeric order ID on their phone at the pickup counter (showing dynamic expiration warnings when expired).
3. **Staff Scanner & Dispatch (`admin/src/app/scan/page.tsx`, `admin/src/app/staff/page.tsx`)**: GPay-style continuous rear camera optical scanner (`BarcodeDetector` + `jsQR`, no Stop or Camera Switch buttons) with invalid QR modal popup and explicit **Order Completed** / **Expired** state cards before confirming collection.
4. **Hardware Kiosk & Auto-Printer (`admin/src/app/printer/page.tsx`, `admin/src/app/printer/settings/page.tsx`)**: Dedicated hardware thermal printing interface for the `printer` role with auto-focused Order ID input, `/printer/settings` auto-detection for USB/Serial printers and HID/USB/Camera/keyboard-wedge scanners, audio feedback removed, and support for collecting and printing unpaid `pay_later` faculty orders.
5. **Printable Bills**: Print-optimized stylesheets (`@media print`) format itemized register and counter slips cleanly onto 3-inch (`76.2mm`) POS thermal rolls (`@page { size: 76.2mm auto; margin: 2mm; }`).

---

## 2. Order Verification Lifecycle

```mermaid
stateDiagram-v2
    [*] --> ORDER_PLACED: Customer places & pays for order
    ORDER_PLACED --> READY_TO_PICK: Kitchen prepares food
    READY_TO_PICK --> COLLECTED: Staff scans QR & confirms pickup
    ORDER_PLACED --> COLLECTED: Direct hardware scan collection
    COLLECTED --> [*]: Token consumed (Permanent)
```

### Verification Eligibility Rules:
An order is eligible for collection if and only if:
- `payment_status = 'paid'` **or** `payment_method = 'pay_later'` (Faculty Pay Later).
- `order_stage != 'COLLECTED'` and `qr_consumed_at IS NULL` (duplicate collections are rejected with `ALREADY_COLLECTED`).
- Order has not expired under the developer-configured `qr_expiry_config` in `public.store_settings` (default 10:00 PM IST daily cutoff; supports `daily_cutoff`, rolling `duration_hours`, or disabled mode; expired scans are rejected with `QR_EXPIRED`).

---

## 3. REST API Interface

### Admin Endpoints
- `POST /api/v1/admin/orders/verify-qr`:
  - Body: `{ qr_token: string }`.
  - Non-mutating pre-flight inspection returning order items, customer identity, stage, and eligibility status.
- `POST /api/v1/admin/orders/collect-qr`:
  - Body: `{ qr_token: string }`.
  - Direct atomic collection by QR token code, updating `order_stage = 'COLLECTED'`, `order_status = 'COLLECTED'`, `collected_at = now()`, and `qr_consumed_at = now()`.
- `POST /api/v1/admin/orders/:id/collect`:
  - Collects order by internal UUID.
- `GET /api/v1/admin/orders/:id/receipt`:
  - Returns itemized bill data snapshot for operations register.

### Customer Endpoints
- `GET /api/v1/orders/:id/receipt`:
  - Customer bill retrieval endpoint.

---

## 4. Print Layouts & Hardware POS Integration

Both customer and admin bill views implement CSS `@media print` rules:
- Interactive headers, footers, buttons, and navigation bars are hidden (`print:hidden`, `.no-print`).
- Receipts format cleanly for 3-inch (`76.2mm`) thermal receipt printers using explicit two-dimension `@page` sizing (`@page { size: 76.2mm <computed-height>mm; margin: 2mm; }`), with configurable copies, margins, auto-print, and hardware auto-detection persisted in `printerSettings.ts` via `/printer/settings`.
- Unpaid `pay_later` faculty receipts print clearly on `/printer` and `/orders/receipt` with explicit `PAY LATER (STAFF)` / `UNPAID` status indicators.
