# Removed Wallet & Profile Features Backup Snapshot

> Saved on `2026-12-28` when simplifying the Customer Profile, Customer Wallet (`/wallet`), Admin Recharge (`/recharge`), and Wallet QR flows.
> Use this archive if you need to restore Monthly Spending analytics on Profile, detailed Wallet activity/totals, dual-mode expiring QR tokens, or COM scanner / inline recharge ledger controls on `/recharge`.

---

## 1. Monthly Spending Graph Removed from Customer Profile

### 1.1 Profile Mounting (`customer/src/app/profile/page.tsx`)

Previously imported and rendered `<MonthlySpendingChart accessToken={session?.access_token} />` directly above the Profile Information card:

```tsx
import { MonthlySpendingChart } from '../../components/MonthlySpendingChart';
...
          <MonthlySpendingChart accessToken={session?.access_token} />
```

### 1.2 Backend Endpoint (`backend/src/routes/orders.ts`)

`GET /api/v1/orders/me/monthly-spending?months=6|12` remains intact on the backend and returns IST-bucketed `months[]` (`totalPaise`, `onlinePaise`, `walletPaise`, `payLaterPaise`, `orderCount`).

### 1.3 Full Component Backup (`customer/src/components/MonthlySpendingChart.tsx`)

```tsx
'use client';

import { useEffect, useMemo, useState } from 'react';
import { TrendingUp, Loader2 } from 'lucide-react';

interface MonthlySpendingBucket {
  monthKey: string;
  label: string;
  shortLabel: string;
  totalPaise: number;
  onlinePaise: number;
  walletPaise?: number;
  payLaterPaise: number;
  orderCount: number;
}

interface MonthlySpendingResponse {
  months_count: number;
  total_range_paise: number;
  current_month_paise: number;
  previous_month_paise: number;
  months: MonthlySpendingBucket[];
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');

export function MonthlySpendingChart({ accessToken }: { accessToken?: string | null }) {
  const [monthsRange, setMonthsRange] = useState<6 | 12>(6);
  const [data, setData] = useState<MonthlySpendingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    async function loadMonthlySpending() {
      if (!accessToken || !API_BASE_URL) {
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/v1/orders/me/monthly-spending?months=${monthsRange}&t=${Date.now()}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
          }
        );
        if (res.ok) {
          const json = await res.json();
          if (active && json.success && json.data) {
            setData(json.data);
            const buckets: MonthlySpendingBucket[] = Array.isArray(json.data.months)
              ? json.data.months
              : [];
            setSelectedIdx(buckets.length > 0 ? buckets.length - 1 : null);
          }
        }
      } catch {
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMonthlySpending();
    return () => {
      active = false;
    };
  }, [accessToken, monthsRange]);
  // Renders 6M / 12M bar chart + onlinePaise / walletPaise / payLaterPaise breakdown
}
```

---

## 2. Dual-Mode Expiring Wallet QR Logic (`backend/src/lib/walletQr.ts`)

Previously used separate prefixes (`CEV-WST-1.<userId>.<expiresAt>.<sig>` for Store and `CEV-WFR-1.<userId>.<expiresAt>.<sig>` for Friend) with TTL expiration (`900s` / `3600s`) and strict `WRONG_QR_MODE` / `QR_EXPIRED` errors:

```ts
const STORE_PREFIX = 'CEV-WST-1';
const FRIEND_PREFIX = 'CEV-WFR-1';

export async function signWalletQrToken(params: {
  userId: string;
  mode: WalletQrMode;
  ttlSeconds?: number;
  env?: Env;
}) {
  const ttl = params.ttlSeconds ?? (params.mode === 'store' ? 900 : 3600);
  const expiresAt = Math.floor(Date.now() / 1000) + ttl;
  const prefix = params.mode === 'store' ? STORE_PREFIX : FRIEND_PREFIX;
  const canonical = `${params.mode}:${params.userId}:${expiresAt}`;
  const sig = await computeHmacHex(getSigningSecret(params.env), canonical);

  return {
    qrToken: `${prefix}.${params.userId}.${expiresAt}.${sig}`,
    mode: params.mode,
    expiresAt,
    expiresInSeconds: ttl,
  };
}
```

---

## 3. Detailed Customer Wallet UI Elements Removed (`customer/src/app/wallet/page.tsx`)

Previously rendered:
- Wallet metrics grid (`Loaded`, `Spent`, `Refunded`) from `wallet.total_topped_up_paise`, `wallet.total_spent_paise`, `wallet.total_refunded_paise`
- Store / Friend QR mode switcher, explanatory text, countdown timer (`Expires in MM:SS`), and `Refresh QR` trigger
- Full `Wallet Activity` transaction feed list (`transactions.map(...)` showing counterparty names, INR deltas, timestamps, and running balances)

---

## 4. Admin `/recharge` Elements Removed (`admin/src/app/recharge/page.tsx`)

1. **Web Serial COM Scanner Controls (`serialScanner.ts`)**: `connectSerialScanner`, `Connect QR Scanner`, `Disconnect COM`, `scannerUsbVendorId` / `scannerUsbProductId` persistence.
2. **Manual QR Token Input Box**: `<form>` submitting typed/pasted `CEV-WST-1...` strings via `qrInput`.
3. **Inline Wallet Recharge Ledger**: Moved to the `Wallet Accounting` tab on [financial/page.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/admin/src/app/financial/page.tsx) backed by `GET /api/v1/admin/wallet/recharges`.
