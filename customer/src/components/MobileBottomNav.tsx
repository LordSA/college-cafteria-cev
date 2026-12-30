'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Home, UtensilsCrossed, ShoppingBag, User } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useStoreStatus } from '../context/StoreStatusContext';
import { navigateApp } from '../lib/tauriNav';

export function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { itemCount } = useCart();
  const { isOpen } = useStoreStatus();

  const rawPath = pathname || '/';
  const normalizedPath = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '');

  if (
    !user ||
    !isOpen ||
    normalizedPath === '/closed' ||
    normalizedPath === '/checkout' ||
    normalizedPath.startsWith('/checkout/') ||
    normalizedPath === '/login' ||
    normalizedPath === '/signup' ||
    normalizedPath === '/forgot-password' ||
    normalizedPath === '/reset-password' ||
    normalizedPath === '/verify-email'
  ) {
    return null;
  }

  const navItems = [
    { label: 'Home', href: '/', icon: Home, isActive: normalizedPath === '/' },
    { label: 'Menu', href: '/menu/', icon: UtensilsCrossed, isActive: normalizedPath === '/menu' || normalizedPath.startsWith('/menu/') },
    { label: 'Cart', href: '/cart/', icon: ShoppingBag, isActive: normalizedPath === '/cart' || normalizedPath.startsWith('/cart/'), badge: itemCount },
    { label: 'Profile', href: '/profile/', icon: User, isActive: normalizedPath === '/profile' || normalizedPath.startsWith('/profile/') },
  ];

  const activeIndex = navItems.findIndex((item) => item.isActive);
  const hasActive = activeIndex !== -1;

  return (
    <div className="md:hidden fixed bottom-3 left-3 right-3 z-[45] max-w-md mx-auto safe-area-bottom">
      <nav
        aria-label="Primary mobile navigation"
        className="rounded-full bg-white/[0.97] dark:bg-[#161820]/[0.97] border border-black/[0.08] dark:border-white/10 shadow-[0_12px_40px_rgba(0,0,0,0.14)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)] p-1.5 select-none"
      >
        <div className="relative grid grid-cols-4 items-center">
          {hasActive && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-0 w-1/4 rounded-full bg-[#FF5200]/15 dark:bg-[#FF5200]/20 border border-[#FF5200]/25 shadow-sm transition-transform duration-300 ease-out"
              style={{ transform: `translate3d(${activeIndex * 100}%, 0, 0)` }}
            />
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.isActive;

            return (
              <button
                key={item.href}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  if (!isActive) {
                    navigateApp(router, item.href);
                  }
                }}
                className={`group relative z-10 flex flex-col items-center justify-center min-h-[50px] py-2 px-2 rounded-full touch-manipulation cursor-pointer transition-colors duration-200 ${
                  isActive
                    ? 'text-[#FF5200] font-bold'
                    : 'text-stone-500 dark:text-stone-400 [@media(hover:hover)]:hover:bg-[#FF5200]/[0.06] hover:text-stone-900 dark:hover:text-white font-medium'
                }`}
              >
                <div className="relative transition-transform duration-150 group-active:scale-90">
                  <Icon
                    className={`h-5 w-5 transition-transform duration-300 ${
                      isActive ? 'scale-110 text-[#FF5200]' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF5200] px-1 text-[9px] font-extrabold text-white tabular-nums shadow-sm">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-1 tracking-tight transition-colors duration-200 ${isActive ? 'font-bold text-[#FF5200]' : ''}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
