# Customer Typography Presets Backup (Option 1 & Option 3)

Saved on **2026-12-30** alongside applying **Option 2 (`Bricolage Grotesque` + `DM Sans` + `JetBrains Mono`)** as the active font system in `customer/`.

Use either snippet below in [customer/src/app/layout.tsx](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/layout.tsx), [customer/tailwind.config.ts](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/tailwind.config.ts), and [customer/src/app/globals.css](file:///c:/Users/shibi/Desktop/Work/canteen/college-canteen-cev/customer/src/app/globals.css) to switch font pairings without touching page JSX classes (`font-display`, `font-sans`, `font-mono`, `tabular-nums`).

---

## Option 1 — Plus Jakarta Sans + JetBrains Mono
*Modern Q-Commerce & Food Super-App standard (wide geometric curves, crystal-clear mobile numerals).*

### 1. `customer/src/app/layout.tsx`
```ts
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const plusJakartaDisplay = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
});
```

### 2. Apply CSS variables on `<html>` in `customer/src/app/layout.tsx`
```tsx
<html
  lang="en"
  suppressHydrationWarning
  className={`${plusJakarta.variable} ${plusJakartaDisplay.variable} ${jetbrainsMono.variable}`}
>
```

---

## Option 3 — Manrope + JetBrains Mono
*Ultra-crisp fintech & food marketplace density (compact digits, tall x-height for long dish names).*

### 1. `customer/src/app/layout.tsx`
```ts
import { Manrope, JetBrains_Mono } from 'next/font/google';

const manropeSans = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const manropeDisplay = Manrope({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-mono',
  display: 'swap',
});
```

### 2. Apply CSS variables on `<html>` in `customer/src/app/layout.tsx`
```tsx
<html
  lang="en"
  suppressHydrationWarning
  className={`${manropeSans.variable} ${manropeDisplay.variable} ${jetbrainsMono.variable}`}
>
```

---

## Shared `tailwind.config.ts` & `globals.css` Contract
Keep `fontFamily` mapped identically across Options 1, 2, and 3:
- `tailwind.config.ts`:
  ```ts
  fontFamily: {
    sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
    display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
    mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
  }
  ```
- `globals.css`:
  ```css
  body {
    font-family: var(--font-sans), system-ui, -apple-system, sans-serif;
  }
  h1, h2, h3, .font-display {
    font-family: var(--font-display), var(--font-sans), system-ui, sans-serif;
  }
  ```
