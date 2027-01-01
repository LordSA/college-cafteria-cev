/// <reference types="nativewind/types" />

declare module '*.css';

declare module 'lucide-react-native' {
  import type { ComponentType } from 'react';
  import type { ColorValue } from 'react-native';
  import type { SvgProps } from 'react-native-svg';

  export interface LucideProps extends SvgProps {
    size?: number | string;
    color?: ColorValue;
    strokeWidth?: number | string;
  }

  export type LucideIcon = ComponentType<LucideProps>;

  export const Apple: LucideIcon;
  export const ArrowLeft: LucideIcon;
  export const Bell: LucideIcon;
  export const Cake: LucideIcon;
  export const Camera: LucideIcon;
  export const CheckCheck: LucideIcon;
  export const CheckSquare: LucideIcon;
  export const ChevronRight: LucideIcon;
  export const Clock: LucideIcon;
  export const Coffee: LucideIcon;
  export const Cookie: LucideIcon;
  export const CreditCard: LucideIcon;
  export const Download: LucideIcon;
  export const Eye: LucideIcon;
  export const EyeOff: LucideIcon;
  export const Flame: LucideIcon;
  export const Grid: LucideIcon;
  export const Home: LucideIcon;
  export const KeyRound: LucideIcon;
  export const Link: LucideIcon;
  export const LogOut: LucideIcon;
  export const Minus: LucideIcon;
  export const Moon: LucideIcon;
  export const Package: LucideIcon;
  export const Palette: LucideIcon;
  export const Phone: LucideIcon;
  export const Pizza: LucideIcon;
  export const Plus: LucideIcon;
  export const QrCode: LucideIcon;
  export const Receipt: LucideIcon;
  export const RefreshCw: LucideIcon;
  export const Save: LucideIcon;
  export const ScanLine: LucideIcon;
  export const Search: LucideIcon;
  export const Settings: LucideIcon;
  export const ShoppingBag: LucideIcon;
  export const SlidersHorizontal: LucideIcon;
  export const Smartphone: LucideIcon;
  export const Sparkles: LucideIcon;
  export const Square: LucideIcon;
  export const Store: LucideIcon;
  export const Sun: LucideIcon;
  export const Trash2: LucideIcon;
  export const User: LucideIcon;
  export const UtensilsCrossed: LucideIcon;
  export const Wallet: LucideIcon;
  export const Wine: LucideIcon;
  export const X: LucideIcon;
}
