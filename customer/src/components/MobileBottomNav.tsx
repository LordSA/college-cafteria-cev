'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, UtensilsCrossed, ShoppingBag, ReceiptText, User } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useStoreStatus } from '../context/StoreStatusContext';

export function MobileBottomNav() {
  const pathname = usePathname();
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
    { label: 'Menu', href: '/menu', icon: UtensilsCrossed, isActive: normalizedPath === '/menu' || normalizedPath.startsWith('/menu/') },
    { label: 'Cart', href: '/cart', icon: ShoppingBag, isActive: normalizedPath === '/cart' || normalizedPath.startsWith('/cart/'), badge: itemCount },
    { label: 'Orders', href: '/orders', icon: ReceiptText, isActive: normalizedPath === '/orders' || normalizedPath.startsWith('/orders/') },
    { label: 'Profile', href: '/profile', icon: User, isActive: normalizedPath === '/profile' || normalizedPath.startsWith('/profile/') },
  ];

  const activeIndex = navItems.findIndex((item) => item.isActive);
  const hasActive = activeIndex !== -1;

  return (
    <div className="md:hidden fixed bottom-3 left-3 right-3 z-50 max-w-md mx-auto pointer-events-none safe-area-bottom">
      <nav className="pointer-events-auto rounded-full bg-white/95 dark:bg-[#161820]/95 backdrop-blur-xl border border-black/[0.06] dark:border-white/10 shadow-[0_12px_40px_rgba(0,0,0,0.12)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)] p-1.5 transition-all duration-200">
        <div className="relative grid grid-cols-5 items-center">
          {hasActive && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-full bg-[#ff5e3a]/15 dark:bg-[#ff5e3a]/20 border border-[#ff5e3a]/25 shadow-sm transition-transform duration-300 ease-out"
              style={{ transform: `translateX(${activeIndex * 100}%)` }}
            />
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.isActive;

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative z-10 flex flex-col items-center justify-center py-2 px-2 rounded-full transition-all duration-200 active:scale-90 ${
                  isActive
                    ? 'text-[#ff5e3a] font-bold'
                    : 'text-stone-500 dark:text-stone-400 [@media(hover:hover)]:hover:bg-[#ff5e3a]/[0.06] hover:text-stone-900 dark:hover:text-white font-medium'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`h-5 w-5 transition-transform duration-300 ${
                      isActive ? 'scale-110 text-[#ff5e3a]' : 'text-stone-500 dark:text-stone-400'
                    }`}
                  />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ff4b4b] px-1 font-mono text-[9px] font-black text-white shadow-sm">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-1 tracking-tight transition-colors duration-200 ${isActive ? 'font-bold text-[#ff5e3a]' : ''}`}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
