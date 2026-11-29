# Security Policy — Cafteria Platform

## Author & Maintainer

* **Developer:** Shibili Aman TK
* **Website:** [www.shibili.xyz](https://www.shibili.xyz)
* **GitHub:** [github.com/LordSA](https://github.com/LordSA)
* **Repository:** [github.com/LordSA/college-canteen-cev](https://github.com/LordSA/college-canteen-cev)

---

## Security Architecture Overview

Cafteria enforces a zero-trust, defense-in-depth architecture across all applications (`customer/`, `admin/`, `backend/`, and `supabase/`):

1. **Zero Client-Side Authority:**
   - Neither Next.js static export executes privileged database mutations or price calculations.
   - All product pricing (`menu_items.price` in integer paise), stock checks, and order totals are computed server-side inside the Hono API (`backend/`).
2. **Cryptographic Authentication & RBAC:**
   - All protected API routes verify Supabase Auth JWT Bearer tokens (`requireAuth`) and resolve permissions directly from `public.profiles.app_role` (`developer`, `admin`, `staff`, `retail`, `printer`, `customer`).
   - Database tables enforce PostgreSQL **Row Level Security (RLS)** and `SECURITY DEFINER` stored procedures with hardened `SET search_path = public`.
   - Public registration cannot self-assign administrative roles or `staff_t` faculty privileges.
3. **Payment Integrity:**
   - Razorpay checkout verification validates payment signatures using Web Crypto constant-time HMAC SHA-256 comparison (`backend/src/lib/razorpay.ts`).
   - Incoming Razorpay webhooks verify `X-Razorpay-Signature` over raw request payloads and deduplicate delivery IDs via `public.payment_webhook_events`.
4. **QR Pass & Inventory Protection:**
   - Order QR verification tokens (`CAF-YYMMDD-XXXX`) support single-use atomic collection (`qr_consumed_at`), rejecting replay scans (`ALREADY_COLLECTED`) and past-policy scans (`QR_EXPIRED`).
   - Unpaid orders cannot be collected except authorized `pay_later` faculty orders placed by verified `staff_t` accounts.
   - Cart item reservation locks (`cart_item_locks`) auto-expire after 5 minutes without corrupting physical stock.
5. **Transport, CORS & Logging Hygiene:**
   - Inbound request logs systematically redact `Authorization`, `Cookie`, `X-Api-Key`, `X-Webhook-Signature`, and sensitive parameters (`backend/src/middleware/logger.ts`).
   - Dynamic CORS restricts origins to `ALLOWED_ORIGINS`.
   - Presigned media uploads enforce MIME/size boundaries and private-by-default profile buckets with short-lived signed URLs.

---

## Supported Scope

Security patches apply to the active production codebase across:
* `backend/` (Cloudflare Workers Hono REST API & PostgreSQL migrations)
* `customer/` (Customer Next.js static export application)
* `admin/` (Admin & Kiosk Next.js static export application)
* `supabase/` (Database schemas, triggers, and RLS policies)

---

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities via public GitHub issues, pull requests, or discussions.**

If you discover a potential security issue (such as authentication bypass, RBAC privilege escalation, payment tampering, QR replay, SQL injection, RLS bypass, XSS/CSRF, or exposed credentials):

1. Report the finding privately via **GitHub Security Advisories** (`Security` tab -> `Report a vulnerability` on [github.com/LordSA/college-canteen-cev](https://github.com/LordSA/college-canteen-cev/security)) or contact the lead developer directly via [www.shibili.xyz](https://www.shibili.xyz).
2. Include clear details so the issue can be reproduced and resolved quickly:
   * Affected component or endpoint (e.g., `/api/v1/...`, UI route, or SQL migration).
   * Proof of concept / step-by-step reproduction notes.
   * Potential impact and affected user roles.
3. Allow reasonable time for triage, verification, and remediation before any public disclosure.

---

## Out of Scope & Rules of Engagement

* Automated vulnerability scanning, denial-of-service (DoS/DDoS), rate-limit exhaustion, or brute-force testing against live campus or staging deployments is prohibited.
* Testing against third-party infrastructure (Supabase cloud control plane, Cloudflare edge network, Razorpay gateway) must strictly remain within authorized local/test boundaries.
* Unauthorized cloning, modification, or redistribution of repository source code remains strictly prohibited under [LICENSE](LICENSE).
