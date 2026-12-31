export interface RazorpayCheckoutOptions {
  description: string;
  currency: string;
  key: string;
  amount: number;
  name: string;
  order_id: string;
  prefill?: {
    email?: string;
    contact?: string;
    name?: string;
  };
  theme?: {
    color?: string;
  };
}

export interface RazorpaySuccessResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayModule {
  open: (options: RazorpayCheckoutOptions) => Promise<RazorpaySuccessResult>;
}

interface GoogleSigninModule {
  configure: (options: { webClientId?: string; offlineAccess?: boolean }) => void;
  hasPlayServices: () => Promise<boolean>;
  signIn: () => Promise<{ data?: { idToken?: string | null }; idToken?: string | null }>;
}

export function getRazorpayModule(): RazorpayModule | null {
  try {
    const mod = require('react-native-razorpay');
    const resolved = mod?.default ?? mod;
    if (resolved && typeof resolved.open === 'function') {
      return resolved as RazorpayModule;
    }
    return null;
  } catch {
    return null;
  }
}

export function getGoogleSigninModule(): GoogleSigninModule | null {
  try {
    const mod = require('@react-native-google-signin/google-signin');
    const resolved = mod?.GoogleSignin ?? mod?.default;
    if (resolved && typeof resolved.signIn === 'function') {
      return resolved as GoogleSigninModule;
    }
    return null;
  } catch {
    return null;
  }
}

export function isRazorpayNativeAvailable(): boolean {
  return getRazorpayModule() !== null;
}

export function isGoogleSigninNativeAvailable(): boolean {
  return getGoogleSigninModule() !== null;
}
